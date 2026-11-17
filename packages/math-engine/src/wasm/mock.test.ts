import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MPFRNumber } from './loader';
import { createMockWASM, MockHighPrecisionNumber } from './mock';
import {
  HighPrecisionManager,
  HighPrecisionNumber,
  HighPrecisionScope,
  WASMArithmeticError,
} from './wrapper';

const n = (v: string | number | bigint) => new MockHighPrecisionNumber(v);

/** A decimal string with up to 20 integer and 50 fractional digits, optionally negative. */
const decimalString = fc
  .tuple(
    fc.boolean(),
    fc.bigInt({ min: 0n, max: 10n ** 20n - 1n }),
    fc.string({ unit: fc.constantFrom(...'0123456789'), minLength: 0, maxLength: 50 }),
  )
  .map(([neg, int, frac]) => `${neg ? '-' : ''}${int}${frac.length > 0 ? `.${frac}` : ''}`);

/** Canonical form the mock prints: no trailing fractional zeros, no "-0". */
function canonical(s: string): string {
  const neg = s.startsWith('-');
  const [int = '0', frac = ''] = (neg ? s.slice(1) : s).split('.');
  const intPart = BigInt(int).toString();
  const fracPart = frac.replace(/0+$/, '');
  const body = fracPart.length > 0 ? `${intPart}.${fracPart}` : intPart;
  return neg && body !== '0' ? `-${body}` : body;
}

describe('MockHighPrecisionNumber parsing (me-rest-05)', () => {
  it('keeps the sign of negative fractions', () => {
    expect(n('-0.5').toString()).toBe('-0.5');
    expect(n('-1.5').toString()).toBe('-1.5');
    expect(n(-0.25).toString()).toBe('-0.25');
    expect(n('-0.5').sign()).toBe(-1);
  });

  it('parses exponent notation by shifting digits, at any magnitude', () => {
    expect(n('1e21').toString()).toBe('1000000000000000000000');
    expect(n(1e21).toString()).toBe('1000000000000000000000');
    expect(n('-2.5e-3').toString()).toBe('-0.0025');
    expect(n('1.5E+2').toString()).toBe('150');
    expect(n(1e300).toString()).toBe(`1${'0'.repeat(300)}`);
    expect(n('1e-60').toString()).toBe('0');
  });

  it('exp() of a large argument returns a value instead of overflowing the stack', () => {
    const big = n(100).exp();
    // e^100 = 2.6881171418161354484e43 (f64 path), 44 integer digits
    expect(big.toString().split('.')[0]).toHaveLength(44);
    expect(big.toNumber()).toBeCloseTo(Math.exp(100), -30);
  });

  it('rejects input that is not a finite decimal', () => {
    expect(() => n('abc')).toThrow(RangeError);
    expect(() => n('')).toThrow(RangeError);
    expect(() => n(Number.NaN)).toThrow(RangeError);
    expect(() => n(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });

  it('skips leading zeros: zero with a huge exponent is 0 at once', () => {
    const start = performance.now();
    expect(n('0e999999999').toString()).toBe('0');
    expect(performance.now() - start).toBeLessThan(1000);
    expect(n('-0.0e5').toString()).toBe('0');
    // 1e99998 has 99999 integer digits, inside the 100000 limit; leading zeros do not count.
    expect(n('0001e99998').toString()).toHaveLength(99999);
  });

  it('round-trips every decimal string with at most 50 fractional digits', () => {
    fc.assert(
      fc.property(decimalString, (s) => {
        expect(n(s).toString()).toBe(canonical(s));
      }),
    );
  });

  it('round-trips the same value written in exponent notation', () => {
    fc.assert(
      fc.property(decimalString, fc.integer({ min: -20, max: 20 }), (s, k) => {
        // s * 10^k written as "s e k" must equal s with the point shifted, cut to 50 places.
        const neg = s.startsWith('-');
        const [int = '0', frac = ''] = (neg ? s.slice(1) : s).split('.');
        const digits = int + frac;
        const point = int.length + k;
        const padded = point <= 0 ? '0'.repeat(1 - point) + digits : digits.padEnd(point, '0');
        const at = Math.max(point, 1);
        const shifted = `${neg ? '-' : ''}${padded.slice(0, at)}.${padded.slice(at, at + 50)}`;
        expect(n(`${s}e${k}`).toString()).toBe(canonical(shifted));
      }),
    );
  });
});

describe('MockHighPrecisionNumber.pow (me-rest-06)', () => {
  it('uses a real power for non-integer exponents', () => {
    expect(n(2).pow(n('0.5')).toNumber()).toBeCloseTo(Math.SQRT2, 14);
    expect(
      n(27)
        .pow(n(1).divide(n(3)))
        .toNumber(),
    ).toBeCloseTo(3, 12);
  });

  it('computes integer powers exactly by squaring', () => {
    expect(n(2).pow(n(100)).toString()).toBe((2n ** 100n).toString());
    expect(n(-3).pow(n(5)).toString()).toBe('-243');
    expect(n(2).pow(n(-3)).toString()).toBe('0.125');
    expect(n('1.5').pow(n(4)).toString()).toBe('5.0625');
    expect(n(7).pow(n(0)).toString()).toBe('1');
  });

  it('finishes quickly for huge integer exponents', () => {
    const start = performance.now();
    expect(n('0.5').pow(n(1e9)).isZero()).toBe(true);
    expect(n(1).pow(n(1e9)).toString()).toBe('1');
    expect(
      n(-1)
        .pow(n(1e9 + 1))
        .toString(),
    ).toBe('-1');
    expect(() => n(2).pow(n(1e9))).toThrow(RangeError);
    expect(performance.now() - start).toBeLessThan(1000);
  });

  it('inverts |x| < 1 before raising to a negative power', () => {
    // (1/2)^-200 = 2^200 and (1/10)^-51 = 10^51 exactly.
    expect(n('0.5').pow(n(-200)).toString()).toBe((2n ** 200n).toString());
    expect(n('0.1').pow(n(-51)).toString()).toBe(`1${'0'.repeat(51)}`);
    expect(() => n(0).pow(n(-1))).toThrow('Division by zero');
    expect(n(2).pow(n(-3)).toString()).toBe('0.125');
  });

  it('throws RangeError fast for bases near 1 and inverted small bases', () => {
    const start = performance.now();
    expect(() => n('0.5').pow(n(-1e9))).toThrow(RangeError);
    expect(() => n('1.00000000000000000001').pow(n('1e30'))).toThrow(RangeError);
    expect(performance.now() - start).toBeLessThan(1000);
  });
});

describe('MockHighPrecisionNumber arithmetic properties (me-rest-11)', () => {
  it('a + b - b === a exactly', () => {
    fc.assert(
      fc.property(decimalString, decimalString, (a, b) => {
        expect(n(a).add(n(b)).subtract(n(b)).equals(n(a))).toBe(true);
      }),
    );
  });

  it('(a * b) / b is within 10^-49 of a when |b| >= 1', () => {
    // Each truncating step loses < 10^-50: the product's loss shrinks by 1/|b| <= 1,
    // and the quotient adds one more, so the total stays below 2 * 10^-50.
    const tol = n('1e-49');
    fc.assert(
      fc.property(decimalString, decimalString, (a, b) => {
        fc.pre(!n(b).abs().lessThan(n(1)));
        const back = n(a).multiply(n(b)).divide(n(b));
        expect(back.subtract(n(a)).abs().lessThanOrEqual(tol)).toBe(true);
      }),
    );
  });
});

describe('createMockWASM backs the wrapper (me-rest-07)', () => {
  it('stores the parsed string, not its length', async () => {
    const mod = createMockWASM();
    const out = await HighPrecisionScope.run(mod, (s) => s.create('3.14').toString());
    expect(out).toBe('3.14');
  });

  it('runs arithmetic through the wrapper', async () => {
    const mod = createMockWASM();
    const out = await HighPrecisionScope.run(mod, (s) => {
      const a = s.create('-1.25');
      const b = s.create('1e3');
      const sum = s.track(a.add(b));
      const quot = s.track(sum.divide(s.create(4)));
      return [sum.toString(), quot.toString(), s.track(a.multiply(b)).toString()];
    });
    expect(out).toEqual(['998.75', '249.6875', '-1250']);
  });

  it('frees every context and heap string after a scope', async () => {
    const mod = createMockWASM();
    const live = new Set<number>();
    const heap = new Set<number>();
    const malloc = mod._malloc.bind(mod);
    const print = mod._mpfr_to_string.bind(mod);
    const free = mod._free.bind(mod);
    mod._malloc = (size) => {
      const p = malloc(size);
      heap.add(p);
      return p;
    };
    mod._mpfr_to_string = (c, base, digits) => {
      const p = print(c, base, digits);
      heap.add(p);
      return p;
    };
    mod._free = (p) => {
      heap.delete(p);
      free(p);
    };
    const init = mod._mpfr_from_string.bind(mod);
    const add = mod._mpfr_add.bind(mod);
    const release = mod._mpfr_free_context.bind(mod);
    mod._mpfr_from_string = (p, base) => {
      const c = init(p, base);
      live.add(c);
      return c;
    };
    mod._mpfr_add = (a, b) => {
      const c = add(a, b);
      live.add(c);
      return c;
    };
    mod._mpfr_free_context = (c) => {
      live.delete(c);
      release(c);
    };
    await HighPrecisionScope.run(mod, (s) => s.track(s.create(1).add(s.create(2))).toString());
    expect(live.size).toBe(0);
    expect(heap.size).toBe(0);
  });

  it('reads constants through the manager', async () => {
    const mgr = new HighPrecisionManager();
    await mgr.initialize(createMockWASM());
    using pi = mgr.pi();
    using e = mgr.e();
    expect(pi.toNumber()).toBeCloseTo(Math.PI, 14);
    expect(e.toNumber()).toBeCloseTo(Math.E, 14);
  });
});

describe('wrapper resource management (me-rest-09)', () => {
  it('disposes a number at the end of a using block', () => {
    const mod = createMockWASM();
    let freed = 0;
    const release = mod._mpfr_free_context.bind(mod);
    mod._mpfr_free_context = (c) => {
      freed++;
      release(c);
    };
    let escaped: HighPrecisionNumber;
    {
      using x = new HighPrecisionNumber(mod, '2');
      escaped = x;
      expect(x.toString()).toBe('2');
    }
    expect(freed).toBe(1);
    expect(() => escaped.toString()).toThrow(WASMArithmeticError);
    escaped.free();
    expect(freed).toBe(1);
  });

  it('disposes every tracked number when a scope is disposed', () => {
    const mod = createMockWASM();
    let freed = 0;
    const release = mod._mpfr_free_context.bind(mod);
    mod._mpfr_free_context = (c) => {
      freed++;
      release(c);
    };
    {
      using scope = new HighPrecisionScope(mod);
      scope.create(1);
      scope.create(2);
    }
    expect(freed).toBe(2);
  });

  it('allocates one context per operation (no alloc-then-free)', () => {
    const mod = createMockWASM();
    let inits = 0;
    const init = mod._mpfr_init_default.bind(mod);
    mod._mpfr_init_default = () => {
      inits++;
      return init();
    };
    using a = new MPFRNumber(mod, '1.5');
    using b = new MPFRNumber(mod, '2');
    using c = a.add(b);
    expect(c.toString()).toBe('3.5');
    expect(inits).toBe(0);
  });

  it('rejects a null context from the native side', () => {
    const mod = createMockWASM();
    const released: number[] = [];
    const release = mod._mpfr_free_context.bind(mod);
    mod._mpfr_free_context = (c) => {
      released.push(c);
      release(c);
    };
    mod._mpfr_from_string = () => 0;
    expect(() => new HighPrecisionNumber(mod, 'abc')).toThrow(WASMArithmeticError);
    mod._mpfr_const_pi = () => 0;
    expect(() => HighPrecisionNumber.pi(mod)).toThrow(WASMArithmeticError);
    expect(released).not.toContain(0);
  });

  it('carries the native cause on WASMArithmeticError', () => {
    const root = new Error('root');
    const err = new WASMArithmeticError('failed', 'op', root);
    expect(err.cause).toBe(root);
    expect(err.message).toBe('WASM op: failed');
    expect(err.operation).toBe('op');
    expect(err.name).toBe('WASMArithmeticError');
    expect(Object.hasOwn(err, 'cause')).toBe(true);
  });
});

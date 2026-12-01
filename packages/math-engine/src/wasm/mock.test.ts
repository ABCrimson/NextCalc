import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { MPFRModule } from './loader';
import { createMockWASM, MockHighPrecisionNumber } from './mock';
import {
  HighPrecisionManager,
  HighPrecisionNumber,
  HighPrecisionScope,
  MAX_PRECISION_BITS,
  type RoundingMode,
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

  it('round-trips every decimal string with at most 50 fractional digits', async () => {
    await fc.assert(
      fc.property(decimalString, (s) => {
        expect(n(s).toString()).toBe(canonical(s));
      }),
    );
  });

  it('round-trips the same value written in exponent notation', async () => {
    await fc.assert(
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
  it('a + b - b === a exactly', async () => {
    await fc.assert(
      fc.property(decimalString, decimalString, (a, b) => {
        expect(n(a).add(n(b)).subtract(n(b)).equals(n(a))).toBe(true);
      }),
    );
  });

  it('(a * b) / b is within 10^-49 of a when |b| >= 1', async () => {
    // Each truncating step loses < 10^-50: the product's loss shrinks by 1/|b| <= 1,
    // and the quotient adds one more, so the total stays below 2 * 10^-50.
    const tol = n('1e-49');
    await fc.assert(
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
    const print = mod._nc_mpfr_to_string.bind(mod);
    const free = mod._free.bind(mod);
    mod._malloc = (size) => {
      const p = malloc(size);
      heap.add(p);
      return p;
    };
    mod._nc_mpfr_to_string = (c, base, digits) => {
      const p = print(c, base, digits);
      heap.add(p);
      return p;
    };
    mod._free = (p) => {
      heap.delete(p);
      free(p);
    };
    const init = mod._nc_mpfr_from_string.bind(mod);
    const add = mod._nc_mpfr_add.bind(mod);
    const release = mod._nc_mpfr_free_context.bind(mod);
    mod._nc_mpfr_from_string = (p, base, prec, rnd) => {
      const c = init(p, base, prec, rnd);
      live.add(c);
      return c;
    };
    mod._nc_mpfr_add = (a, b, prec, rnd) => {
      const c = add(a, b, prec, rnd);
      live.add(c);
      return c;
    };
    mod._nc_mpfr_free_context = (c) => {
      live.delete(c);
      release(c);
    };
    await HighPrecisionScope.run(mod, (s) => s.track(s.create(1).add(s.create(2))).toString());
    expect(live.size).toBe(0);
    expect(heap.size).toBe(0);
  });

  it('reads constants through the manager', async () => {
    const mgr = new HighPrecisionManager();
    mgr.initialize(createMockWASM());
    using pi = mgr.pi();
    using e = mgr.e();
    expect(pi.toNumber()).toBeCloseTo(Math.PI, 14);
    expect(e.toNumber()).toBeCloseTo(Math.E, 14);
  });
});

/** A manager with the given precision and rounding over `mod`. */
function manager(mod: MPFRModule, precision: number, rounding: RoundingMode = 'nearest') {
  const mgr = new HighPrecisionManager({ precision, rounding });
  mgr.initialize(mod);
  return mgr;
}

/** 1/3 computed by `mgr`, as text. */
function oneThird(mgr: HighPrecisionManager): string {
  using one = mgr.create(1);
  using three = mgr.create(3);
  using q = one.divide(three);
  return q.toString();
}

/** Make `mod` print `text` for every number. */
function printAlways(mod: MPFRModule, text: string): void {
  mod._nc_mpfr_to_string = () => {
    const ptr = mod._malloc(text.length + 1);
    mod.stringToUTF8(text, ptr, text.length + 1);
    return ptr;
  };
}

describe('per-number precision and rounding (me-rest-08)', () => {
  it('keeps managers sharing one module at their own precision', () => {
    // 1/3 rounded to nearest at 64 bits is m / 2^65 with m = round(2^65 / 3) = (2^65 + 1) / 3;
    // the mock holds it to 50 fractional digits, rounded to nearest.
    const m = (2n ** 65n + 1n) / 3n;
    const scaled = (m * 10n ** 50n * 2n + 2n ** 65n) / 2n ** 66n;
    const expected64 = `0.${scaled.toString().padStart(50, '0')}`;
    const mod = createMockWASM();
    const low = manager(mod, 64);
    const high = manager(mod, 256);
    expect(oneThird(low)).toBe(expected64);
    expect(oneThird(high)).toBe(`0.${'3'.repeat(50)}`);
    expect(oneThird(low)).toBe(expected64);
    expect(low.getPrecision()).toBe(64);
    expect(high.getPrecision()).toBe(256);
  });

  it('rounds toward -Inf and +Inf differently at 10 bits', () => {
    // 1/3 lies between 682/2048 and 683/2048 (10-bit significands 682 and 683), nearer 683.
    const mod = createMockWASM();
    expect(oneThird(manager(mod, 10, 'down'))).toBe('0.3330078125');
    expect(oneThird(manager(mod, 10, 'up'))).toBe('0.33349609375');
    expect(oneThird(manager(mod, 10, 'zero'))).toBe('0.3330078125');
    expect(oneThird(manager(mod, 10, 'nearest'))).toBe('0.33349609375');
  });

  it('rounds negative values in the direction of the mode', () => {
    const mgr = manager(createMockWASM(), 10, 'down');
    using minusOne = mgr.create(-1);
    using three = mgr.create(3);
    using q = minusOne.divide(three);
    expect(q.toString()).toBe('-0.33349609375');
    expect(q.precision).toBe(10);
    expect(q.rounding).toBe('down');
  });

  it('rounds constants to the precision asked for', () => {
    // pi * 2^8 = 804.25 and e * 2^8 = 695.88, so at 10 bits pi = 804/256 and e = 696/256.
    const mgr = manager(createMockWASM(), 10);
    using pi = mgr.pi();
    using e = mgr.e();
    expect(pi.toString()).toBe('3.140625');
    expect(e.toString()).toBe('2.71875');
  });

  it('applies setPrecision and setRounding to numbers created afterwards', () => {
    const mgr = manager(createMockWASM(), 256);
    mgr.setPrecision(10);
    mgr.setRounding('down');
    expect(mgr.getRounding()).toBe('down');
    expect(oneThird(mgr)).toBe('0.3330078125');
  });

  it('rejects a precision that is not a positive integer of at most MAX_PRECISION_BITS', () => {
    const mod = createMockWASM();
    for (const bad of [0, -1, 2.5, Number.NaN, MAX_PRECISION_BITS + 1]) {
      expect(() => new HighPrecisionNumber(mod, 1, { precision: bad })).toThrow(
        WASMArithmeticError,
      );
      expect(() => new HighPrecisionManager({ precision: bad })).toThrow(WASMArithmeticError);
    }
    expect(mod._nc_mpfr_init(0)).toBe(0);
    expect(mod._nc_mpfr_const_pi(64, 9)).toBe(0);
  });
});

describe('wrapper predicates and conversions (A027.0, A036.0)', () => {
  it('reads sign, zero and integer state from the module, not from printed text', () => {
    const mod = createMockWASM();
    using zero = new HighPrecisionNumber(mod, 0);
    using half = new HighPrecisionNumber(mod, '2.5');
    using neg = new HighPrecisionNumber(mod, '-7');
    expect(zero.sign()).toBe(0);
    expect(zero.isZero()).toBe(true);
    expect(half.isInteger()).toBe(false);
    expect(half.sign()).toBe(1);
    expect(neg.sign()).toBe(-1);
    expect(neg.isInteger()).toBe(true);
    expect(neg.isZero()).toBe(false);
  });

  it('treats NaN as neither zero nor signed', () => {
    const mod = createMockWASM();
    mod._nc_mpfr_is_nan = () => 1;
    mod._nc_mpfr_sgn = () => 0;
    using nan = new HighPrecisionNumber(mod, 0);
    expect(nan.isNaN()).toBe(true);
    expect(nan.isZero()).toBe(false);
    expect(() => nan.sign()).toThrow(WASMArithmeticError);
  });

  it('toBigInt rejects NaN and the infinities', () => {
    const nanMod = createMockWASM();
    nanMod._nc_mpfr_is_nan = () => 1;
    using nan = new HighPrecisionNumber(nanMod, 0);
    expect(() => nan.toBigInt()).toThrow(WASMArithmeticError);
    // The native export returns a null pointer for the infinities.
    const infMod = createMockWASM();
    infMod._nc_mpfr_trunc_to_string = () => 0;
    using inf = new HighPrecisionNumber(infMod, 1);
    expect(() => inf.toBigInt()).toThrow(WASMArithmeticError);
  });

  it('toBigInt truncates toward zero', () => {
    const mod = createMockWASM();
    using x = new HighPrecisionNumber(mod, '-12.75');
    using y = new HighPrecisionNumber(mod, '0.5');
    using tiny = new HighPrecisionNumber(mod, '-0.00000015');
    expect(x.toBigInt()).toBe(-12n);
    expect(y.toBigInt()).toBe(0n);
    // The native module prints |value| < 1e-6 in scientific notation; truncation ignores the text.
    printAlways(mod, '-1.5e-7');
    expect(tiny.toBigInt()).toBe(0n);
  });

  it('toBigInt is exact where the printed text is not', () => {
    // 2^60 fits 53 bits exactly, but the native module prints it padded as 1152921504606847000.
    const mod = createMockWASM();
    using x = new HighPrecisionNumber(mod, '1152921504606846976', { precision: 53 });
    printAlways(mod, '1152921504606847000');
    expect(x.toBigInt()).toBe(2n ** 60n);
  });
});

describe('wrapper resource management (me-rest-09)', () => {
  it('disposes a number at the end of a using block', () => {
    const mod = createMockWASM();
    let freed = 0;
    const release = mod._nc_mpfr_free_context.bind(mod);
    mod._nc_mpfr_free_context = (c) => {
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
    const release = mod._nc_mpfr_free_context.bind(mod);
    mod._nc_mpfr_free_context = (c) => {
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
    const init = mod._nc_mpfr_init.bind(mod);
    mod._nc_mpfr_init = (prec) => {
      inits++;
      return init(prec);
    };
    using a = new HighPrecisionNumber(mod, '1.5');
    using b = new HighPrecisionNumber(mod, '2');
    using c = a.add(b);
    expect(c.toString()).toBe('3.5');
    expect(inits).toBe(0);
  });

  it('rejects a null context from the native side', () => {
    const mod = createMockWASM();
    const released: number[] = [];
    const release = mod._nc_mpfr_free_context.bind(mod);
    mod._nc_mpfr_free_context = (c) => {
      released.push(c);
      release(c);
    };
    mod._nc_mpfr_from_string = () => 0;
    expect(() => new HighPrecisionNumber(mod, 'abc')).toThrow(WASMArithmeticError);
    mod._nc_mpfr_const_pi = () => 0;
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

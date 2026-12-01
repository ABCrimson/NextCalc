import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { parse } from '../parser/parser';
import {
  add,
  bitLength,
  cmp,
  div,
  evalRational,
  exactRational,
  mul,
  powInt,
  type Rational,
  rat,
  rationalFromNumber,
  sub,
  toNumber,
} from './rational';

const rational = fc
  .tuple(
    fc.bigInt({ min: -(10n ** 12n), max: 10n ** 12n }),
    fc.bigInt({ min: 1n, max: 10n ** 12n }),
  )
  .map(([n, d]) => rat(n, d));
const eq = (a: Rational, b: Rational): boolean => cmp(a, b) === 0;

describe('rat', () => {
  it('normalises sign and gcd', () => {
    expect(rat(2n, -4n)).toEqual({ n: -1n, d: 2n });
    expect(rat(0n, 5n)).toEqual({ n: 0n, d: 1n });
    expect(rat(6n)).toEqual({ n: 6n, d: 1n });
    expect(() => rat(1n, 0n)).toThrow(RangeError);
  });
});

describe('field axioms (fast-check)', () => {
  it('add and mul are commutative and associative, mul distributes over add', async () => {
    await fc.assert(
      fc.property(rational, rational, rational, (a, b, c) => {
        expect(eq(add(a, b), add(b, a))).toBe(true);
        expect(eq(mul(a, b), mul(b, a))).toBe(true);
        expect(eq(add(add(a, b), c), add(a, add(b, c)))).toBe(true);
        expect(eq(mul(mul(a, b), c), mul(a, mul(b, c)))).toBe(true);
        expect(eq(mul(a, add(b, c)), add(mul(a, b), mul(a, c)))).toBe(true);
      }),
      { numRuns: 500 },
    );
  });

  it('identities, inverses and the order', async () => {
    await fc.assert(
      fc.property(rational, rational, (a, b) => {
        expect(eq(sub(a, a), rat(0n))).toBe(true);
        expect(eq(mul(a, rat(1n)), a)).toBe(true);
        const q = div(mul(a, b), b);
        if (b.n === 0n) expect(q).toBeNull();
        else expect(q !== null && eq(q, a)).toBe(true);
        expect(cmp(a, b) + cmp(b, a)).toBe(0);
        expect(cmp(add(a, rat(1n)), a)).toBe(1);
      }),
      { numRuns: 500 },
    );
  });
});

describe('powInt', () => {
  it('handles negative, zero and out-of-range exponents', () => {
    expect(powInt(rat(2n), -2)).toEqual({ n: 1n, d: 4n });
    expect(powInt(rat(-3n, 2n), 3)).toEqual({ n: -27n, d: 8n });
    expect(powInt(rat(0n), 0)).toEqual({ n: 1n, d: 1n });
    expect(powInt(rat(0n), -1)).toBeNull();
    expect(powInt(rat(2n), 65)).toBeNull();
    expect(powInt(rat(2n), 1.5)).toBeNull();
  });
});

describe('conversions', () => {
  it('rationalFromNumber reads the shortest decimal', () => {
    expect(rationalFromNumber(0.1)).toEqual({ n: 1n, d: 10n });
    const sum = rationalFromNumber(0.1 + 0.2);
    expect(sum !== null && eq(sum, rat(30000000000000004n, 10n ** 17n))).toBe(true);
    expect(rationalFromNumber(1e-10)).toEqual({ n: 1n, d: 10n ** 10n });
    expect(rationalFromNumber(-2.5e21)).toEqual({ n: -25n * 10n ** 20n, d: 1n });
    expect(rationalFromNumber(-0)).toEqual({ n: 0n, d: 1n });
    expect(rationalFromNumber(Number.NaN)).toBeNull();
    expect(rationalFromNumber(Number.POSITIVE_INFINITY)).toBeNull();
  });

  it('exactRational reads the binary value', () => {
    expect(exactRational(0.1)).toEqual({ n: 3602879701896397n, d: 2n ** 55n });
    expect(exactRational(Number.MIN_VALUE)).toEqual({ n: 1n, d: 2n ** 1074n });
    expect(exactRational(-3)).toEqual({ n: -3n, d: 1n });
    expect(exactRational(Number.NaN)).toBeNull();
  });

  it('toNumber round-trips every float through exactRational', async () => {
    await fc.assert(
      fc.property(fc.double({ noNaN: true, noDefaultInfinity: true }), (x) => {
        const r = exactRational(x);
        expect(r).not.toBeNull();
        if (r !== null) expect(Object.is(toNumber(r), x === 0 ? 0 : x)).toBe(true);
      }),
      { numRuns: 1000 },
    );
  });

  it('toNumber is correct for huge and tiny quotients', () => {
    expect(toNumber(rat(1n, 3n))).toBe(1 / 3);
    expect(toNumber(rat(-(10n ** 400n), 3n * 10n ** 399n))).toBe(-10 / 3);
    expect(toNumber(rat(1n, 10n ** 400n))).toBe(0);
    expect(toNumber(rat(10n ** 400n))).toBe(Number.POSITIVE_INFINITY);
  });

  it('bitLength', () => {
    expect(bitLength(0n)).toBe(0);
    expect(bitLength(-8n)).toBe(4);
    expect(bitLength(2n ** 4096n)).toBe(4097);
  });
});

describe('evalRational', () => {
  const ev = (s: string, vars: Readonly<Record<string, Rational>> = {}) =>
    evalRational(parse(s), vars);

  it('folds rational arithmetic exactly', () => {
    expect(ev('(10^16 + 1) - 10^16')).toEqual({ n: 1n, d: 1n });
    expect(ev('0.1 + 0.2')).toEqual({ n: 3n, d: 10n });
    expect(ev('7/2')).toEqual({ n: 7n, d: 2n });
    expect(ev('2^-3')).toEqual({ n: 1n, d: 8n });
    expect(ev('10^-10')).toEqual({ n: 1n, d: 10n ** 10n });
    expect(ev('-(3 - 5)')).toEqual({ n: 2n, d: 1n });
    expect(ev('x^2 + 1', { x: rat(1n, 2n) })).toEqual({ n: 5n, d: 4n });
  });

  it('returns null outside rational arithmetic', () => {
    expect(ev('1/0')).toBeNull();
    expect(ev('pi')).toBeNull();
    expect(ev('e')).toBeNull();
    expect(ev('sin(1)')).toBeNull();
    expect(ev('2^0.5')).toBeNull();
    expect(ev('2^65')).toBeNull();
    expect(ev('5 % 3')).toBeNull();
    expect(ev('x')).toBeNull();
    expect(ev('constructor')).toBeNull();
  });

  it('keeps a 4096-bit power', () => {
    expect(ev('(2^64)^64')).toEqual({ n: 2n ** 4096n, d: 1n });
  });

  it('returns null for a power beyond 8192 bits', () => {
    expect(ev('((2^64)^64)^64')).toBeNull();
  });

  it('returns null, without throwing, for a tower of powers', () => {
    expect(ev('((((2^64)^64)^64)^64)^64')).toBeNull();
  });

  it('returns null, fast, for a quotient of huge operands', () => {
    expect(ev('(((3^64)^64)^64+1)/(((2^64)^64)^64+1)')).toBeNull();
  });
});

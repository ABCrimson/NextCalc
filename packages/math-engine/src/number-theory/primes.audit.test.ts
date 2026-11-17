/**
 * Regression tests for the 2026-11-16 audit findings on the primes module:
 * Pollard's rho termination (me-numeric-40), the BigInt factorization API the
 * number-theory page relies on (web-routes-b-25), π(x) memory use
 * (me-numeric-45) and exact σ(n) above 2^53 (me-numeric-47).
 */

import { describe, expect, it } from 'vitest';
import {
  factorizeBigInt,
  isPerfectNumber,
  isPrimeBigInt,
  pollardRho,
  pollardRhoBigInt,
  primeCount,
  sieveOfEratosthenes,
  sumOfDivisors,
  trialDivision,
} from './primes';

/** Multiplies a factorization back together. */
function expand(factors: ReadonlyArray<{ factor: bigint; exponent: number }>): bigint {
  return factors.reduce((acc, { factor, exponent }) => acc * factor ** BigInt(exponent), 1n);
}

describe('pollardRho (me-numeric-40)', () => {
  it('rejects n < 2 and non-integers instead of looping forever', () => {
    expect(() => pollardRho(1)).toThrow(RangeError);
    expect(() => pollardRho(0)).toThrow(RangeError);
    expect(() => pollardRho(-15)).toThrow(RangeError);
    expect(() => pollardRho(15.5)).toThrow(RangeError);
    expect(() => pollardRho(Number.MAX_SAFE_INTEGER + 2)).toThrow(RangeError);
  });

  it('returns n itself for primes 2 and 3', () => {
    expect(pollardRho(2)).toBe(2);
    expect(pollardRho(3)).toBe(3);
  });

  it('finds a non-trivial factor of every odd composite below 20000', () => {
    const primes = new Set(sieveOfEratosthenes(20_000));
    for (let n = 9; n < 20_000; n += 2) {
      if (primes.has(n)) continue;
      const d = pollardRho(n);
      expect(d > 1 && d < n && n % d === 0, `n=${n} d=${d}`).toBe(true);
    }
  });

  it('splits prime squares and a 13-digit semiprime', () => {
    for (const p of [3, 5, 7, 101, 65_521]) {
      expect(pollardRho(p * p)).toBe(p);
    }
    const d = pollardRho(1_000_003 * 1_000_033);
    expect([1_000_003, 1_000_033]).toContain(d);
  });
});

describe('isPrimeBigInt', () => {
  it('agrees with the sieve below 10^5', () => {
    const primes = new Set(sieveOfEratosthenes(100_000));
    for (let n = 0; n <= 100_000; n++) {
      expect(isPrimeBigInt(BigInt(n)), `n=${n}`).toBe(primes.has(n));
    }
  });

  it('classifies known large values', () => {
    // Largest prime below 10^18 (10^18 - 11) and the Mersenne prime 2^61 - 1.
    expect(isPrimeBigInt(999_999_999_999_999_989n)).toBe(true);
    expect(isPrimeBigInt(2n ** 61n - 1n)).toBe(true);
    // 3215031751 = 151·751·28351 is the smallest strong pseudoprime to
    // bases 2, 3, 5 and 7 (OEIS A014233); the larger witness set rejects it.
    expect(isPrimeBigInt(3_215_031_751n)).toBe(false);
    expect(isPrimeBigInt(999_999_937n * 999_999_929n)).toBe(false);
  });
});

describe('factorizeBigInt (web-routes-b-25)', () => {
  it('matches trial division for every n in [2, 5000]', () => {
    for (let n = 2; n <= 5000; n++) {
      const expected = [...trialDivision(n).factors.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([p, e]) => ({ factor: BigInt(p), exponent: e }));
      expect(factorizeBigInt(BigInt(n)), `n=${n}`).toEqual(expected);
    }
  });

  it('factors a product of two 9-digit primes quickly', () => {
    const p = 999_999_929n;
    const q = 999_999_937n;
    const start = performance.now();
    const factors = factorizeBigInt(p * q);
    const elapsed = performance.now() - start;
    expect(factors).toEqual([
      { factor: p, exponent: 1 },
      { factor: q, exponent: 1 },
    ]);
    // Trial division needs ~10^9 BigInt steps here; rho needs ~10^5.
    expect(elapsed).toBeLessThan(2000);
  });

  it('returns a prime near 10^18 as its own single factor', () => {
    expect(factorizeBigInt(999_999_999_999_999_989n)).toEqual([
      { factor: 999_999_999_999_999_989n, exponent: 1 },
    ]);
  });

  it('handles repeated and mixed factors', () => {
    const n = 2n ** 10n * 3n ** 4n * 1_000_003n ** 2n;
    const factors = factorizeBigInt(n);
    expect(factors).toEqual([
      { factor: 2n, exponent: 10 },
      { factor: 3n, exponent: 4 },
      { factor: 1_000_003n, exponent: 2 },
    ]);
    expect(expand(factors)).toBe(n);
    expect(factorizeBigInt(10n ** 18n)).toEqual([
      { factor: 2n, exponent: 18 },
      { factor: 5n, exponent: 18 },
    ]);
  });

  it('returns no factors for 1 and rejects n < 1', () => {
    expect(factorizeBigInt(1n)).toEqual([]);
    expect(() => factorizeBigInt(0n)).toThrow(RangeError);
    expect(() => pollardRhoBigInt(1n)).toThrow(RangeError);
  });
});

describe('primeCount (me-numeric-45)', () => {
  it('matches the sieve for every x up to 3000 (including non-integers)', () => {
    const primes = sieveOfEratosthenes(3000);
    let k = 0;
    for (let x = 0; x <= 3000; x++) {
      while (k < primes.length && (primes[k] ?? Infinity) <= x) k++;
      expect(primeCount(x), `x=${x}`).toBe(k);
      expect(primeCount(x + 0.5), `x=${x + 0.5}`).toBe(k);
    }
  });

  // Published values of π(10^k), OEIS A006880.
  it.each([
    [1e6, 78_498],
    [1e7, 664_579],
    [1e8, 5_761_455],
    [1e9, 50_847_534],
    [1e10, 455_052_511],
  ])('π(%d) = %d', (x, expected) => {
    expect(primeCount(x)).toBe(expected);
  });

  // The π(10^12) row takes about 0.5 s plain and about 3.9 s under v8 coverage in a merged run.
  it.each([[1e12, 37_607_912_018]])('π(%d) = %d', { timeout: 30_000 }, (x, expected) => {
    expect(primeCount(x)).toBe(expected);
  });

  it('rejects non-finite and unsafe inputs', () => {
    expect(() => primeCount(Number.POSITIVE_INFINITY)).toThrow(RangeError);
    expect(() => primeCount(Number.NEGATIVE_INFINITY)).toThrow(RangeError);
    expect(() => primeCount(Number.NaN)).toThrow(RangeError);
    expect(() => primeCount(2 ** 60)).toThrow(RangeError);
  });
});

describe('sumOfDivisors / isPerfectNumber (me-numeric-47)', () => {
  it.each([
    [7, 18],
    [13, 14],
    [31, 10],
    [89, 8],
    [3, 33],
  ])('σ(%d^%d) is exact although p^(e+1) exceeds 2^53', (p, e) => {
    // Closed form σ(p^e) = (p^(e+1) - 1) / (p - 1), evaluated in BigInt.
    const expected = (BigInt(p) ** BigInt(e + 1) - 1n) / BigInt(p - 1);
    expect(BigInt(sumOfDivisors(p ** e))).toBe(expected);
  });

  it('σ(2^52) = 2^53 - 1', () => {
    expect(sumOfDivisors(2 ** 52)).toBe(2 ** 53 - 1);
  });

  it('σ(n) agrees with a direct divisor sum for n ≤ 2000', () => {
    for (let n = 1; n <= 2000; n++) {
      let direct = 0;
      for (let d = 1; d <= n; d++) if (n % d === 0) direct += d;
      expect(sumOfDivisors(n), `n=${n}`).toBe(direct);
    }
  });

  it('recognises the perfect numbers 2^16(2^17-1) and 2^18(2^19-1)', () => {
    expect(isPerfectNumber(8_589_869_056)).toBe(true);
    expect(isPerfectNumber(137_438_691_328)).toBe(true);
    expect(isPerfectNumber(137_438_691_329)).toBe(false);
  });
});

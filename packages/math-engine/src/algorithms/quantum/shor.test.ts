/**
 * Input guards of the Shor simulation: primes, tiny inputs and the safe-integer limit of the
 * classical period finder.
 */

import { describe, expect, it } from 'vitest';
import { findPeriod, MAX_SHOR_N, shorAlgorithm } from './shor';

describe('shorAlgorithm input guards', () => {
  it.each([2, 3, 5, 11, 13, 17, 97])('reports %i as prime without burning attempts', (n) => {
    const result = shorAlgorithm(n, 10);
    expect(result.prime).toBe(true);
    expect(result.success).toBe(false);
    expect(result.factors).toEqual([n]);
    expect(result.steps.some((s) => s.includes('Attempt'))).toBe(false);
    expect(result.steps.at(-1)).toContain('prime');
  });

  it('never reports [2, 1] for n = 2', () => {
    expect(shorAlgorithm(2).factors).not.toEqual([2, 1]);
  });

  it('still factors composites and marks them non-prime', () => {
    const even = shorAlgorithm(14);
    expect(even).toMatchObject({ success: true, prime: false, factors: [2, 7] });
    const odd = shorAlgorithm(15, 20);
    expect(odd.prime).toBe(false);
    if (odd.success) {
      expect((odd.factors[0] ?? 0) * (odd.factors[1] ?? 0)).toBe(15);
    }
  });

  it.each([0, 1, -15, 15.5, Number.NaN])('rejects %s, which has no prime factorization', (n) => {
    expect(() => shorAlgorithm(n)).toThrow(RangeError);
  });

  it('rejects n above the safe-integer limit of the period finder', () => {
    expect(() => shorAlgorithm(MAX_SHOR_N + 2)).toThrow(RangeError);
  });
});

describe('findPeriod safe-integer limit', () => {
  it('is exactly the largest n whose residue products stay exact doubles', () => {
    // Residues are below n, so the largest product is (n - 1)²; it must not exceed 2^53 - 1.
    expect((MAX_SHOR_N - 1) ** 2).toBeLessThanOrEqual(Number.MAX_SAFE_INTEGER);
    expect(MAX_SHOR_N ** 2).toBeGreaterThan(Number.MAX_SAFE_INTEGER);
  });

  it('refuses a modulus whose products would round', () => {
    expect(() => findPeriod(2, MAX_SHOR_N + 1)).toThrow(RangeError);
  });

  it('agrees with modular exponentiation below the limit', () => {
    // ord_15(2) = 4, ord_21(2) = 6, ord_35(3) = 12
    expect(findPeriod(2, 15)).toBe(4);
    expect(findPeriod(2, 21)).toBe(6);
    expect(findPeriod(3, 35)).toBe(12);
  });
});

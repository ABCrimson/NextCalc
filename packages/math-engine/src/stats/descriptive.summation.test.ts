/**
 * Summation accuracy tests for descriptive statistics and covariance.
 *
 * Reference values are exact: 1e100 + 1 - 1e100 = 1 and the mean of two
 * copies of 1e308 is 1e308 (finite although the plain sum overflows).
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { covariance } from './correlation';
import { mean, median, preciseSum, quartiles, sum, variance } from './descriptive';

type MathWithSumPrecise = { sumPrecise?: (items: Iterable<number>) => number };
const mathRef = Math as unknown as MathWithSumPrecise;
const nativeSumPrecise = mathRef.sumPrecise;

afterEach(() => {
  if (nativeSumPrecise === undefined) {
    delete mathRef.sumPrecise;
  } else {
    mathRef.sumPrecise = nativeSumPrecise;
  }
});

describe('compensated summation (fallback path)', () => {
  it('keeps a small addend between two cancelling large ones', () => {
    delete mathRef.sumPrecise;
    expect(sum([1e100, 1, -1e100])).toBe(1);
    expect(mean([1e100, 1, -1e100])).toBe(1 / 3);
  });

  it('does not overflow the mean of large finite values', () => {
    delete mathRef.sumPrecise;
    expect(mean([1e308, 1e308])).toBe(1e308);
    // Exact mean is 2e308 / 3 = (2 / 3) * 1e308.
    expect(Math.abs(mean([1.5e308, 1.5e308, -1e308]) / 1e308 - 2 / 3)).toBeLessThan(1e-15);
    expect(Number.isFinite(mean([1.7e308, 1.7e308, 1.7e308]))).toBe(true);
  });

  it('returns Infinity from sum only when the true sum overflows', () => {
    delete mathRef.sumPrecise;
    expect(sum([1e308, 1e308, -1e308])).toBe(1e308);
    expect(sum([1e308, 1e308])).toBe(Number.POSITIVE_INFINITY);
  });

  it('keeps variance and covariance exact on small integer data', () => {
    delete mathRef.sumPrecise;
    expect(variance([1, 2, 3, 4, 5], true)).toBe(2.5);
    expect(covariance([1, 2, 3, 4, 5], [2, 4, 5, 4, 5], true)).toBe(1.5);
  });
});

describe('Math.sumPrecise feature detection', () => {
  it('delegates to Math.sumPrecise when the engine provides it', () => {
    const spy = vi.fn((items: Iterable<number>) => {
      let total = 0;
      for (const v of items) total += v;
      return total;
    });
    mathRef.sumPrecise = spy;
    expect(preciseSum([1, 2, 3])).toBe(6);
    expect(spy).toHaveBeenCalledTimes(1);
  });
});

describe('quartiles q2', () => {
  it('equals the median for odd and even lengths', () => {
    const odd = [9, 1, 7, 3, 5, 2, 8];
    const even = [0.1, 0.7, 0.3, 0.9, 0.2, 0.4];
    expect(quartiles(odd).q2).toBe(median(odd));
    expect(quartiles(even).q2).toBe(median(even));
  });
});

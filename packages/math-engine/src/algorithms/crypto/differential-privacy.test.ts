/**
 * Tests for Differential Privacy
 *
 * Covers:
 * - Laplace and Gaussian mechanisms
 * - Exponential mechanism
 * - Private queries (count, sum, mean, histogram)
 * - Privacy budget composition
 * - Epsilon-delta guarantees
 */

import * as fc from 'fast-check';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  analyticGaussianSigma,
  exponentialMechanism,
  gaussianMechanism,
  laplaceMechanism,
  PrivacyBudget,
  privateCount,
  privateHistogram,
  privateMean,
  privateSum,
  reportNoisyMax,
} from './differential-privacy';

describe('Differential Privacy', () => {
  describe('laplaceMechanism', () => {
    it('should add noise to true value', () => {
      const trueValue = 100;
      const sensitivity = 1;
      const epsilon = 1.0;

      const noisyValue = laplaceMechanism(trueValue, sensitivity, epsilon);

      expect(noisyValue).not.toBe(trueValue); // Should add noise
      expect(typeof noisyValue).toBe('number');
    });

    it('should throw error for non-positive epsilon', () => {
      expect(() => laplaceMechanism(100, 1, 0)).toThrow('Epsilon must be positive');
      expect(() => laplaceMechanism(100, 1, -1)).toThrow('Epsilon must be positive');
    });

    it('should add more noise with smaller epsilon (more privacy)', () => {
      const trueValue = 1000;
      const sensitivity = 1;

      const trials = 100;

      // High epsilon (less privacy, less noise)
      const highEpsilonErrors = [];
      for (let i = 0; i < trials; i++) {
        const noisy = laplaceMechanism(trueValue, sensitivity, 10.0);
        highEpsilonErrors.push(Math.abs(noisy - trueValue));
      }

      // Low epsilon (more privacy, more noise)
      const lowEpsilonErrors = [];
      for (let i = 0; i < trials; i++) {
        const noisy = laplaceMechanism(trueValue, sensitivity, 0.1);
        lowEpsilonErrors.push(Math.abs(noisy - trueValue));
      }

      const avgHighError = highEpsilonErrors.reduce((a, b) => a + b) / trials;
      const avgLowError = lowEpsilonErrors.reduce((a, b) => a + b) / trials;

      // Low epsilon should have more error (more noise)
      expect(avgLowError).toBeGreaterThan(avgHighError);
    });

    it('property: noise is symmetric around true value', async () => {
      await fc.assert(
        fc.property(
          fc.float({ min: Math.fround(0), max: Math.fround(1000), noNaN: true }),
          fc.float({ min: Math.fround(0.1), max: Math.fround(10), noNaN: true }),
          (trueValue, epsilon) => {
            const sensitivity = 1;

            // 500 samples: by LLN the sample mean converges tightly.
            // Laplace(0, b) mean has std dev b*sqrt(2/n) ≈ b*0.0632 for n=500.
            // Tolerance of 3*b corresponds to ~47 sigma — statistically certain.
            const samples = 500;
            const values = Array.from({ length: samples }, () =>
              laplaceMechanism(trueValue, sensitivity, epsilon),
            );

            const mean = values.reduce((a, b) => a + b, 0) / samples;

            // 3 scale units (b = sensitivity/epsilon) is a statistically sound
            // tolerance: the sample mean is within this bound with overwhelming
            // probability (failure probability < 10^-100 per CLT).
            expect(Math.abs(mean - trueValue)).toBeLessThan(3 * (sensitivity / epsilon));
          },
        ),
        { numRuns: 5 }, // Fewer runs due to sampling
      );
    });

    it('should scale noise with sensitivity', () => {
      const trueValue = 100;
      const epsilon = 1.0;

      const lowSensitivity = 1;
      const highSensitivity = 10;

      const trials = 100;

      const lowSensErrors = Array.from({ length: trials }, () =>
        Math.abs(laplaceMechanism(trueValue, lowSensitivity, epsilon) - trueValue),
      );

      const highSensErrors = Array.from({ length: trials }, () =>
        Math.abs(laplaceMechanism(trueValue, highSensitivity, epsilon) - trueValue),
      );

      const avgLowError = lowSensErrors.reduce((a, b) => a + b) / trials;
      const avgHighError = highSensErrors.reduce((a, b) => a + b) / trials;

      expect(avgHighError).toBeGreaterThan(avgLowError);
    });
  });

  describe('gaussianMechanism', () => {
    it('should add Gaussian noise to true value', () => {
      const trueValue = 100;
      const sensitivity = 1;
      const epsilon = 1.0;
      const delta = 1e-5;

      const noisyValue = gaussianMechanism(trueValue, sensitivity, epsilon, delta);

      expect(noisyValue).not.toBe(trueValue);
      expect(typeof noisyValue).toBe('number');
    });

    it('should throw error for invalid privacy parameters', () => {
      expect(() => gaussianMechanism(100, 1, 0, 1e-5)).toThrow('Invalid privacy parameters');
      expect(() => gaussianMechanism(100, 1, 1, 0)).toThrow('Invalid privacy parameters');
      expect(() => gaussianMechanism(100, 1, 1, 1)).toThrow('Invalid privacy parameters');
    });

    it('should add more noise with smaller epsilon', () => {
      const trueValue = 1000;
      const sensitivity = 1;
      const delta = 1e-5;

      const trials = 100;

      const highEpsilonErrors = Array.from({ length: trials }, () =>
        Math.abs(gaussianMechanism(trueValue, sensitivity, 10.0, delta) - trueValue),
      );

      const lowEpsilonErrors = Array.from({ length: trials }, () =>
        Math.abs(gaussianMechanism(trueValue, sensitivity, 0.1, delta) - trueValue),
      );

      const avgHighError = highEpsilonErrors.reduce((a, b) => a + b) / trials;
      const avgLowError = lowEpsilonErrors.reduce((a, b) => a + b) / trials;

      expect(avgLowError).toBeGreaterThan(avgHighError);
    });

    it('should calibrate noise based on delta parameter', () => {
      const trueValue = 100;
      const sensitivity = 1;
      const epsilon = 1.0;

      const smallDelta = gaussianMechanism(trueValue, sensitivity, epsilon, 1e-10);
      const largeDelta = gaussianMechanism(trueValue, sensitivity, epsilon, 1e-3);

      // Both should be noisy but in valid range
      expect(typeof smallDelta).toBe('number');
      expect(typeof largeDelta).toBe('number');
    });
  });

  describe('exponentialMechanism', () => {
    it('should select output based on utility function', () => {
      const outputs = ['A', 'B', 'C'];
      const utilityFunction = (output: string) => {
        return output === 'B' ? 10 : 0; // B has highest utility
      };

      const sensitivity = 1;
      const epsilon = 10.0; // High epsilon favors high utility

      const trials = 100;
      const selections = Array.from({ length: trials }, () =>
        exponentialMechanism(outputs, utilityFunction, sensitivity, epsilon),
      );

      const countB = selections.filter((s) => s === 'B').length;

      // Should heavily favor 'B'
      expect(countB).toBeGreaterThan(trials * 0.7);
    });

    it('should respect privacy budget (smaller epsilon = more randomness)', () => {
      const outputs = [1, 2, 3, 4, 5];
      const utilityFunction = (output: number) => output; // Prefer larger numbers

      const sensitivity = 1;
      const trials = 100;

      // High epsilon: should select 5 frequently
      const highEpsilonSelections = Array.from({ length: trials }, () =>
        exponentialMechanism(outputs, utilityFunction, sensitivity, 10.0),
      );

      // Low epsilon: more random selections
      const lowEpsilonSelections = Array.from({ length: trials }, () =>
        exponentialMechanism(outputs, utilityFunction, sensitivity, 0.1),
      );

      const highCount5 = highEpsilonSelections.filter((s) => s === 5).length;
      const lowCount5 = lowEpsilonSelections.filter((s) => s === 5).length;

      expect(highCount5).toBeGreaterThan(lowCount5);
    });

    it('should handle equal utilities uniformly', () => {
      const outputs = [1, 2, 3];
      const utilityFunction = () => 1; // All equal utility

      const sensitivity = 1;
      const epsilon = 1.0;

      const trials = 300;
      const selections = Array.from({ length: trials }, () =>
        exponentialMechanism(outputs, utilityFunction, sensitivity, epsilon),
      );

      const counts = [1, 2, 3].map((val) => selections.filter((s) => s === val).length);

      // Should be roughly uniform
      for (const count of counts) {
        expect(count).toBeGreaterThan(trials / 3 - 50);
        expect(count).toBeLessThan(trials / 3 + 50);
      }
    });
  });

  describe('privateCount', () => {
    it('should add noise to count query', () => {
      const trueCount = 100;
      const epsilon = 1.0;

      const noisyCount = privateCount(trueCount, epsilon);

      expect(noisyCount).not.toBe(trueCount);
      expect(typeof noisyCount).toBe('number');
    });

    it('should have sensitivity of 1 for counting', () => {
      const trueCount = 50;
      const epsilon = 1.0;

      const trials = 100;
      const noisyCounts = Array.from({ length: trials }, () => privateCount(trueCount, epsilon));

      const errors = noisyCounts.map((c) => Math.abs(c - trueCount));
      const avgError = errors.reduce((a, b) => a + b) / trials;

      // Should be around sensitivity/epsilon = 1/1 = 1
      expect(avgError).toBeLessThan(3);
    });
  });

  describe('privateSum', () => {
    it('should add noise to sum query', () => {
      const trueSum = 1000;
      const maxContribution = 10;
      const epsilon = 1.0;

      const noisySum = privateSum(trueSum, maxContribution, epsilon);

      expect(noisySum).not.toBe(trueSum);
      expect(typeof noisySum).toBe('number');
    });

    it('should scale noise with max contribution', () => {
      const trueSum = 1000;
      const epsilon = 1.0;

      const trials = 100;

      const lowContribErrors = Array.from({ length: trials }, () =>
        Math.abs(privateSum(trueSum, 1, epsilon) - trueSum),
      );

      const highContribErrors = Array.from({ length: trials }, () =>
        Math.abs(privateSum(trueSum, 100, epsilon) - trueSum),
      );

      const avgLowError = lowContribErrors.reduce((a, b) => a + b) / trials;
      const avgHighError = highContribErrors.reduce((a, b) => a + b) / trials;

      expect(avgHighError).toBeGreaterThan(avgLowError);
    });
  });

  describe('privateMean', () => {
    it('should compute private mean of dataset', () => {
      // Scale (100-0)/5/1 = 20; Math.random gives 0.75 then 0.25, so noise = 20*(ln4 - ln(4/3)) = 20*ln3
      vi.spyOn(Math, 'random').mockImplementation(sequence(0.75, 0.25));
      expect(privateMean([10, 20, 30, 40, 50], [0, 100], 1.0)).toBeCloseTo(
        30 + 20 * Math.log(3),
        10,
      );
    });

    it('should clamp values to bounds', () => {
      // Clamped [5, 10, 100], mean 115/3; scale 100/3; same draws give noise (100/3)*ln3
      vi.spyOn(Math, 'random').mockImplementation(sequence(0.75, 0.25));
      expect(privateMean([5, 10, 150], [0, 100], 1.0)).toBeCloseTo(
        115 / 3 + (100 / 3) * Math.log(3),
        10,
      );
    });

    it('should have smaller noise with larger dataset', () => {
      const bounds: readonly [number, number] = [0, 100];
      const epsilon = 1.0;

      const smallDataset = Array(10).fill(50);
      const largeDataset = Array(1000).fill(50);

      const trials = 50;

      const smallErrors = Array.from({ length: trials }, () =>
        Math.abs(privateMean(smallDataset, bounds, epsilon) - 50),
      );

      const largeErrors = Array.from({ length: trials }, () =>
        Math.abs(privateMean(largeDataset, bounds, epsilon) - 50),
      );

      const avgSmallError = smallErrors.reduce((a, b) => a + b) / trials;
      const avgLargeError = largeErrors.reduce((a, b) => a + b) / trials;

      expect(avgLargeError).toBeLessThan(avgSmallError);
    });
  });

  describe('privateHistogram', () => {
    it('should compute histogram with noise', () => {
      const data = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
      const bins = 5;
      const epsilon = 1.0;

      const histogram = privateHistogram(data, [0, 10], bins, epsilon);

      expect(histogram).toHaveLength(bins);

      // All counts should be non-negative
      for (const count of histogram) {
        expect(count).toBeGreaterThanOrEqual(0);
      }
    });

    it('should roughly preserve the total count across bins', () => {
      const data = Array(100)
        .fill(0)
        .map((_, i) => i);
      const bins = 10;
      const epsilon = 1.0;

      const histogram = privateHistogram(data, [0, 100], bins, epsilon);

      expect(histogram).toHaveLength(bins);

      // Total count should be roughly preserved (with noise).
      // Bins are disjoint, so each gets the full ε (parallel composition):
      // Laplace noise with scale 1/ε = 1, and negative counts clip to 0.
      const totalCount = histogram.reduce((a, b) => a + b, 0);
      expect(Math.abs(totalCount - 100)).toBeLessThan(200);
    });

    it('should round counts to integers', () => {
      const data = [1, 2, 3];
      const bins = 3;
      const epsilon = 1.0;

      const histogram = privateHistogram(data, [0, 3], bins, epsilon);

      for (const count of histogram) {
        expect(Number.isInteger(count)).toBe(true);
      }
    });
  });

  describe('PrivacyBudget', () => {
    it('should track remaining privacy budget', () => {
      const budget = new PrivacyBudget(1.0, 1e-5);

      expect(budget.getRemaining().epsilon).toBe(1.0);
      expect(budget.getRemaining().delta).toBe(1e-5);
    });

    it('should spend budget on queries', () => {
      const budget = new PrivacyBudget(1.0, 1e-5);

      const success = budget.spendBasic(0.3, 1e-6);

      expect(success).toBe(true);
      expect(budget.getRemaining().epsilon).toBeCloseTo(0.7, 5);
      expect(budget.getRemaining().delta).toBeCloseTo(9e-6, 10);
    });

    it('should reject queries exceeding budget', () => {
      const budget = new PrivacyBudget(1.0, 1e-5);

      const success = budget.spendBasic(1.5, 0);

      expect(success).toBe(false);
      expect(budget.getRemaining().epsilon).toBe(1.0); // Unchanged
    });

    it('should handle advanced composition', () => {
      const composition = PrivacyBudget.advancedCompositionBound(0.1, 10, 1e-6);

      expect(composition.totalEpsilon).toBeDefined();
      expect(composition.totalDelta).toBeDefined();
      expect(composition.totalDelta).toBeGreaterThan(0);
    });

    it('should track multiple spends', () => {
      const budget = new PrivacyBudget(1.0, 0);

      budget.spendBasic(0.2, 0);
      budget.spendBasic(0.3, 0);
      budget.spendBasic(0.1, 0);

      expect(budget.getRemaining().epsilon).toBeCloseTo(0.4, 5);
    });
  });

  describe('reportNoisyMax', () => {
    it('should find index of maximum value with noise', () => {
      const values = [10, 20, 100, 30, 40]; // Max at index 2
      const sensitivity = 1;
      const epsilon = 10.0; // High epsilon to favor true max

      const trials = 100;
      const indices = Array.from({ length: trials }, () =>
        reportNoisyMax(values, sensitivity, epsilon),
      );

      const count2 = indices.filter((i) => i === 2).length;

      // Should frequently select index 2
      expect(count2).toBeGreaterThan(trials * 0.7);
    });

    it('should be more random with lower epsilon', () => {
      const values = [10, 20, 30, 40, 50]; // Max at index 4

      const trials = 100;

      const highEpsilonIndices = Array.from({ length: trials }, () =>
        reportNoisyMax(values, 1, 10.0),
      );

      const lowEpsilonIndices = Array.from({ length: trials }, () =>
        reportNoisyMax(values, 1, 0.1),
      );

      const highCount4 = highEpsilonIndices.filter((i) => i === 4).length;
      const lowCount4 = lowEpsilonIndices.filter((i) => i === 4).length;

      expect(highCount4).toBeGreaterThan(lowCount4);
    });

    it('should return valid index', () => {
      const values = [1, 2, 3, 4, 5];
      const sensitivity = 1;
      const epsilon = 1.0;

      const index = reportNoisyMax(values, sensitivity, epsilon);

      expect(index).toBeGreaterThanOrEqual(0);
      expect(index).toBeLessThan(values.length);
    });
  });

  describe('Privacy Guarantees', () => {
    it('should maintain epsilon-differential privacy for counting', () => {
      const epsilon = 1.0;

      const count1 = 100;
      const count2 = 101; // Neighboring database (differs by 1)

      const trials = 1000;

      const noisy1 = Array.from({ length: trials }, () => privateCount(count1, epsilon));
      const noisy2 = Array.from({ length: trials }, () => privateCount(count2, epsilon));

      // Distributions should be similar (epsilon-close)
      const mean1 = noisy1.reduce((a, b) => a + b) / trials;
      const mean2 = noisy2.reduce((a, b) => a + b) / trials;

      expect(Math.abs(mean1 - mean2)).toBeLessThan(5); // Close means
    });

    it('property: smaller epsilon provides stronger privacy', async () => {
      await fc.assert(
        fc.property(
          fc.float({ min: Math.fround(0.1), max: Math.fround(0.5), noNaN: true }),
          fc.float({ min: Math.fround(1.0), max: Math.fround(5.0), noNaN: true }),
          (lowEps, highEps) => {
            const trueValue = 100;
            const sensitivity = 1;

            // Average 200 samples per epsilon level. The expected absolute error
            // for Laplace(0, b) is b = sensitivity/epsilon, so the ratio of
            // expected errors is highEps/lowEps >= 1.0/0.5 = 2. With 200 samples
            // the sample mean absolute error is tightly concentrated around its
            // expectation (std dev ≈ b/sqrt(200)), making the directional
            // assertion deterministically reliable.
            const n = 200;
            const avgLowEpsError =
              Array.from({ length: n }, () =>
                Math.abs(laplaceMechanism(trueValue, sensitivity, lowEps) - trueValue),
              ).reduce((a, b) => a + b, 0) / n;

            const avgHighEpsError =
              Array.from({ length: n }, () =>
                Math.abs(laplaceMechanism(trueValue, sensitivity, highEps) - trueValue),
              ).reduce((a, b) => a + b, 0) / n;

            // Low epsilon (more privacy) must produce strictly more noise on average.
            // Expected ratio is lowEps/highEps >= 2 — statistically certain.
            expect(avgLowEpsError).toBeGreaterThan(avgHighEpsError);
          },
        ),
        { numRuns: 10 },
      );
    });

    it('should compose privacy budgets correctly', () => {
      const totalEpsilon = 1.0;
      const numQueries = 5;
      const epsilonPerQuery = totalEpsilon / numQueries;

      const budget = new PrivacyBudget(totalEpsilon, 0);

      for (let i = 0; i < numQueries; i++) {
        const success = budget.spendBasic(epsilonPerQuery, 0);
        expect(success).toBe(true);
      }

      expect(budget.getRemaining().epsilon).toBeCloseTo(0, 5);
    });
  });
});

/** Deterministic source that cycles through the given values */
function sequence(...values: number[]): () => number {
  let i = 0;
  return () => values[i++ % values.length]!;
}

/** Standard normal CDF by composite Simpson integration (independent of the module's erfc) */
function normalCdf(x: number): number {
  const lo = x - 14;
  const steps = 20_000;
  const h = (x - lo) / steps;
  const pdf = (t: number) => Math.exp(-0.5 * t * t) / Math.sqrt(2 * Math.PI);
  let sum = pdf(lo) + pdf(x);
  for (let i = 1; i < steps; i++) sum += (i % 2 === 0 ? 2 : 4) * pdf(lo + i * h);
  return (sum * h) / 3;
}

/** Exact δ of the Gaussian mechanism at noise σ (Balle & Wang 2018, Theorem 8) */
function gaussianDelta(sigma: number, sensitivity: number, epsilon: number): number {
  const a = sensitivity / (2 * sigma) - (epsilon * sigma) / sensitivity;
  const b = -sensitivity / (2 * sigma) - (epsilon * sigma) / sensitivity;
  return normalCdf(a) - Math.exp(epsilon) * normalCdf(b);
}

describe('privateHistogram with public bins (me-algorithms-09)', () => {
  it('counts all-equal data instead of producing NaN bins', () => {
    const histogram = privateHistogram([5, 5, 5, 5], [0, 10], 2, 1e9);

    expect(histogram).toEqual([0, 4]);
  });

  it('uses the public range for bin edges, not the data min/max', () => {
    const low = Array.from({ length: 10 }, (_, i) => i);
    const high = Array.from({ length: 10 }, (_, i) => 100 + i);

    expect(privateHistogram(low, [0, 10], 5, 1e9)).toEqual([2, 2, 2, 2, 2]);
    // Out-of-range values clamp into the edge bins
    expect(privateHistogram(high, [0, 10], 5, 1e9)).toEqual([0, 0, 0, 0, 10]);
  });

  it('spends the full epsilon on every bin (parallel composition)', () => {
    // Noise = b × (E1 − E2) with E = −ln(1 − u); u = 0.5 then 0 gives b × ln 2.
    // Full ε = 1 per bin: b = 1, round(0.693) = 1. An ε/bins split would give b = 4 and 3.
    const histogram = privateHistogram([], [0, 1], 4, 1, sequence(0.5, 0));

    expect(histogram).toEqual([1, 1, 1, 1]);
  });

  it('handles arrays far larger than the spread-argument limit', () => {
    const data = Array.from({ length: 300_000 }, (_, i) => i % 10);

    const histogram = privateHistogram(data, [0, 10], 10, 1e9);

    expect(histogram).toEqual(new Array(10).fill(30_000));
  });

  it('rejects invalid bins and ranges', () => {
    expect(() => privateHistogram([1], [0, 10], 0, 1)).toThrow(RangeError);
    expect(() => privateHistogram([1], [0, 10], 2.5, 1)).toThrow(RangeError);
    expect(() => privateHistogram([1], [10, 0], 2, 1)).toThrow(RangeError);
    expect(() => privateHistogram([Number.NaN], [0, 10], 2, 1)).toThrow(RangeError);
  });
});

describe('noise samplers (me-algorithms-10)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('stays finite when Math.random returns 0', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);

    expect(Number.isFinite(laplaceMechanism(10, 1, 1))).toBe(true);
    expect(Number.isFinite(gaussianMechanism(10, 1, 1, 1e-5))).toBe(true);
  });

  it('accepts an injectable random source', () => {
    expect(laplaceMechanism(0, 1, 1, sequence(0.5, 0))).toBeCloseTo(Math.LN2, 12);
    expect(laplaceMechanism(0, 2, 1, sequence(0, 0.5))).toBeCloseTo(-2 * Math.LN2, 12);

    // Box–Muller with u1 = 1 − 0.5, u2 = 0: z = √(2 ln 2)
    const sigma = analyticGaussianSigma(1, 1, 1e-5);
    expect(gaussianMechanism(0, 1, 1, 1e-5, sequence(0.5, 0))).toBeCloseTo(
      sigma * Math.sqrt(2 * Math.LN2),
      12,
    );
  });
});

describe('input validation and composition (me-algorithms-11)', () => {
  it('analyticGaussianSigma meets δ exactly and is minimal (Balle & Wang 2018)', () => {
    for (const [epsilon, delta] of [
      [0.5, 1e-5],
      [1, 1e-5],
      [4, 1e-6],
    ] as const) {
      const sigma = analyticGaussianSigma(1, epsilon, delta);

      expect(gaussianDelta(sigma, 1, epsilon) / delta).toBeCloseTo(1, 3);
      expect(gaussianDelta(sigma * 0.99, 1, epsilon)).toBeGreaterThan(delta);
    }
  });

  it('analyticGaussianSigma never undershoots the exact δ', () => {
    for (const [s, e, d] of [
      [2, 0.01, 1e-3],
      [1, 0.1, 1e-5],
      [1, 1, 1e-5],
      [1, 10, 1e-5],
    ] as const) {
      expect(gaussianDelta(analyticGaussianSigma(s, e, d), s, e)).toBeLessThanOrEqual(d);
    }
  });

  it('analyticGaussianSigma is tighter than the classical ε < 1 bound and scales with sensitivity', () => {
    const classical = Math.sqrt(2 * Math.log(1.25 / 1e-5)) / 0.5;
    const sigma = analyticGaussianSigma(1, 0.5, 1e-5);

    expect(sigma).toBeLessThan(classical);
    expect(analyticGaussianSigma(3, 0.5, 1e-5)).toBeCloseTo(3 * sigma, 6);
  });

  it('gaussianMechanism and laplaceMechanism reject non-positive sensitivity', () => {
    expect(() => gaussianMechanism(1, 0, 1, 1e-5)).toThrow(RangeError);
    expect(() => laplaceMechanism(1, -1, 1)).toThrow(RangeError);
  });

  it('exponentialMechanism rejects empty outputs, zero sensitivity and non-positive epsilon', () => {
    expect(() => exponentialMechanism([], () => 1, 1, 1)).toThrow(RangeError);
    expect(() => exponentialMechanism([1, 2], (x) => x, 0, 1)).toThrow(RangeError);
    expect(() => exponentialMechanism([1, 2], (x) => x, 1, 0)).toThrow(RangeError);
  });

  it('spendBasic rejects negative spends and leaves the budget unchanged', () => {
    const budget = new PrivacyBudget(1, 1e-5);

    expect(() => budget.spendBasic(-1)).toThrow(RangeError);
    expect(() => budget.spendBasic(0.1, -1e-6)).toThrow(RangeError);
    expect(budget.getRemaining()).toEqual({ epsilon: 1, delta: 1e-5 });
  });

  it('advancedCompositionBound matches Dwork & Roth Theorem 3.20 and spends nothing', () => {
    const budget = new PrivacyBudget(1, 1e-5);
    const k = 10;
    const bound = PrivacyBudget.advancedCompositionBound(0.1, k, 1e-6, 1e-7);

    // ε' = ε√(2k ln(1/δ')) + kε(e^ε − 1), δ_total = kδ + δ'
    expect(bound.totalEpsilon).toBeCloseTo(
      0.1 * Math.sqrt(2 * k * Math.log(1e6)) + k * 0.1 * Math.expm1(0.1),
      12,
    );
    expect(bound.totalDelta).toBeCloseTo(k * 1e-7 + 1e-6, 18);
    expect(budget.getRemaining()).toEqual({ epsilon: 1, delta: 1e-5 });
    expect(() => PrivacyBudget.advancedCompositionBound(0.1, 0, 1e-6)).toThrow(RangeError);
    expect(() => PrivacyBudget.advancedCompositionBound(0.1, 10, 0)).toThrow(RangeError);
  });
});

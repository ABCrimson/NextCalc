/**
 * Differential Privacy
 *
 * Provides privacy-preserving mechanisms for data analysis.
 * Implements the Laplace, Gaussian and exponential mechanisms for achieving
 * ε- and (ε, δ)-differential privacy.
 *
 * EDUCATIONAL IMPLEMENTATION — do not use it to protect real data. Noise is drawn
 * by floating-point inverse-transform sampling from `Math.random` (or an injected
 * source), which is not a cryptographically secure generator and is open to the
 * floating-point attack on the Laplace mechanism (Mironov, "On Significance of the
 * Least Significant Bits for Differential Privacy", CCS 2012). Production systems
 * need a vetted library with secure randomness and snapping or discrete noise.
 *
 * References:
 * - "The Algorithmic Foundations of Differential Privacy" - Dwork & Roth, 2014
 * - "Improving the Gaussian Mechanism for Differential Privacy: Analytical
 *   Calibration and Optimal Denoising" - Balle & Wang, ICML 2018
 *
 * Time Complexity: O(1) per noise sample; O(n + bins) for a histogram
 * Space Complexity: O(1) per noise sample; O(bins) for a histogram
 */

/**
 * Source of uniform random numbers in [0, 1), like `Math.random`
 */
export type RandomSource = () => number;

/** Bound on the relative error of {@link erfc} (fractional error 1.2e-7, doubled) */
const ERFC_REL_ERROR = 2.5e-7;

/**
 * Laplacian Mechanism
 *
 * Adds Laplace noise calibrated to sensitivity and privacy budget (ε).
 * Achieves ε-differential privacy.
 *
 * @param trueValue - True query result
 * @param sensitivity - Global L1 sensitivity of the query (positive)
 * @param epsilon - Privacy budget (smaller = more privacy, less utility)
 * @param rng - Uniform [0, 1) source; defaults to `Math.random`
 * @returns Privatized result
 */
export function laplaceMechanism(
  trueValue: number,
  sensitivity: number,
  epsilon: number,
  rng: RandomSource = Math.random,
): number {
  if (!(Number.isFinite(epsilon) && epsilon > 0)) {
    throw new RangeError('Epsilon must be positive and finite');
  }
  assertPositiveSensitivity(sensitivity);

  // Scale parameter: Δf / ε
  return trueValue + sampleLaplace(sensitivity / epsilon, rng);
}

/**
 * Gaussian Mechanism
 *
 * Adds Gaussian noise calibrated to sensitivity and privacy budget.
 * Achieves (ε, δ)-differential privacy for every ε > 0, using the analytic
 * calibration of Balle & Wang (see {@link analyticGaussianSigma}) rather than the
 * classical σ = Δ√(2 ln(1.25/δ))/ε, which is only valid for ε < 1.
 *
 * @param trueValue - True query result
 * @param sensitivity - L2 sensitivity (positive)
 * @param epsilon - Privacy budget
 * @param delta - Failure probability, 0 < δ < 1
 * @param rng - Uniform [0, 1) source; defaults to `Math.random`
 * @returns Privatized result
 */
export function gaussianMechanism(
  trueValue: number,
  sensitivity: number,
  epsilon: number,
  delta: number,
  rng: RandomSource = Math.random,
): number {
  const sigma = analyticGaussianSigma(sensitivity, epsilon, delta);
  return sampleGaussian(trueValue, sigma, rng);
}

/**
 * Gaussian noise σ that makes the Gaussian mechanism (ε, δ)-DP: the smallest such σ up to the erfc approximation error, rounded up so the guarantee always holds.
 *
 * Balle & Wang (2018), Theorem 8: the mechanism is (ε, δ)-DP exactly when
 *   Φ(Δ/(2σ) − εσ/Δ) − e^ε Φ(−Δ/(2σ) − εσ/Δ) ≤ δ.
 * The left side decreases in σ, so bisection finds the smallest such σ.
 *
 * @param sensitivity - L2 sensitivity Δ (positive)
 * @param epsilon - Privacy budget (positive)
 * @param delta - Failure probability, 0 < δ < 1
 */
export function analyticGaussianSigma(sensitivity: number, epsilon: number, delta: number): number {
  if (
    !(Number.isFinite(epsilon) && epsilon > 0) ||
    !(Number.isFinite(delta) && delta > 0 && delta < 1)
  ) {
    throw new RangeError('Invalid privacy parameters: need ε > 0 and 0 < δ < 1');
  }
  assertPositiveSensitivity(sensitivity);

  const deltaAt = (sigma: number): number => {
    const a = sensitivity / (2 * sigma) - (epsilon * sigma) / sensitivity;
    const b = -sensitivity / (2 * sigma) - (epsilon * sigma) / sensitivity;
    const upper = normalCdf(a);
    const lower = Math.exp(epsilon) * normalCdf(b);
    return upper - lower + ERFC_REL_ERROR * (upper + lower);
  };

  // Bracket the root: δ(σ) → 1 as σ → 0 and δ(σ) → 0 as σ → ∞
  let lo = 0;
  let hi = sensitivity;
  while (deltaAt(hi) > delta) {
    lo = hi;
    hi *= 2;
  }

  for (let i = 0; i < 200 && hi - lo > 1e-12 * hi; i++) {
    const mid = (lo + hi) / 2;
    if (deltaAt(mid) > delta) {
      lo = mid;
    } else {
      hi = mid;
    }
  }

  return hi;
}

/**
 * Exponential Mechanism
 *
 * Selects output based on utility function with differential privacy.
 * Used for non-numeric queries.
 *
 * @param outputs - Possible outputs (non-empty)
 * @param utilityFunction - Maps each output to utility score
 * @param sensitivity - Sensitivity of utility function (positive)
 * @param epsilon - Privacy budget (positive)
 * @param rng - Uniform [0, 1) source; defaults to `Math.random`
 * @returns Selected output with privacy guarantee
 */
export function exponentialMechanism<T>(
  outputs: ReadonlyArray<T>,
  utilityFunction: (output: T) => number,
  sensitivity: number,
  epsilon: number,
  rng: RandomSource = Math.random,
): T {
  if (outputs.length === 0) {
    throw new RangeError('Exponential mechanism needs at least one output');
  }
  if (!(Number.isFinite(epsilon) && epsilon > 0)) {
    throw new RangeError('Epsilon must be positive and finite');
  }
  assertPositiveSensitivity(sensitivity);

  // Compute probabilities proportional to exp(ε × utility / (2×Δu))
  const scores = outputs.map(utilityFunction);
  let maxScore = Number.NEGATIVE_INFINITY;
  for (const score of scores) {
    if (score > maxScore) maxScore = score;
  }

  const weights = scores.map((score) =>
    Math.exp((epsilon * (score - maxScore)) / (2 * sensitivity)),
  );

  const totalWeight = weights.reduce((sum, w) => sum + w, 0);

  // Sample according to probabilities
  const random = rng() * totalWeight;
  let cumulative = 0;

  for (let i = 0; i < outputs.length; i++) {
    cumulative += weights[i]!;
    if (random < cumulative) {
      return outputs[i]!;
    }
  }

  return outputs[outputs.length - 1]!;
}

/**
 * Count Query with Differential Privacy
 *
 * @param count - True count
 * @param epsilon - Privacy budget
 * @returns Noisy count
 */
export function privateCount(count: number, epsilon: number): number {
  // Sensitivity of counting query is 1
  return laplaceMechanism(count, 1, epsilon);
}

/**
 * Sum Query with Differential Privacy
 *
 * @param sum - True sum
 * @param maxContribution - Maximum contribution per individual
 * @param epsilon - Privacy budget
 * @returns Noisy sum
 */
export function privateSum(sum: number, maxContribution: number, epsilon: number): number {
  // Sensitivity is max contribution
  return laplaceMechanism(sum, maxContribution, epsilon);
}

/**
 * Mean Query with Differential Privacy
 *
 * @param values - Dataset
 * @param bounds - [min, max] value bounds
 * @param epsilon - Privacy budget
 * @returns Noisy mean
 */
export function privateMean(
  values: ReadonlyArray<number>,
  bounds: readonly [number, number],
  epsilon: number,
): number {
  const [min, max] = bounds;
  const n = values.length;

  // Clamp values to bounds
  const clampedValues = values.map((v) => Math.max(min, Math.min(max, v)));

  // True mean
  const trueMean = clampedValues.reduce((sum, v) => sum + v, 0) / n;

  // Sensitivity: (max - min) / n
  const sensitivity = (max - min) / n;

  return laplaceMechanism(trueMean, sensitivity, epsilon);
}

/**
 * Histogram with Differential Privacy
 *
 * Bin edges come from the public `range` and `bins`, never from the data, so
 * the edges themselves leak nothing. Values outside the range clamp into the
 * edge bins. Adding or removing one record changes exactly one count by 1, so
 * the bins are disjoint queries and parallel composition lets every bin use the
 * full ε with Laplace(1/ε) noise. Rounding and clipping at 0 are post-processing.
 *
 * @param data - Data points (finite numbers)
 * @param range - Public [min, max] of the histogram domain, min < max
 * @param bins - Number of equal-width bins (positive integer)
 * @param epsilon - Privacy budget
 * @param rng - Uniform [0, 1) source; defaults to `Math.random`
 * @returns Noisy, non-negative integer counts, one per bin
 */
export function privateHistogram(
  data: ReadonlyArray<number>,
  range: readonly [number, number],
  bins: number,
  epsilon: number,
  rng: RandomSource = Math.random,
): ReadonlyArray<number> {
  const [min, max] = range;
  if (!(Number.isInteger(bins) && bins > 0)) {
    throw new RangeError('Number of bins must be a positive integer');
  }
  if (!(Number.isFinite(min) && Number.isFinite(max) && min < max)) {
    throw new RangeError('Histogram range must be finite with min < max');
  }

  const binWidth = (max - min) / bins;
  const counts = new Array<number>(bins).fill(0);

  for (const value of data) {
    if (!Number.isFinite(value)) {
      throw new RangeError('Histogram data must be finite numbers');
    }
    const clamped = Math.min(max, Math.max(min, value));
    const binIndex = Math.min(bins - 1, Math.floor((clamped - min) / binWidth));
    counts[binIndex]!++;
  }

  return counts.map((count) => Math.max(0, Math.round(laplaceMechanism(count, 1, epsilon, rng))));
}

/**
 * Privacy budget accounting under composition
 */
export class PrivacyBudget {
  private remainingEpsilon: number;
  private remainingDelta: number;

  constructor(
    public readonly totalEpsilon: number,
    public readonly totalDelta: number = 0,
  ) {
    assertBudgetShare(totalEpsilon, totalDelta);
    this.remainingEpsilon = totalEpsilon;
    this.remainingDelta = totalDelta;
  }

  /**
   * Basic composition: εₜₒₜₐₗ = Σεᵢ, δₜₒₜₐₗ = Σδᵢ.
   * Returns false, spending nothing, when the request exceeds what remains.
   */
  spendBasic(epsilon: number, delta: number = 0): boolean {
    assertBudgetShare(epsilon, delta);
    if (this.remainingEpsilon >= epsilon && this.remainingDelta >= delta) {
      this.remainingEpsilon -= epsilon;
      this.remainingDelta -= delta;
      return true;
    }
    return false;
  }

  /**
   * Advanced composition bound (Dwork & Roth, Theorem 3.20). k adaptive runs of
   * an (ε, δ)-DP mechanism are (ε', kδ + δ')-DP for any δ' in (0, 1), where
   *   ε' = ε√(2k ln(1/δ')) + kε(e^ε − 1).
   * This only computes the bound; it spends nothing from any budget.
   *
   * @param epsilon - Per-run ε
   * @param numQueries - Number of runs k (positive integer)
   * @param deltaPrime - Slack δ' of the theorem, 0 < δ' < 1
   * @param delta - Per-run δ (default 0)
   */
  static advancedCompositionBound(
    epsilon: number,
    numQueries: number,
    deltaPrime: number,
    delta: number = 0,
  ): { totalEpsilon: number; totalDelta: number } {
    assertBudgetShare(epsilon, delta);
    if (!(Number.isInteger(numQueries) && numQueries > 0)) {
      throw new RangeError('Number of queries must be a positive integer');
    }
    if (!(deltaPrime > 0 && deltaPrime < 1)) {
      throw new RangeError("δ' must satisfy 0 < δ' < 1");
    }

    const totalEpsilon =
      epsilon * Math.sqrt(2 * numQueries * Math.log(1 / deltaPrime)) +
      numQueries * epsilon * Math.expm1(epsilon);

    const totalDelta = numQueries * delta + deltaPrime;

    return { totalEpsilon, totalDelta };
  }

  getRemaining(): { epsilon: number; delta: number } {
    return {
      epsilon: this.remainingEpsilon,
      delta: this.remainingDelta,
    };
  }
}

/**
 * Report Noisy Max
 *
 * Privately find the index with maximum value.
 */
export function reportNoisyMax(
  values: ReadonlyArray<number>,
  sensitivity: number,
  epsilon: number,
  rng: RandomSource = Math.random,
): number {
  const noisyValues = values.map((v) => laplaceMechanism(v, sensitivity, epsilon, rng));

  let maxIndex = 0;
  let maxValue = noisyValues[0]!;

  for (let i = 1; i < noisyValues.length; i++) {
    if (noisyValues[i]! > maxValue) {
      maxValue = noisyValues[i]!;
      maxIndex = i;
    }
  }

  return maxIndex;
}

// ============================================================================
// VALIDATION
// ============================================================================

function assertPositiveSensitivity(sensitivity: number): void {
  if (!(Number.isFinite(sensitivity) && sensitivity > 0)) {
    throw new RangeError('Sensitivity must be positive and finite');
  }
}

function assertBudgetShare(epsilon: number, delta: number): void {
  if (!(Number.isFinite(epsilon) && epsilon >= 0)) {
    throw new RangeError('Epsilon must be a non-negative finite number');
  }
  if (!(delta >= 0 && delta < 1)) {
    throw new RangeError('Delta must satisfy 0 ≤ δ < 1');
  }
}

// ============================================================================
// SAMPLING FUNCTIONS
// ============================================================================

/**
 * Sample from the Laplace distribution Laplace(0, b), PDF (1/2b) exp(−|x|/b).
 * Uses Laplace(0, b) = b × (E₁ − E₂) for independent Exp(1) draws
 * E = −ln(1 − u); with u in [0, 1), 1 − u is in (0, 1] so the log stays finite.
 */
function sampleLaplace(scale: number, rng: RandomSource): number {
  const e1 = -Math.log1p(-rng());
  const e2 = -Math.log1p(-rng());
  return scale * (e1 - e2);
}

/**
 * Sample from a Gaussian (normal) distribution by the Box–Muller transform.
 * u₁ = 1 − u is in (0, 1], so ln(u₁) stays finite.
 */
function sampleGaussian(mean: number, stdDev: number, rng: RandomSource): number {
  const u1 = 1 - rng();
  const u2 = rng();

  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);

  return mean + stdDev * z;
}

/**
 * Standard normal CDF Φ(x) = erfc(−x/√2) / 2
 */
function normalCdf(x: number): number {
  return 0.5 * erfc(-x / Math.SQRT2);
}

/**
 * Complementary error function; fractional error below 1.2e-7 everywhere
 * (Chebyshev fit from Numerical Recipes, 2nd ed., §6.2)
 */
function erfc(x: number): number {
  const z = Math.abs(x);
  const t = 1 / (1 + 0.5 * z);
  const r =
    t *
    Math.exp(
      -z * z -
        1.26551223 +
        t *
          (1.00002368 +
            t *
              (0.37409196 +
                t *
                  (0.09678418 +
                    t *
                      (-0.18628806 +
                        t *
                          (0.27886807 +
                            t *
                              (-1.13520398 +
                                t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))),
    );
  return x >= 0 ? r : 2 - r;
}

/**
 * Demonstrate differential privacy
 */
export function demonstrateDifferentialPrivacy(): void {
  console.log('=== Differential Privacy Demo ===\n');

  // True database
  const salaries = [50000, 60000, 70000, 80000, 90000, 100000];
  const trueMean = salaries.reduce((s, v) => s + v, 0) / salaries.length;

  console.log(`True mean salary: $${trueMean.toFixed(2)}\n`);

  // Different privacy budgets
  const epsilons = [0.1, 1.0, 10.0];

  console.log('Privacy Budget (ε) | Noisy Mean | Error');
  console.log('-------------------|------------|-------');

  for (const eps of epsilons) {
    const noisyMean = privateMean(salaries, [0, 200000], eps);
    const error = Math.abs(noisyMean - trueMean);

    console.log(
      `${eps.toFixed(1).padStart(18)} | $${noisyMean.toFixed(2).padStart(9)} | $${error.toFixed(2)}`,
    );
  }

  console.log('\nNote: Smaller ε = more privacy but less accuracy');
}

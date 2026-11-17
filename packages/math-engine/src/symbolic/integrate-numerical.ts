/**
 * Advanced Numerical Integration Algorithms
 *
 * Provides production-ready numerical integration methods with adaptive error control:
 * - Adaptive Simpson's Rule (default, efficient for smooth functions)
 * - Gauss-Kronrod Quadrature (high accuracy, oscillatory functions)
 * - Romberg Integration (exponential convergence for smooth functions)
 * - Monte Carlo Integration (high-dimensional integrals)
 *
 * @module @nextcalc/math-engine/symbolic/integrate-numerical
 */

import type { ExpressionNode } from '../parser/ast';
import { evaluate } from '../parser/evaluator';
import { parse } from '../parser/parser';

/**
 * Integration method selection
 */
export type IntegrationMethod =
  | 'adaptive-simpson' // Adaptive Simpson's rule (default)
  | 'gauss-kronrod' // Gauss-Kronrod G7-K15 quadrature
  | 'romberg' // Romberg integration
  | 'monte-carlo'; // Monte Carlo sampling

/**
 * Configuration for numerical integration
 */
export interface NumericalIntegrationConfig {
  /** Integration method (default: 'adaptive-simpson') */
  method?: IntegrationMethod;

  /** Error tolerance (default: 1e-10) */
  tolerance?: number;

  /** Maximum iterations/subdivisions (default: 1000) */
  maxIterations?: number;

  /** Number of samples for Monte Carlo (default: 100000) */
  samples?: number;

  /** Initial subdivisions (default: 10) */
  subdivisions?: number;

  /** Detect and handle singularities (default: true) */
  detectSingularities?: boolean;

  /** Enable detailed error reporting (default: false) */
  verbose?: boolean;
}

/**
 * Integration result with diagnostics
 */
export interface IntegrationResult {
  /** Computed integral value */
  value: number;

  /** Estimated absolute error */
  error: number;

  /** Number of function evaluations */
  evaluations: number;

  /** Number of subdivisions/iterations */
  subdivisions: number;

  /** Whether convergence was achieved */
  converged: boolean;

  /** Warning messages if any */
  warnings: string[];
}

/**
 * Integration error types
 */
export class IntegrationError extends Error {
  override readonly name = 'IntegrationError';

  constructor(message: string, cause?: unknown) {
    super(message, { cause });
  }
}

/**
 * Function evaluator with error handling
 */
class FunctionEvaluator {
  private evalCount = 0;

  private readonly expr: ExpressionNode;
  private readonly variable: string;

  constructor(expr: ExpressionNode, variable: string) {
    this.expr = expr;
    this.variable = variable;
  }

  /**
   * Evaluate function at point x
   */
  evaluate(x: number): number {
    this.evalCount++;

    const result = evaluate(this.expr, { variables: { [this.variable]: x } });

    if (!result.success) {
      throw new IntegrationError(
        `Function evaluation failed at ${this.variable} = ${x}`,
        result.error,
      );
    }

    const value = Number(result.value);

    if (!Number.isFinite(value)) {
      throw new IntegrationError(`Non-finite value at ${this.variable} = ${x}: ${value}`);
    }

    return value;
  }

  /**
   * Get evaluation count
   */
  getEvaluationCount(): number {
    return this.evalCount;
  }

  /**
   * Reset evaluation counter
   */
  resetCounter(): void {
    this.evalCount = 0;
  }
}

// ============ Adaptive Simpson's Rule ============

/**
 * Diagnostics of an adaptive Simpson integration; one object may be shared by several
 * calls (the nested levels of an iterated integral).
 */
export interface QuadratureStats {
  /** Number of integrand evaluations */
  evaluations: number;
  /** Number of intervals split in two */
  subdivisions: number;
  /** False once some interval was accepted at `maxDepth` without meeting its tolerance */
  converged: boolean;
}

/** Value and error estimate of one adaptive Simpson integration. */
export interface Quadrature {
  value: number;
  /** Sum of the local error estimates of the accepted intervals */
  error: number;
}

/**
 * Adaptive Simpson's rule for a closure on [a, b] (b < a gives the negated integral).
 *
 * The interval is first cut into `panels` equal panels (the last one ends exactly at b),
 * each refined independently with a tolerance proportional to its width. On each interval
 * the two-halves Simpson value S2 is compared with the whole-interval value S1:
 * |S2 - S1| / 15 estimates the error of S2, and S2 + (S2 - S1) / 15 (the signed Richardson
 * correction, i.e. Boole's rule) is the accepted value. An interval accepted at `maxDepth`
 * without meeting its tolerance clears `stats.converged`. Errors thrown by `f` propagate.
 */
export function adaptiveSimpson(
  f: (x: number) => number,
  a: number,
  b: number,
  tolerance: number,
  panels: number,
  maxDepth: number,
  stats: QuadratureStats,
): Quadrature {
  if (a === b) return { value: 0, error: 0 };
  if (b < a) {
    const reversed = adaptiveSimpson(f, b, a, tolerance, panels, maxDepth, stats);
    return { value: -reversed.value, error: reversed.error };
  }

  const evalAt = (x: number): number => {
    stats.evaluations++;
    return f(x);
  };

  const quad = { value: 0, error: 0 };

  const refine = (
    lo: number,
    hi: number,
    tol: number,
    whole: number,
    flo: number,
    fmid: number,
    fhi: number,
    depth: number,
  ): number => {
    const mid = (lo + hi) / 2;
    const fd = evalAt((lo + mid) / 2);
    const fe = evalAt((mid + hi) / 2);
    const h = hi - lo;
    const left = (h / 12) * (flo + 4 * fd + fmid);
    const right = (h / 12) * (fmid + 4 * fe + fhi);
    const delta = left + right - whole;
    const localError = Math.abs(delta) / 15;

    if (localError <= tol || depth >= maxDepth) {
      if (localError > tol) stats.converged = false;
      quad.error += localError;
      return left + right + delta / 15;
    }

    stats.subdivisions++;
    return (
      refine(lo, mid, tol / 2, left, flo, fd, fmid, depth + 1) +
      refine(mid, hi, tol / 2, right, fmid, fe, fhi, depth + 1)
    );
  };

  const width = (b - a) / panels;
  let flo = evalAt(a);
  for (let p = 0; p < panels; p++) {
    const lo = a + p * width;
    const hi = p === panels - 1 ? b : a + (p + 1) * width;
    const fmid = evalAt((lo + hi) / 2);
    const fhi = evalAt(hi);
    const whole = ((hi - lo) / 6) * (flo + 4 * fmid + fhi);
    quad.value += refine(lo, hi, tolerance / panels, whole, flo, fmid, fhi, 0);
    flo = fhi;
  }

  return quad;
}

/**
 * Integrate using Adaptive Simpson's Rule
 */
export function integrateAdaptiveSimpson(
  expr: ExpressionNode,
  variable: string,
  a: number,
  b: number,
  config: NumericalIntegrationConfig = {},
): IntegrationResult {
  const tolerance = config.tolerance ?? 1e-10;
  const maxIterations = config.maxIterations ?? 1000;

  const f = new FunctionEvaluator(expr, variable);
  const warnings: string[] = [];

  try {
    const stats: QuadratureStats = { evaluations: 0, subdivisions: 0, converged: true };
    // A binary subdivision tree of depth floor(log2(maxIterations)) has at most maxIterations leaves
    const maxDepth = Math.floor(Math.log2(maxIterations));

    const { value, error } = adaptiveSimpson(
      (x) => f.evaluate(x),
      a,
      b,
      tolerance,
      1,
      maxDepth,
      stats,
    );

    if (!stats.converged) {
      warnings.push(
        `Maximum subdivision depth reached (maxIterations ${maxIterations}) before every interval met its tolerance; error estimate ${error.toExponential(2)}`,
      );
    }

    return {
      value,
      error,
      evaluations: f.getEvaluationCount(),
      subdivisions: stats.subdivisions,
      converged: stats.converged,
      warnings,
    };
  } catch (err) {
    throw new IntegrationError('Adaptive Simpson integration failed', err);
  }
}

// ============ Gauss-Kronrod Quadrature ============

/**
 * Gauss-Kronrod G7-K15 nodes and weights on [-1, 1] (non-negative half; the rule is symmetric).
 * The 7-point Gauss nodes are the Kronrod nodes at even indices 0, 2, 4, 6.
 */
const GK_NODES_15 = [
  0.0, 0.2077849550078985, 0.4058451513773972, 0.5860872354676911, 0.7415311855993943,
  0.8648644233597691, 0.9491079123427585, 0.9914553711208126,
] as const;

const GK_WEIGHTS_15 = [
  0.2094821410847278, 0.2044329400752989, 0.1903505780647854, 0.1690047266392679,
  0.1406532597155259, 0.1047900103222502, 0.0630920926299786, 0.0229353220105292,
] as const;

/** Gauss weights for the Kronrod nodes at indices 0, 2, 4, 6 */
const GAUSS_WEIGHTS_7 = [
  0.4179591836734694, 0.3818300505051189, 0.2797053914892767, 0.1294849661688697,
] as const;

/**
 * Gauss-Kronrod quadrature for interval [a, b]
 */
function gaussKronrod15(
  f: FunctionEvaluator,
  a: number,
  b: number,
): { gauss: number; kronrod: number } {
  const halfLength = (b - a) / 2;
  const center = (a + b) / 2;

  // Central point: a node of both rules, each with its own weight
  const fc = f.evaluate(center);
  let kronrodSum = GK_WEIGHTS_15[0] * fc;
  let gaussSum = GAUSS_WEIGHTS_7[0] * fc;

  // Symmetric pairs ±x
  for (let i = 1; i < GK_NODES_15.length; i++) {
    const x = halfLength * GK_NODES_15[i]!;
    const fSum = f.evaluate(center - x) + f.evaluate(center + x);

    kronrodSum += GK_WEIGHTS_15[i]! * fSum;

    if (i % 2 === 0) {
      gaussSum += GAUSS_WEIGHTS_7[i / 2]! * fSum;
    }
  }

  return {
    gauss: gaussSum * halfLength,
    kronrod: kronrodSum * halfLength,
  };
}

/**
 * Subinterval of an adaptive Gauss-Kronrod integration
 */
interface GKInterval {
  a: number;
  b: number;
  error: number;
  value: number;
}

/**
 * Binary max-heap of intervals keyed on their error estimate
 */
class IntervalMaxHeap {
  private readonly items: GKInterval[] = [];

  push(item: GKInterval): void {
    const items = this.items;
    items.push(item);
    let i = items.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (items[parent]!.error >= items[i]!.error) break;
      [items[parent], items[i]] = [items[i]!, items[parent]!];
      i = parent;
    }
  }

  pop(): GKInterval | undefined {
    const items = this.items;
    const top = items[0];
    const last = items.pop();
    if (top === undefined || last === undefined || items.length === 0) return top;

    items[0] = last;
    let i = 0;
    for (;;) {
      const left = 2 * i + 1;
      const right = left + 1;
      let largest = i;
      if (left < items.length && items[left]!.error > items[largest]!.error) largest = left;
      if (right < items.length && items[right]!.error > items[largest]!.error) largest = right;
      if (largest === i) break;
      [items[largest], items[i]] = [items[i]!, items[largest]!];
      i = largest;
    }
    return top;
  }
}

/**
 * Adaptive Gauss-Kronrod integration
 */
export function integrateGaussKronrod(
  expr: ExpressionNode,
  variable: string,
  a: number,
  b: number,
  config: NumericalIntegrationConfig = {},
): IntegrationResult {
  const tolerance = config.tolerance ?? 1e-10;
  const maxSubdivisions = config.maxIterations ?? 1000;

  const f = new FunctionEvaluator(expr, variable);
  const warnings: string[] = [];

  const intervals = new IntervalMaxHeap();
  let subdivisions = 0;

  // Initial interval
  const initial = gaussKronrod15(f, a, b);
  const initialError = Math.abs(initial.kronrod - initial.gauss);

  intervals.push({
    a,
    b,
    error: initialError,
    value: initial.kronrod,
  });

  let totalValue = initial.kronrod;
  let totalError = initialError;

  // Adaptive refinement: always split the interval with the largest error estimate
  while (totalError > tolerance && subdivisions < maxSubdivisions) {
    const interval = intervals.pop();
    if (!interval) break;

    // Subdivide interval
    const mid = (interval.a + interval.b) / 2;

    const left = gaussKronrod15(f, interval.a, mid);
    const right = gaussKronrod15(f, mid, interval.b);

    const leftError = Math.abs(left.kronrod - left.gauss);
    const rightError = Math.abs(right.kronrod - right.gauss);

    // Update total
    totalValue = totalValue - interval.value + left.kronrod + right.kronrod;
    totalError = totalError - interval.error + leftError + rightError;

    // Add new intervals
    intervals.push({ a: interval.a, b: mid, error: leftError, value: left.kronrod });
    intervals.push({ a: mid, b: interval.b, error: rightError, value: right.kronrod });

    subdivisions++;
  }

  const converged = totalError <= tolerance;

  if (!converged) {
    warnings.push(`Tolerance not achieved (error: ${totalError.toExponential(2)})`);
  }

  return {
    value: totalValue,
    error: totalError,
    evaluations: f.getEvaluationCount(),
    subdivisions,
    converged,
    warnings,
  };
}

// ============ Romberg Integration ============

/**
 * Refine a trapezoid estimate from 2^(level-1) to 2^level intervals.
 *
 * T(level) = T(level-1) / 2 + h * Σ f(new midpoints), with h = (b - a) / 2^level,
 * so each level evaluates only the 2^(level-1) points it adds.
 */
function refineTrapezoid(
  f: FunctionEvaluator,
  a: number,
  b: number,
  previous: number,
  level: number,
): number {
  const h = (b - a) / 2 ** level;
  const newPoints = 2 ** (level - 1);
  let midpointSum = 0;

  for (let k = 0; k < newPoints; k++) {
    midpointSum += f.evaluate(a + (2 * k + 1) * h);
  }

  return previous / 2 + h * midpointSum;
}

/**
 * Romberg integration with Richardson extrapolation
 *
 * The error figure is |R(i, i) - R(i-1, i-1)|, the difference between the two most
 * extrapolated values, whether or not it met the tolerance.
 */
export function integrateRomberg(
  expr: ExpressionNode,
  variable: string,
  a: number,
  b: number,
  config: NumericalIntegrationConfig = {},
): IntegrationResult {
  const tolerance = config.tolerance ?? 1e-10;
  const maxIterations = config.maxIterations ?? 20; // Romberg converges quickly

  const f = new FunctionEvaluator(expr, variable);
  const warnings: string[] = [];

  // Row 0: trapezoid rule with a single interval
  let previousRow: number[] = [((b - a) / 2) * (f.evaluate(a) + f.evaluate(b))];
  let error = Number.POSITIVE_INFINITY;
  let levels = 1;

  for (let i = 1; i < maxIterations; i++) {
    // First column: trapezoid rule with 2^i intervals
    const currentRow: number[] = [refineTrapezoid(f, a, b, previousRow[0]!, i)];

    // Richardson extrapolation
    for (let j = 1; j <= i; j++) {
      const power = 4 ** j;
      currentRow[j] = (power * currentRow[j - 1]! - previousRow[j - 1]!) / (power - 1);
    }

    error = Math.abs(currentRow[i]! - previousRow[i - 1]!);
    previousRow = currentRow;
    levels = i + 1;

    if (error < tolerance) {
      return {
        value: currentRow[i]!,
        error,
        evaluations: f.getEvaluationCount(),
        subdivisions: levels,
        converged: true,
        warnings,
      };
    }
  }

  warnings.push(`Maximum iterations (${maxIterations}) reached`);

  return {
    value: previousRow[levels - 1]!,
    error,
    evaluations: f.getEvaluationCount(),
    subdivisions: levels,
    converged: false,
    warnings,
  };
}

// ============ Monte Carlo Integration ============

/**
 * Simple pseudo-random number generator (for reproducibility)
 */
class PRNG {
  private seed: number;

  constructor(seed = 12345) {
    this.seed = seed;
  }

  next(): number {
    this.seed = (this.seed * 9301 + 49297) % 233280;
    return this.seed / 233280;
  }
}

/**
 * Monte Carlo integration with importance sampling
 */
export function integrateMonteCarlo(
  expr: ExpressionNode,
  variable: string,
  a: number,
  b: number,
  config: NumericalIntegrationConfig = {},
): IntegrationResult {
  const samples = config.samples ?? 100000;
  const tolerance = config.tolerance ?? 1e-3; // MC is less accurate by default

  const f = new FunctionEvaluator(expr, variable);
  const warnings: string[] = [];

  const rng = new PRNG();
  const range = b - a;

  let sum = 0;
  let sumSquared = 0;

  for (let i = 0; i < samples; i++) {
    const x = a + rng.next() * range;
    const fx = f.evaluate(x);

    sum += fx;
    sumSquared += fx * fx;
  }

  const mean = sum / samples;
  const variance = sumSquared / samples - mean * mean;
  const stdError = Math.sqrt(variance / samples);

  const value = mean * range;
  const error = stdError * range;

  const converged = error < tolerance;

  if (!converged) {
    warnings.push(
      `MC error ${error.toExponential(2)} exceeds tolerance ${tolerance.toExponential(2)}`,
    );
    warnings.push(`Consider increasing samples (current: ${samples})`);
  }

  return {
    value,
    error,
    evaluations: f.getEvaluationCount(),
    subdivisions: 1,
    converged,
    warnings,
  };
}

// ============ Main Integration Function ============

/**
 * Numerical integration with automatic method selection
 *
 * @param expression - Expression to integrate
 * @param variable - Variable of integration
 * @param a - Lower bound
 * @param b - Upper bound
 * @param config - Integration configuration
 * @returns Integration result with diagnostics
 *
 * @example
 * ```ts
 * const result = integrateNumerical(
 *   parse('sin(x)'),
 *   'x',
 *   0,
 *   Math.PI,
 *   { method: 'adaptive-simpson', tolerance: 1e-10 }
 * );
 *
 * console.log(`Value: ${result.value} ± ${result.error}`);
 * console.log(`Evaluations: ${result.evaluations}`);
 * ```
 */
export function integrateNumerical(
  expression: string | ExpressionNode,
  variable: string,
  a: number,
  b: number,
  config: NumericalIntegrationConfig = {},
): IntegrationResult {
  const expr = typeof expression === 'string' ? parse(expression) : expression;
  const method = config.method ?? 'adaptive-simpson';

  // Validate bounds
  if (!Number.isFinite(a) || !Number.isFinite(b)) {
    throw new IntegrationError(
      `Infinite bounds not supported in basic numerical integration. Use improper integral methods.`,
    );
  }

  if (a === b) {
    return {
      value: 0,
      error: 0,
      evaluations: 0,
      subdivisions: 0,
      converged: true,
      warnings: [],
    };
  }

  // Swap bounds if necessary
  if (a > b) {
    const result = integrateNumerical(expression, variable, b, a, config);
    return { ...result, value: -result.value };
  }

  // Dispatch to appropriate method
  switch (method) {
    case 'adaptive-simpson':
      return integrateAdaptiveSimpson(expr, variable, a, b, config);

    case 'gauss-kronrod':
      return integrateGaussKronrod(expr, variable, a, b, config);

    case 'romberg':
      return integrateRomberg(expr, variable, a, b, config);

    case 'monte-carlo':
      return integrateMonteCarlo(expr, variable, a, b, config);

    default:
      throw new IntegrationError(`Unknown integration method: ${method}`);
  }
}

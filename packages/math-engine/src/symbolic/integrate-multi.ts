/**
 * Multi-Dimensional Integration
 *
 * Provides numerical integration for:
 * - Double integrals over rectangular or variable-bound domains
 * - Triple integrals over box or variable-bound domains
 * - Change of variables (Jacobian transformation)
 * - Disk and ball domains in polar and spherical coordinates
 *
 * Iterated integrals nest one adaptive Simpson rule per dimension and split the
 * tolerance between the levels, so the reported `error` is the sum of the real local
 * error estimates and `converged` is false whenever some interval hit its refinement
 * cap. Monte Carlo integrals draw from a seeded mulberry32 stream (period 2^32).
 *
 * @module @nextcalc/math-engine/symbolic/integrate-multi
 */

import type { ExpressionNode } from '../parser/ast';
import { evaluate } from '../parser/evaluator';
import { parse } from '../parser/parser';
import { createSeededRandom } from '../problems/templates/seeded-rng';
import {
  IntegrationError,
  type IntegrationResult,
  integrateNumerical,
  type NumericalIntegrationConfig,
} from './integrate-numerical';

// Re-export integrateNumerical for single-variable adaptive integration
export { integrateNumerical };

/**
 * Bounds for integration (can be constant or function of other variables)
 */
export type Bounds = number | ((vars: Record<string, number>) => number);

/**
 * Multi-dimensional integration configuration
 *
 * Inherited fields as read here:
 * - `tolerance`: absolute error target for the whole integral (default 1e-8 for double,
 *   1e-6 for triple integrals); for Monte Carlo, the standard error below which
 *   `converged` is true (default 1e-3; 1e-2 for integrateOverSphere).
 * - `subdivisions`: equal panels per dimension before adaptive refinement (default 4).
 * - `maxIterations`: maximum adaptive intervals per dimension and per inner integral
 *   (default 1024 for double, 64 for triple integrals).
 * - `samples`: Monte Carlo sample count.
 */
export interface MultiDimensionalConfig extends NumericalIntegrationConfig {
  /** Strategy for multi-dimensional integration (default 'iterated') */
  strategy?: 'iterated' | 'monte-carlo';

  /** Seed string for the Monte Carlo random stream (default 'nextcalc-multi') */
  seed?: string;
}

const DEFAULT_SEED = 'nextcalc-multi';
const DEFAULT_PANELS = 4;

/**
 * Evaluate bound (constant or function)
 */
function evaluateBound(bound: Bounds, vars: Record<string, number>): number {
  if (typeof bound === 'number') {
    return bound;
  }

  return bound(vars);
}

/**
 * Evaluate an expression at a point and require a finite real number.
 */
function evaluatePoint(expr: ExpressionNode, vars: Record<string, number>): number {
  const result = evaluate(expr, { variables: vars });

  if (!result.success) {
    throw new IntegrationError(
      `Function evaluation failed at ${JSON.stringify(vars)}`,
      result.error,
    );
  }

  const value = Number(result.value);

  if (!Number.isFinite(value)) {
    throw new IntegrationError(
      `Integrand has no finite real value at ${JSON.stringify(vars)}: ${String(result.value)}`,
    );
  }

  return value;
}

// ============ Adaptive Simpson over closures ============

/**
 * Diagnostics shared by every adaptive rule of one multi-dimensional integration
 */
interface QuadratureStats {
  evaluations: number;
  subdivisions: number;
  converged: boolean;
}

interface Quadrature {
  value: number;
  /** Sum of the local error estimates of the accepted intervals */
  error: number;
}

/**
 * Adaptive Simpson's rule for a closure on [a, b].
 *
 * The interval is first cut into `panels` equal panels, each refined independently with
 * a tolerance proportional to its width. Each accepted interval contributes the signed
 * Richardson-corrected value S2 + (S2 - S1)/15 and the error estimate |S2 - S1|/15.
 * An interval accepted at `maxDepth` without meeting its tolerance clears
 * `stats.converged`.
 */
function adaptiveSimpson(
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

// ============ Iterated integration ============

interface Dimension {
  name: string;
  min: Bounds;
  max: Bounds;
}

/**
 * Iterated integral of `integrand` over nested dimensions (outermost first).
 *
 * The tolerance budget B of a level with m dimensions left is split as B/m for its own
 * rule and B(m-1)/m spread over its range for the inner integrals, so the error bound
 * of the whole integral is its own error plus range x (largest inner error).
 */
function integrateIterated(
  dimensions: readonly Dimension[],
  integrand: (vars: Record<string, number>) => number,
  config: MultiDimensionalConfig,
  defaults: { tolerance: number; maxIterations: number },
): IntegrationResult {
  const tolerance = config.tolerance ?? defaults.tolerance;
  const panels = Math.max(1, Math.trunc(config.subdivisions ?? DEFAULT_PANELS));
  const maxIterations = config.maxIterations ?? defaults.maxIterations;
  const maxDepth = Math.max(0, Math.floor(Math.log2(Math.max(1, maxIterations / panels))));
  const stats: QuadratureStats = { evaluations: 0, subdivisions: 0, converged: true };
  const vars: Record<string, number> = {};

  const level = (k: number, budget: number): Quadrature => {
    const dim = dimensions[k];
    if (dim === undefined) {
      throw new IntegrationError(`Missing integration dimension ${k}`);
    }
    const outer: Record<string, number> = {};
    for (const d of dimensions.slice(0, k)) {
      outer[d.name] = vars[d.name] ?? 0;
    }
    const lo = evaluateBound(dim.min, outer);
    const hi = evaluateBound(dim.max, outer);
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
      throw new IntegrationError(
        `Bounds of ${dim.name} must be finite, got [${lo}, ${hi}] at ${JSON.stringify(outer)}`,
      );
    }

    const remaining = dimensions.length - k;
    const ownTolerance = budget / remaining;

    if (remaining === 1) {
      return adaptiveSimpson(
        (t) => {
          vars[dim.name] = t;
          return integrand(vars);
        },
        lo,
        hi,
        ownTolerance,
        panels,
        maxDepth,
        stats,
      );
    }

    const range = Math.abs(hi - lo);
    const innerTolerance = range > 0 ? (budget - ownTolerance) / range : budget;
    let worstInnerError = 0;

    const own = adaptiveSimpson(
      (t) => {
        vars[dim.name] = t;
        const inner = level(k + 1, innerTolerance);
        worstInnerError = Math.max(worstInnerError, inner.error);
        return inner.value;
      },
      lo,
      hi,
      ownTolerance,
      panels,
      maxDepth,
      stats,
    );

    return { value: own.value, error: own.error + range * worstInnerError };
  };

  const result = level(0, tolerance);
  const warnings: string[] = [];
  if (!stats.converged) {
    warnings.push(
      `Refinement limit reached (maxIterations ${maxIterations} per dimension) before every interval met its tolerance; error estimate ${result.error.toExponential(2)}`,
    );
  }

  return {
    value: result.value,
    error: result.error,
    evaluations: stats.evaluations,
    subdivisions: stats.subdivisions,
    converged: stats.converged,
    warnings,
  };
}

// ============ Monte Carlo ============

/**
 * Plain Monte Carlo estimate over a box: volume x mean, with the standard error from
 * the unbiased sample variance.
 */
function monteCarloBox(
  ranges: readonly { name: string; min: Bounds; max: Bounds }[],
  integrand: (vars: Record<string, number>) => number,
  config: MultiDimensionalConfig,
  defaultSamples: number,
): IntegrationResult {
  const samples = Math.max(2, Math.trunc(config.samples ?? defaultSamples));
  const box = ranges.map(({ name, min, max }) => {
    if (typeof min !== 'number' || typeof max !== 'number') {
      throw new IntegrationError('Monte Carlo integration requires constant bounds');
    }
    return { name, min, width: max - min };
  });
  const volume = box.reduce((v, d) => v * d.width, 1);
  const random = createSeededRandom(config.seed ?? DEFAULT_SEED);
  const vars: Record<string, number> = {};

  let sum = 0;
  let sumSquared = 0;
  for (let i = 0; i < samples; i++) {
    for (const d of box) {
      vars[d.name] = d.min + random() * d.width;
    }
    const fx = integrand(vars);
    sum += fx;
    sumSquared += fx * fx;
  }

  const mean = sum / samples;
  const variance = Math.max(0, (sumSquared - samples * mean * mean) / (samples - 1));
  const stdError = Math.abs(volume) * Math.sqrt(variance / samples);

  return {
    value: mean * volume,
    error: stdError,
    evaluations: samples,
    subdivisions: 1,
    converged: stdError < (config.tolerance ?? 1e-3),
    warnings: ['Monte Carlo method used (stochastic error)'],
  };
}

// ============ Double Integrals ============

/**
 * Double integral using iterated integration
 *
 * ∫∫_R f(x,y) dA where x ∈ [x₁,x₂] and y ∈ [y₁(x),y₂(x)]
 *
 * Computed as: ∫_{x₁}^{x₂} (∫_{y₁(x)}^{y₂(x)} f(x,y) dy) dx
 */
export function integrateDouble(
  expression: string | ExpressionNode,
  xVar: string,
  xMin: Bounds,
  xMax: Bounds,
  yVar: string,
  yMin: Bounds,
  yMax: Bounds,
  config: MultiDimensionalConfig = {},
): IntegrationResult {
  const expr = typeof expression === 'string' ? parse(expression) : expression;
  const dimensions = [
    { name: xVar, min: xMin, max: xMax },
    { name: yVar, min: yMin, max: yMax },
  ];
  const integrand = (vars: Record<string, number>) => evaluatePoint(expr, vars);

  if (config.strategy === 'monte-carlo') {
    return monteCarloBox(dimensions, integrand, config, 100_000);
  }

  return integrateIterated(dimensions, integrand, config, {
    tolerance: 1e-8,
    maxIterations: 1024,
  });
}

// ============ Triple Integrals ============

/**
 * Triple integral using iterated integration
 *
 * ∫∫∫_B f(x,y,z) dV where x ∈ [x₁,x₂], y ∈ [y₁(x),y₂(x)], z ∈ [z₁(x,y),z₂(x,y)]
 *
 * Computed as: ∫_{x₁}^{x₂} ∫_{y₁}^{y₂} ∫_{z₁}^{z₂} f(x,y,z) dz dy dx
 */
export function integrateTriple(
  expression: string | ExpressionNode,
  xVar: string,
  xMin: Bounds,
  xMax: Bounds,
  yVar: string,
  yMin: Bounds,
  yMax: Bounds,
  zVar: string,
  zMin: Bounds,
  zMax: Bounds,
  config: MultiDimensionalConfig = {},
): IntegrationResult {
  const expr = typeof expression === 'string' ? parse(expression) : expression;
  const dimensions = [
    { name: xVar, min: xMin, max: xMax },
    { name: yVar, min: yMin, max: yMax },
    { name: zVar, min: zMin, max: zMax },
  ];
  const integrand = (vars: Record<string, number>) => evaluatePoint(expr, vars);

  if (config.strategy === 'monte-carlo') {
    return monteCarloBox(dimensions, integrand, config, 500_000);
  }

  return integrateIterated(dimensions, integrand, config, {
    tolerance: 1e-6,
    maxIterations: 64,
  });
}

// ============ Change of Variables ============

/**
 * Integrate with change of variables (Jacobian transformation)
 *
 * ∫∫_R f(x,y) dA = ∫∫_S f(u(s,t), v(s,t)) |J| ds dt
 *
 * where J is the Jacobian determinant: ∂(u,v)/∂(s,t)
 */
export interface Transformation {
  /** x = u(s,t), as an expression in the new variables or a closure */
  u: string | ((s: number, t: number) => number);
  /** y = v(s,t), as an expression in the new variables or a closure */
  v: string | ((s: number, t: number) => number);
  /** Jacobian determinant ∂(u,v)/∂(s,t); its absolute value is applied */
  jacobian: string | ((s: number, t: number) => number);
}

/**
 * Compile a transformation component into a closure of (s, t)
 */
function compileComponent(
  component: string | ((s: number, t: number) => number),
  newVars: { s: string; t: string },
): (s: number, t: number) => number {
  if (typeof component === 'function') {
    return component;
  }
  const ast = parse(component);
  return (s, t) => evaluatePoint(ast, { [newVars.s]: s, [newVars.t]: t });
}

/**
 * Double integral with change of variables
 *
 * Evaluates f at x = u(s,t), y = v(s,t) (bound to `originalVars.x` and
 * `originalVars.y`) and integrates f · |J(s,t)| over the (s,t) rectangle.
 */
export function integrateDoubleTransformed(
  expression: string | ExpressionNode,
  originalVars: { x: string; y: string },
  newVars: { s: string; t: string },
  sBounds: { min: number; max: number },
  tBounds: { min: number; max: number },
  transformation: Transformation,
  config: MultiDimensionalConfig = {},
): IntegrationResult {
  const expr = typeof expression === 'string' ? parse(expression) : expression;
  const u = compileComponent(transformation.u, newVars);
  const v = compileComponent(transformation.v, newVars);
  const jacobian = compileComponent(transformation.jacobian, newVars);

  const integrand = (vars: Record<string, number>): number => {
    const s = vars[newVars.s] ?? 0;
    const t = vars[newVars.t] ?? 0;
    const fx = evaluatePoint(expr, { [originalVars.x]: u(s, t), [originalVars.y]: v(s, t) });
    return fx * Math.abs(jacobian(s, t));
  };

  return integrateIterated(
    [
      { name: newVars.s, min: sBounds.min, max: sBounds.max },
      { name: newVars.t, min: tBounds.min, max: tBounds.max },
    ],
    integrand,
    config,
    { tolerance: 1e-8, maxIterations: 1024 },
  );
}

// ============ Convenience Functions ============

/**
 * Integrate over disk: x² + y² ≤ R²
 *
 * Uses polar coordinates: x = r cos(θ), y = r sin(θ)
 * Jacobian: r
 */
export function integrateOverDisk(
  expression: string | ExpressionNode,
  xVar: string,
  yVar: string,
  radius: number,
  config: MultiDimensionalConfig = {},
): IntegrationResult {
  const expr = typeof expression === 'string' ? parse(expression) : expression;

  const integrand = (vars: Record<string, number>): number => {
    const { r = 0, theta = 0 } = vars;
    const fx = evaluatePoint(expr, {
      [xVar]: r * Math.cos(theta),
      [yVar]: r * Math.sin(theta),
    });
    return fx * r;
  };

  return integrateIterated(
    [
      { name: 'r', min: 0, max: radius },
      { name: 'theta', min: 0, max: 2 * Math.PI },
    ],
    integrand,
    config,
    { tolerance: 1e-8, maxIterations: 1024 },
  );
}

/**
 * Integrate over ball: x² + y² + z² ≤ R²
 *
 * Uses spherical coordinates:
 * x = r sin(φ) cos(θ)
 * y = r sin(φ) sin(θ)
 * z = r cos(φ)
 * Jacobian: r² sin(φ)
 *
 * The Monte Carlo strategy samples the ball uniformly by rejection from its bounding
 * cube and throws if the integrand has no finite real value at a sample.
 */
export function integrateOverSphere(
  expression: string | ExpressionNode,
  xVar: string,
  yVar: string,
  zVar: string,
  radius: number,
  config: MultiDimensionalConfig = {},
): IntegrationResult {
  const expr = typeof expression === 'string' ? parse(expression) : expression;

  if (config.strategy === 'monte-carlo') {
    const samples = Math.max(2, Math.trunc(config.samples ?? 500_000));
    const volume = (4 / 3) * Math.PI * radius ** 3;
    const random = createSeededRandom(config.seed ?? DEFAULT_SEED);

    let sum = 0;
    let sumSquared = 0;

    for (let i = 0; i < samples; i++) {
      let x: number, y: number, z: number;
      do {
        x = (random() * 2 - 1) * radius;
        y = (random() * 2 - 1) * radius;
        z = (random() * 2 - 1) * radius;
      } while (x * x + y * y + z * z > radius * radius);

      const fval = evaluatePoint(expr, { [xVar]: x, [yVar]: y, [zVar]: z });
      sum += fval;
      sumSquared += fval * fval;
    }

    const mean = sum / samples;
    const variance = Math.max(0, (sumSquared - samples * mean * mean) / (samples - 1));
    const stdError = volume * Math.sqrt(variance / samples);

    return {
      value: mean * volume,
      error: stdError,
      evaluations: samples,
      subdivisions: 1,
      converged: stdError < (config.tolerance ?? 1e-2),
      warnings: ['Monte Carlo method used for sphere integration'],
    };
  }

  const integrand = (vars: Record<string, number>): number => {
    const { r = 0, theta = 0, phi = 0 } = vars;
    const sinPhi = Math.sin(phi);
    const fx = evaluatePoint(expr, {
      [xVar]: r * sinPhi * Math.cos(theta),
      [yVar]: r * sinPhi * Math.sin(theta),
      [zVar]: r * Math.cos(phi),
    });
    return fx * r * r * sinPhi;
  };

  return integrateIterated(
    [
      { name: 'r', min: 0, max: radius },
      { name: 'theta', min: 0, max: 2 * Math.PI },
      { name: 'phi', min: 0, max: Math.PI },
    ],
    integrand,
    config,
    { tolerance: 1e-6, maxIterations: 64 },
  );
}

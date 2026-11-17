/**
 * Vector Calculus Operations
 *
 * Numerical vector calculus on parsed expressions:
 * - Gradient (∇f)
 * - Divergence (∇·F)
 * - Curl (∇×F)
 * - Laplacian (∇²f)
 * - Directional derivatives
 * - Line integrals
 * - Curl-free (conservative) field test
 *
 * @module @nextcalc/math-engine/calculus/vector-calculus
 */

import type { ExpressionNode } from '../parser/ast';
import { evaluate } from '../parser/evaluator';

/**
 * 3D Vector representation
 */
export interface Vector3D {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/**
 * Vector field function type (takes position, returns vector)
 */
export type VectorField = (point: Vector3D) => Vector3D;

/**
 * Scalar field function type (takes position, returns scalar)
 */
export type ScalarField = (point: Vector3D) => number;

/**
 * Gradient configuration
 */
export interface GradientConfig {
  /**
   * Absolute step size for the central differences. By default the step scales
   * with the coordinate: cbrt(ε)·max(1, |x|) ≈ 6e-6·max(1, |x|) for first
   * derivatives and ε^(1/4)·max(1, |x|) ≈ 1.2e-4·max(1, |x|) for second
   * derivatives, which balances truncation against round-off error.
   */
  readonly h?: number;
  /**
   * Exactly three variable names, bound in order to point.x, point.y and
   * point.z (default: ['x', 'y', 'z'])
   */
  readonly variables?: readonly string[];
}

/**
 * Line integral configuration
 */
export interface LineIntegralConfig {
  /** Number of segments for numerical integration */
  readonly segments?: number;
  /** Parameter range [a, b] */
  readonly tRange?: readonly [number, number];
}

/** Coordinate axes in the order the variables bind to them */
type Axis = 0 | 1 | 2;

/**
 * Computes the gradient of a scalar field ∇f
 *
 * For f(x,y,z), gradient is: (∂f/∂x, ∂f/∂y, ∂f/∂z)
 *
 * @param expr - Scalar expression
 * @param point - Point at which to evaluate gradient
 * @param config - Configuration options
 * @returns Gradient vector
 *
 * @example
 * const expr = parse('x^2 + y^2 + z^2'); // f = x² + y² + z²
 * const grad = gradient(expr, { x: 1, y: 2, z: 3 });
 * // Returns { x: 2, y: 4, z: 6 } (gradient points away from origin)
 */
export function gradient(
  expr: ExpressionNode,
  point: Vector3D,
  config: GradientConfig = {},
): Vector3D {
  const variables = resolveVariables('gradient', config);

  return {
    x: numericalDerivative(expr, variables, 0, point, config.h),
    y: numericalDerivative(expr, variables, 1, point, config.h),
    z: numericalDerivative(expr, variables, 2, point, config.h),
  };
}

/**
 * Computes the divergence of a vector field ∇·F
 *
 * For F = (P, Q, R), divergence is: ∂P/∂x + ∂Q/∂y + ∂R/∂z
 *
 * Physical interpretation: Measures the "outflow" of a vector field
 *
 * @param field - Vector field expressions [P, Q, R]
 * @param point - Point at which to evaluate
 * @param config - Configuration options
 * @returns Divergence (scalar value)
 *
 * @example
 * // Divergence of F = (x, y, z) is 3 everywhere
 * const field = [parse('x'), parse('y'), parse('z')];
 * const div = divergence(field, { x: 1, y: 2, z: 3 });
 * // Returns 3
 */
export function divergence(
  field: readonly [ExpressionNode, ExpressionNode, ExpressionNode],
  point: Vector3D,
  config: GradientConfig = {},
): number {
  const variables = resolveVariables('divergence', config);
  const [P, Q, R] = field;

  return (
    numericalDerivative(P, variables, 0, point, config.h) +
    numericalDerivative(Q, variables, 1, point, config.h) +
    numericalDerivative(R, variables, 2, point, config.h)
  );
}

/**
 * Computes the curl of a vector field ∇×F
 *
 * For F = (P, Q, R), curl is:
 * (∂R/∂y - ∂Q/∂z, ∂P/∂z - ∂R/∂x, ∂Q/∂x - ∂P/∂y)
 *
 * Physical interpretation: Measures the "rotation" of a vector field
 *
 * @param field - Vector field expressions [P, Q, R]
 * @param point - Point at which to evaluate
 * @param config - Configuration options
 * @returns Curl vector
 *
 * @example
 * // Curl of F = (-y, x, 0) is (0, 0, 2) - rotation about z-axis
 * const field = [parse('-y'), parse('x'), parse('0')];
 * const curlF = curl(field, { x: 1, y: 1, z: 0 });
 * // Returns { x: 0, y: 0, z: 2 }
 */
export function curl(
  field: readonly [ExpressionNode, ExpressionNode, ExpressionNode],
  point: Vector3D,
  config: GradientConfig = {},
): Vector3D {
  const variables = resolveVariables('curl', config);
  return curlPartials(field, variables, point, config.h).curl;
}

/**
 * Computes the Laplacian of a scalar field ∇²f = ∇·(∇f)
 *
 * For f(x,y,z), Laplacian is: ∂²f/∂x² + ∂²f/∂y² + ∂²f/∂z²
 *
 * @param expr - Scalar expression
 * @param point - Point at which to evaluate
 * @param config - Configuration options
 * @returns Laplacian (scalar value)
 *
 * @example
 * const expr = parse('x^2 + y^2 + z^2');
 * const lap = laplacian(expr, { x: 1, y: 2, z: 3 });
 * // Returns 6 (sum of second derivatives)
 */
export function laplacian(
  expr: ExpressionNode,
  point: Vector3D,
  config: GradientConfig = {},
): number {
  const variables = resolveVariables('laplacian', config);

  return (
    secondDerivative(expr, variables, 0, point, config.h) +
    secondDerivative(expr, variables, 1, point, config.h) +
    secondDerivative(expr, variables, 2, point, config.h)
  );
}

/**
 * Computes directional derivative of f in direction of vector u
 *
 * D_u f = ∇f · û (where û is unit vector)
 *
 * @param expr - Scalar expression
 * @param point - Point at which to evaluate
 * @param direction - Direction vector (will be normalized)
 * @param config - Configuration options
 * @returns Directional derivative
 *
 * @example
 * const expr = parse('x^2 + y^2');
 * const dir = { x: 1, y: 1, z: 0 }; // Northeast direction
 * const Duf = directionalDerivative(expr, { x: 1, y: 1, z: 0 }, dir);
 */
export function directionalDerivative(
  expr: ExpressionNode,
  point: Vector3D,
  direction: Vector3D,
  config: GradientConfig = {},
): number {
  // Normalize direction vector
  const magnitude = Math.sqrt(
    direction.x * direction.x + direction.y * direction.y + direction.z * direction.z,
  );

  if (magnitude === 0) {
    throw new Error('Vector calculus: direction vector cannot be zero');
  }

  const unitDir: Vector3D = {
    x: direction.x / magnitude,
    y: direction.y / magnitude,
    z: direction.z / magnitude,
  };

  // Compute gradient
  const grad = gradient(expr, point, config);

  // Dot product: ∇f · û
  return grad.x * unitDir.x + grad.y * unitDir.y + grad.z * unitDir.z;
}

/**
 * Computes line integral of vector field along a curve
 *
 * ∫_C F · dr = ∫_a^b F(r(t)) · r'(t) dt
 *
 * Midpoint rule on each segment: F(r(t + dt/2)) · (r(t + dt) - r(t)). The chord
 * equals r'(t + dt/2) dt + O(dt³), so the rule is second order in dt.
 *
 * @param field - Vector field [P, Q, R] in the variables x, y, z
 * @param curve - Parametric curve r(t) = (x(t), y(t), z(t))
 * @param config - Configuration options
 * @returns Line integral value
 *
 * @example
 * // Integrate F = (y, -x, 0) along circle x = cos(t), y = sin(t)
 * const field = [parse('y'), parse('-x'), parse('0')];
 * const curve = [parse('cos(t)'), parse('sin(t)'), parse('0')];
 * const result = lineIntegral(field, curve, { tRange: [0, 2 * Math.PI] });
 * // Returns -2π (circulation around unit circle)
 */
export function lineIntegral(
  field: readonly [ExpressionNode, ExpressionNode, ExpressionNode],
  curve: readonly [ExpressionNode, ExpressionNode, ExpressionNode],
  config: LineIntegralConfig = {},
): number {
  const segments = config.segments ?? 1000;
  const [a, b] = config.tRange ?? [0, 1];

  const dt = (b - a) / segments;
  let integral = 0;
  let r = evaluateParametricCurve(curve, a);

  for (let i = 0; i < segments; i++) {
    const t = a + i * dt;
    const rNext = evaluateParametricCurve(curve, a + (i + 1) * dt);
    const F = evaluateVectorField(field, evaluateParametricCurve(curve, t + dt / 2));

    integral += F.x * (rNext.x - r.x) + F.y * (rNext.y - r.y) + F.z * (rNext.z - r.z);
    r = rNext;
  }

  return integral;
}

/**
 * Checks whether a vector field is curl-free at sample points
 *
 * A field with ∇×F = 0 is conservative on a simply connected domain. On a domain
 * with holes a curl-free field need not be conservative: the vortex
 * (-y/(x²+y²), x/(x²+y²), 0) is curl-free off the z-axis yet circulates 2π around
 * it, and this test reports it as conservative.
 *
 * Points where the field or a nearby difference point cannot be evaluated, or
 * evaluates to a non-finite value, are skipped. The curl magnitude at each point is
 * compared against `tolerance` times max(1, largest |∂F_i/∂x_j|) plus a round-off
 * allowance of 64·ε^(2/3)·|F|, so the verdict does not depend on the field's scale
 * and a constant offset in F neither hides nor fakes curl.
 *
 * @param field - Vector field [P, Q, R] in the variables x, y, z
 * @param testPoints - Points to test (default: the grid {-2, -1, 0, 1, 2}³)
 * @param tolerance - Maximum curl magnitude relative to the field's scale
 * @returns True if the curl vanishes at every evaluable test point
 * @throws When no test point can be evaluated
 *
 * @example
 * // F = (y, x, 0) has curl (0, 0, 0), so it's conservative
 * const field = [parse('y'), parse('x'), parse('0')];
 * const isConservative = isConservativeField(field);
 * // Returns true
 */
export function isConservativeField(
  field: readonly [ExpressionNode, ExpressionNode, ExpressionNode],
  testPoints?: readonly Vector3D[],
  tolerance = 1e-6,
): boolean {
  const points = testPoints ?? generateTestGrid();
  const variables = DEFAULT_VARIABLES;
  let evaluated = 0;

  for (const point of points) {
    let sample: ReturnType<typeof curlPartials>;
    let F: Vector3D;
    try {
      sample = curlPartials(field, variables, point);
      F = evaluateVectorField(field, point);
    } catch {
      continue;
    }
    const values = [...sample.partials, F.x, F.y, F.z];
    if (!values.every(Number.isFinite)) continue;
    evaluated++;

    const scale = Math.max(1, ...sample.partials.map(Math.abs));
    // central-difference round-off is about eps*|F|/h with h >= cbrt(eps)
    const roundOff = 64 * Number.EPSILON ** (2 / 3) * magnitude(F);
    if (magnitude(sample.curl) > tolerance * scale + roundOff) {
      return false;
    }
  }

  if (evaluated === 0) {
    throw new Error(
      'Vector calculus: isConservativeField found no test point where the field can be evaluated',
    );
  }
  return true;
}

// ============================================================================
// Helper Functions
// ============================================================================

const DEFAULT_VARIABLES: readonly [string, string, string] = ['x', 'y', 'z'];

/**
 * Returns the three variable names bound to point.x, point.y and point.z
 */
function resolveVariables(
  operation: string,
  config: GradientConfig,
): readonly [string, string, string] {
  const variables = config.variables ?? DEFAULT_VARIABLES;
  if (variables.length !== 3) {
    throw new Error(`Vector calculus: ${operation} requires exactly 3 variables`);
  }
  return [variables[0]!, variables[1]!, variables[2]!];
}

/**
 * Coordinate of `point` along `axis`
 */
function coordinate(point: Vector3D, axis: Axis): number {
  return axis === 0 ? point.x : axis === 1 ? point.y : point.z;
}

/**
 * Evaluates `expr` with the variables bound to `point`, the coordinate on `axis`
 * replaced by `value`
 */
function evaluateShifted(
  expr: ExpressionNode,
  variables: readonly [string, string, string],
  point: Vector3D,
  axis: Axis,
  value: number,
): number {
  const bindings: Record<string, number> = {
    [variables[0]]: point.x,
    [variables[1]]: point.y,
    [variables[2]]: point.z,
  };
  bindings[variables[axis]] = value;

  const result = evaluate(expr, { variables: bindings });
  if (!result.success) {
    throw new Error('Vector calculus: failed to evaluate expression');
  }
  return Number(result.value);
}

/**
 * First partial derivative along `axis` by central difference. The default step
 * is cbrt(ε)·max(1, |x|); dividing by the representable distance (x+h) - (x-h)
 * removes the error of rounding x ± h.
 */
function numericalDerivative(
  expr: ExpressionNode,
  variables: readonly [string, string, string],
  axis: Axis,
  point: Vector3D,
  h?: number,
): number {
  const base = coordinate(point, axis);
  const step = h ?? Math.cbrt(Number.EPSILON) * Math.max(1, Math.abs(base));
  const xPlus = base + step;
  const xMinus = base - step;

  const fPlus = evaluateShifted(expr, variables, point, axis, xPlus);
  const fMinus = evaluateShifted(expr, variables, point, axis, xMinus);
  return (fPlus - fMinus) / (xPlus - xMinus);
}

/**
 * Second partial derivative along `axis` by the three-point stencil with
 * default step ε^(1/4)·max(1, |x|), using the representable offsets on each side
 */
function secondDerivative(
  expr: ExpressionNode,
  variables: readonly [string, string, string],
  axis: Axis,
  point: Vector3D,
  h?: number,
): number {
  const base = coordinate(point, axis);
  const step = h ?? Number.EPSILON ** 0.25 * Math.max(1, Math.abs(base));
  const xPlus = base + step;
  const xMinus = base - step;
  const hPlus = xPlus - base;
  const hMinus = base - xMinus;

  const f0 = evaluateShifted(expr, variables, point, axis, base);
  const fPlus = evaluateShifted(expr, variables, point, axis, xPlus);
  const fMinus = evaluateShifted(expr, variables, point, axis, xMinus);

  // Non-uniform three-point formula; equals (f+ - 2f0 + f-) / h² when hPlus = hMinus
  return (
    (2 * (fPlus * hMinus + fMinus * hPlus - f0 * (hPlus + hMinus))) /
    (hPlus * hMinus * (hPlus + hMinus))
  );
}

/**
 * The six off-diagonal partials of F = (P, Q, R) and the curl built from them
 */
function curlPartials(
  field: readonly [ExpressionNode, ExpressionNode, ExpressionNode],
  variables: readonly [string, string, string],
  point: Vector3D,
  h?: number,
): { readonly curl: Vector3D; readonly partials: readonly number[] } {
  const [P, Q, R] = field;
  const dRdy = numericalDerivative(R, variables, 1, point, h);
  const dQdz = numericalDerivative(Q, variables, 2, point, h);
  const dPdz = numericalDerivative(P, variables, 2, point, h);
  const dRdx = numericalDerivative(R, variables, 0, point, h);
  const dQdx = numericalDerivative(Q, variables, 0, point, h);
  const dPdy = numericalDerivative(P, variables, 1, point, h);

  return {
    curl: { x: dRdy - dQdz, y: dPdz - dRdx, z: dQdx - dPdy },
    partials: [dRdy, dQdz, dPdz, dRdx, dQdx, dPdy],
  };
}

/**
 * Evaluate parametric curve at parameter t
 */
function evaluateParametricCurve(
  curve: readonly [ExpressionNode, ExpressionNode, ExpressionNode],
  t: number,
): Vector3D {
  const [xExpr, yExpr, zExpr] = curve;

  const xResult = evaluate(xExpr, { variables: { t } });
  const yResult = evaluate(yExpr, { variables: { t } });
  const zResult = evaluate(zExpr, { variables: { t } });

  if (!xResult.success || !yResult.success || !zResult.success) {
    throw new Error('Vector calculus: failed to evaluate parametric curve');
  }

  return {
    x: Number(xResult.value),
    y: Number(yResult.value),
    z: Number(zResult.value),
  };
}

/**
 * Evaluate vector field at a point
 */
function evaluateVectorField(
  field: readonly [ExpressionNode, ExpressionNode, ExpressionNode],
  point: Vector3D,
): Vector3D {
  const [PExpr, QExpr, RExpr] = field;

  const vars = { x: point.x, y: point.y, z: point.z };

  const PResult = evaluate(PExpr, { variables: vars });
  const QResult = evaluate(QExpr, { variables: vars });
  const RResult = evaluate(RExpr, { variables: vars });

  if (!PResult.success || !QResult.success || !RResult.success) {
    throw new Error('Vector calculus: failed to evaluate vector field');
  }

  return {
    x: Number(PResult.value),
    y: Number(QResult.value),
    z: Number(RResult.value),
  };
}

/**
 * Generate a grid of test points
 */
function generateTestGrid(): Vector3D[] {
  const points: Vector3D[] = [];
  const range = [-2, -1, 0, 1, 2];

  for (const x of range) {
    for (const y of range) {
      for (const z of range) {
        points.push({ x, y, z });
      }
    }
  }

  return points;
}

/**
 * Utility: Dot product of two vectors
 */
export function dotProduct(a: Vector3D, b: Vector3D): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

/**
 * Utility: Cross product of two vectors
 */
export function crossProduct(a: Vector3D, b: Vector3D): Vector3D {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

/**
 * Utility: Vector magnitude
 */
export function magnitude(v: Vector3D): number {
  return Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
}

/**
 * Utility: Normalize vector to unit length
 */
export function normalize(v: Vector3D): Vector3D {
  const mag = magnitude(v);
  if (mag === 0) {
    throw new Error('Cannot normalize zero vector');
  }
  return {
    x: v.x / mag,
    y: v.y / mag,
    z: v.z / mag,
  };
}

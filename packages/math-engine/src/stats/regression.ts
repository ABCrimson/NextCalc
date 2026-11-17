/**
 * Regression Analysis Module
 *
 * Implements various regression models for fitting curves to data.
 * All regression functions return coefficients and R² (coefficient of determination).
 *
 * @module stats/regression
 */

import { mean } from './descriptive';

/**
 * Validates that x and y arrays are compatible for regression
 */
function validateRegressionData(x: number[], y: number[], functionName: string): void {
  if (!Array.isArray(x) || !Array.isArray(y)) {
    throw new Error(`${functionName}: x and y must be arrays`);
  }

  if (x.length === 0 || y.length === 0) {
    throw new Error(`${functionName}: Data arrays must be non-empty`);
  }

  if (x.length !== y.length) {
    throw new Error(`${functionName}: x and y arrays must have the same length`);
  }

  if (x.some((val) => !Number.isFinite(val)) || y.some((val) => !Number.isFinite(val))) {
    throw new Error(`${functionName}: Data arrays contain invalid values (NaN or Infinity)`);
  }

  if (x.length < 2) {
    throw new Error(`${functionName}: At least 2 data points are required`);
  }
}

/**
 * Calculates R² (coefficient of determination) for a regression model.
 *
 * R² measures the proportion of variance in the dependent variable
 * that is predictable from the independent variable(s).
 * Values range from 0 (no fit) to 1 (perfect fit).
 *
 * @param yActual - Actual y values
 * @param yPredicted - Predicted y values
 * @returns R² value
 */
function calculateR2(yActual: number[], yPredicted: number[]): number {
  const yMean = mean(yActual);

  // Total sum of squares (TSS)
  let tss = 0;
  for (const y of yActual) {
    tss += (y - yMean) ** 2;
  }

  // Residual sum of squares (RSS)
  let rss = 0;
  for (let i = 0; i < yActual.length; i++) {
    const actual = yActual[i];
    const predicted = yPredicted[i];
    if (actual === undefined || predicted === undefined) continue;
    rss += (actual - predicted) ** 2;
  }

  // R² = 1 - (RSS / TSS)
  return tss === 0 ? 0 : 1 - rss / tss;
}

/**
 * Result of linear regression analysis
 */
export interface LinearRegressionResult {
  /** Discriminant for {@link RegressionResult} */
  readonly kind: 'linear';
  /** Slope of the line (m in y = mx + b) */
  slope: number;
  /** Y-intercept (b in y = mx + b) */
  intercept: number;
  /** Coefficient of determination (0 to 1) */
  r2: number;
}

/**
 * Performs simple linear regression (least squares fit).
 *
 * Fits the model: y = slope * x + intercept
 * Uses the least squares method to minimize residual sum of squares.
 *
 * @param x - Independent variable values
 * @param y - Dependent variable values
 * @returns Linear regression coefficients and R²
 * @throws {Error} If data is invalid or insufficient
 *
 * @example
 * linearRegression([1, 2, 3, 4, 5], [2, 4, 5, 4, 5])
 * // { kind: 'linear', slope: 0.6, intercept: 2.2, r2: 0.47 }
 */
export function linearRegression(x: number[], y: number[]): LinearRegressionResult {
  validateRegressionData(x, y, 'linearRegression');

  const n = x.length;
  const xMean = mean(x);
  const yMean = mean(y);

  // Calculate slope using the least squares formula
  let numerator = 0;
  let denominator = 0;

  for (let i = 0; i < n; i++) {
    const xVal = x[i];
    const yVal = y[i];
    if (xVal === undefined || yVal === undefined) continue;
    const xDiff = xVal - xMean;
    const yDiff = yVal - yMean;
    numerator += xDiff * yDiff;
    denominator += xDiff * xDiff;
  }

  // Sxx is compared with the rounding noise of the centred x values, not with
  // an absolute constant, so the test does not depend on the scale of x.
  const maxAbsX = x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  if (denominator <= n * (4 * Number.EPSILON * maxAbsX) ** 2) {
    throw new Error('linearRegression: All x values are identical (vertical line)');
  }

  const slope = numerator / denominator;
  const intercept = yMean - slope * xMean;

  // Calculate R²
  const yPredicted = x.map((xi) => slope * xi + intercept);
  const r2 = calculateR2(y, yPredicted);

  return { kind: 'linear', slope, intercept, r2 };
}

/**
 * Result of polynomial regression analysis
 */
export interface PolynomialRegressionResult {
  /** Discriminant for {@link RegressionResult} */
  readonly kind: 'polynomial';
  /** Polynomial coefficients [a0, a1, a2, ...] where y = a0 + a1*x + a2*x² + ... */
  coefficients: number[];
  /** Coefficient of determination (0 to 1) */
  r2: number;
  /**
   * Estimated condition number of the least-squares problem in the centred,
   * scaled variable t = (x - mean(x)) / max|x - mean(x)| (ratio of the largest
   * to the smallest diagonal entry of R in its QR factorisation). Values near
   * 1 mean a well-posed fit; above about 1e8 the coefficients lose more than
   * half of their significant digits.
   */
  conditionNumber: number;
}

/**
 * Solves the least-squares problem min ‖A·b − y‖₂ by Householder QR.
 *
 * `A` holds n rows of length m (n ≥ m) and is overwritten with R; `y` is
 * overwritten with Qᵀy.
 *
 * @returns The solution b and the diagonal of R
 */
function householderLeastSquares(
  A: Float64Array[],
  y: Float64Array,
  m: number,
): { solution: Float64Array; rDiagonal: Float64Array } {
  const n = A.length;
  const rDiagonal = new Float64Array(m);
  const v = new Float64Array(n);

  for (let k = 0; k < m; k++) {
    let normSq = 0;
    for (let i = k; i < n; i++) normSq += A[i]![k]! ** 2;
    const norm = Math.sqrt(normSq);
    if (norm === 0) continue;

    // Reflect column k onto -sign(A[k][k]) * norm * e_k (avoids cancellation)
    const alpha = A[k]![k]! > 0 ? -norm : norm;
    for (let i = k; i < n; i++) v[i] = A[i]![k]!;
    v[k] = v[k]! - alpha;
    let vNormSq = 0;
    for (let i = k; i < n; i++) vNormSq += v[i]! ** 2;

    for (let j = k; j < m; j++) {
      let dot = 0;
      for (let i = k; i < n; i++) dot += v[i]! * A[i]![j]!;
      const factor = (2 * dot) / vNormSq;
      for (let i = k; i < n; i++) A[i]![j] = A[i]![j]! - factor * v[i]!;
    }
    let dotY = 0;
    for (let i = k; i < n; i++) dotY += v[i]! * y[i]!;
    const factorY = (2 * dotY) / vNormSq;
    for (let i = k; i < n; i++) y[i] = y[i]! - factorY * v[i]!;

    rDiagonal[k] = alpha;
  }

  // Back substitution R·b = (Qᵀy)[0..m)
  const solution = new Float64Array(m);
  for (let k = m - 1; k >= 0; k--) {
    let acc = y[k]!;
    for (let j = k + 1; j < m; j++) acc -= A[k]![j]! * solution[j]!;
    solution[k] = acc / rDiagonal[k]!;
  }
  return { solution, rDiagonal };
}

/**
 * Performs polynomial regression using least squares.
 *
 * Fits a polynomial of specified degree: y = a0 + a1*x + a2*x² + ... + an*x^n
 *
 * The fit is computed in the centred, scaled variable
 * t = (x - mean(x)) / max|x - mean(x)| ∈ [-1, 1] by Householder QR on the
 * Vandermonde matrix of t (never the normal equations, which square its
 * condition number), and the coefficients are then expanded exactly back to
 * powers of x. Offset data such as calendar years therefore fits as well as
 * data near 0. `conditionNumber` reports how well-posed the scaled problem is.
 *
 * @param x - Independent variable values
 * @param y - Dependent variable values
 * @param degree - Degree of polynomial (must be >= 1 and < data length)
 * @returns Polynomial coefficients (lowest to highest degree) and R²
 * @throws {Error} If data is invalid or degree is inappropriate
 *
 * @example
 * polynomialRegression([1, 2, 3, 4, 5], [1, 4, 9, 16, 25], 2)
 * // Fits y = x², returns coefficients [0, 0, 1] and high R²
 */
export function polynomialRegression(
  x: number[],
  y: number[],
  degree: number,
): PolynomialRegressionResult {
  validateRegressionData(x, y, 'polynomialRegression');

  if (!Number.isInteger(degree) || degree < 1) {
    throw new Error('polynomialRegression: Degree must be a positive integer');
  }

  if (degree >= x.length) {
    throw new Error('polynomialRegression: Degree must be less than number of data points');
  }

  const n = x.length;
  const cols = degree + 1;
  const singular = 'polynomialRegression: Matrix is singular or nearly singular';

  const center = mean(x);
  const scale = x.reduce((m, v) => Math.max(m, Math.abs(v - center)), 0);
  if (scale === 0) {
    throw new Error(singular);
  }
  const t = x.map((v) => (v - center) / scale);

  // Vandermonde matrix of t: V[i][j] = t[i]^j
  const V: Float64Array[] = t.map((ti) => {
    const row = new Float64Array(cols);
    row[0] = 1;
    for (let j = 1; j < cols; j++) row[j] = row[j - 1]! * ti;
    return row;
  });

  const { solution: tCoefficients, rDiagonal } = householderLeastSquares(
    V,
    Float64Array.from(y),
    cols,
  );

  // Numerical rank test on the diagonal of R
  let maxR = 0;
  let minR = Number.POSITIVE_INFINITY;
  for (const r of rDiagonal) {
    maxR = Math.max(maxR, Math.abs(r));
    minR = Math.min(minR, Math.abs(r));
  }
  const conditionNumber = maxR / minR;
  if (!(conditionNumber * Math.max(n, cols) * Number.EPSILON < 1)) {
    throw new Error(singular);
  }

  // Expand p(t) = Σ b_k t^k with t = (x - center) / scale into powers of x by
  // Horner's scheme on polynomials: q ← q · (x - center) / scale + b_k.
  let coefficients: number[] = [tCoefficients[degree]!];
  for (let k = degree - 1; k >= 0; k--) {
    const next = new Array<number>(coefficients.length + 1).fill(0);
    for (let j = 0; j < coefficients.length; j++) {
      const q = coefficients[j]!;
      next[j + 1] = next[j + 1]! + q / scale;
      next[j] = next[j]! - (q * center) / scale;
    }
    next[0] = next[0]! + tCoefficients[k]!;
    coefficients = next;
  }

  // R² from predictions in t, where evaluation is well-conditioned
  const yPredicted = t.map((ti) => {
    let yPred = 0;
    for (let j = degree; j >= 0; j--) yPred = yPred * ti + tCoefficients[j]!;
    return yPred;
  });

  const r2 = calculateR2(y, yPredicted);

  return { kind: 'polynomial', coefficients, r2, conditionNumber };
}

/**
 * Result of exponential regression analysis
 */
export interface ExponentialRegressionResult {
  /** Discriminant for {@link RegressionResult} */
  readonly kind: 'exponential';
  /** Coefficient a in y = a * e^(b*x) */
  a: number;
  /** Coefficient b in y = a * e^(b*x) */
  b: number;
  /** Coefficient of determination (0 to 1) */
  r2: number;
}

/**
 * Performs exponential regression.
 *
 * Fits the model: y = a * e^(b*x)
 * Uses logarithmic transformation and linear regression on ln(y) vs x.
 *
 * @param x - Independent variable values
 * @param y - Dependent variable values (must be positive)
 * @returns Exponential regression coefficients and R²
 * @throws {Error} If data is invalid or y values are non-positive
 *
 * @example
 * exponentialRegression([0, 1, 2, 3], [1, 2.7, 7.4, 20.1])
 * // Approximates y = e^x, returns { kind: 'exponential', a: ~1, b: ~1, r2: ~0.99 }
 */
export function exponentialRegression(x: number[], y: number[]): ExponentialRegressionResult {
  validateRegressionData(x, y, 'exponentialRegression');

  // Check that all y values are positive
  if (y.some((yi) => yi <= 0)) {
    throw new Error('exponentialRegression: All y values must be positive');
  }

  // Transform to linear: ln(y) = ln(a) + b*x
  const lnY = y.map((yi) => Math.log(yi));

  // Perform linear regression on ln(y) vs x
  const linearResult = linearRegression(x, lnY);

  // Convert back to exponential form
  const a = Math.exp(linearResult.intercept);
  const b = linearResult.slope;

  // Calculate R² in original space (not transformed)
  const yPredicted = x.map((xi) => a * Math.exp(b * xi));
  const r2 = calculateR2(y, yPredicted);

  return { kind: 'exponential', a, b, r2 };
}

/** Any regression result; discriminated by `kind`. */
export type RegressionResult =
  | LinearRegressionResult
  | PolynomialRegressionResult
  | ExponentialRegressionResult;

/**
 * Predicts y value(s) from a regression model.
 *
 * @param regression - Regression result from linearRegression, polynomialRegression, or exponentialRegression
 * @param x - X value(s) to predict at
 * @returns Predicted y value(s): a number for a number input, an array for an array input
 *
 * @example
 * const model = linearRegression([1, 2, 3], [2, 4, 6]);
 * predict(model, 4); // ~8
 * predict(model, [4, 5]); // [~8, ~10]
 */
export function predict(regression: RegressionResult, x: number): number;
export function predict(regression: RegressionResult, x: readonly number[]): number[];
export function predict(
  regression: RegressionResult,
  x: number | readonly number[],
): number | number[] {
  const predictSingle = (xi: number): number => {
    switch (regression.kind) {
      case 'linear':
        return regression.slope * xi + regression.intercept;
      case 'polynomial': {
        let result = 0;
        for (let i = 0; i < regression.coefficients.length; i++) {
          const coeff = regression.coefficients[i];
          if (coeff !== undefined) {
            result += coeff * xi ** i;
          }
        }
        return result;
      }
      case 'exponential':
        return regression.a * Math.exp(regression.b * xi);
      default: {
        const unreachable: never = regression;
        throw new Error(`predict: Unknown regression type ${JSON.stringify(unreachable)}`);
      }
    }
  };

  return typeof x === 'number' ? predictSingle(x) : x.map(predictSingle);
}

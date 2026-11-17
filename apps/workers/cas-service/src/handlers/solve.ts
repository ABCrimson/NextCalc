/**
 * Algebraic equation solver handler
 * Solves linear, quadratic, and polynomial equations using mathjs
 */

import { all, create } from 'mathjs';
import type { ApiResponse, SolveRequest } from '../utils/validators.js';
import { createErrorResponse, createSuccessResponse } from '../utils/validators.js';

// `all!`: mathjs 15.2.0's types destructure `all` from a `Record<string,
// FactoryFunctionMap>`, so under this project's `noUncheckedIndexedAccess`
// the binding types as `FactoryFunctionMap | undefined` although the runtime
// export is always defined; `create()` does not accept `undefined`.
const math = create(all!);

type Root = number | { re: number; im: number };

/** Interval scanned by the numeric fallback; roots outside it are not reported. */
const SEARCH_INTERVAL = { lower: -100, upper: 100 } as const;
const SEARCH_STEP = 0.5;
/** |f(x)| at or below this counts as a root. */
const ROOT_TOLERANCE = 1e-10;

/**
 * Result type for equation solving
 */
export interface SolveResult {
  solutions: Array<number | string | { re: number; im: number }>;
  expression: string;
  variable: string;
  steps?: string[];
  /** `identity`: the equation holds for every value of the variable (`solutions` is empty). */
  solutionType: 'numeric' | 'symbolic' | 'complex' | 'identity';
  /** Present when the roots come from the numeric scan, which searches only this interval. */
  searchInterval?: { lower: number; upper: number };
}

/**
 * Extract polynomial coefficients from an expression string.
 * Returns an array [a0, a1, a2, ...] where the polynomial is a0 + a1*x + a2*x^2 + ...
 * Returns null if the expression is not a polynomial of degree at most 9 in
 * the given variable. The coefficients are not rounded.
 */
function extractPolynomialCoefficients(expr: string, variable: string): number[] | null {
  try {
    // Evaluate at multiple points to determine coefficients
    // For a polynomial of degree n, we need n+1 points
    const maxDegree = 10;
    const points: number[] = [];

    for (let i = 0; i <= maxDegree; i++) {
      const val = math.evaluate(expr, { [variable]: i }) as number;
      if (typeof val !== 'number' || !Number.isFinite(val)) return null;
      points.push(val);
    }

    // Use finite differences to extract coefficients
    // First, compute the forward difference table
    const diffs: number[][] = [points.slice()];
    for (let order = 1; order <= maxDegree; order++) {
      const prev = diffs[order - 1]!;
      const next: number[] = [];
      for (let i = 0; i < prev.length - 1; i++) {
        next.push(prev[i + 1]! - prev[i]!);
      }
      diffs.push(next);
    }

    // Find the degree: the first order where all differences are ~0
    let degree = 0;
    for (let d = 0; d <= maxDegree; d++) {
      const allZero = diffs[d]!.every((v) => Math.abs(v) < 1e-8);
      if (allZero) {
        degree = d - 1;
        break;
      }
      if (d === maxDegree) return null; // Not a polynomial up to degree 10
    }

    if (degree < 0) degree = 0;

    // Extract coefficients using the Newton forward difference formula
    // P(x) = sum_{k=0}^{n} C(x,k) * delta^k(f(0))
    // where delta^k(f(0)) = diffs[k][0]
    // We need to convert from Newton form to standard coefficients
    const coeffs = new Array<number>(degree + 1).fill(0);

    // Newton forward differences at x=0
    const deltas = diffs.map((d) => d[0]!);

    // Convert Newton form to standard polynomial using Stirling numbers
    // coefficient of x^k = sum over j>=k of S(j,k) * delta^j / j!
    // where S(j,k) are Stirling numbers of the first kind
    for (let k = 0; k <= degree; k++) {
      // Compute coefficient of x^k from Newton basis
      // Newton basis: C(x,j) = x*(x-1)*(x-2)*...*(x-j+1) / j!
      // We expand these products to get standard coefficients
      let coeff = 0;
      for (let j = k; j <= degree; j++) {
        // Coefficient of x^k in C(x,j)
        coeff += (stirling1(j, k) * deltas[j]!) / factorial(j);
      }
      coeffs[k] = coeff;
    }

    // The samples at 0..10 fix a polynomial only if the expression is one:
    // sin(pi*x), for example, vanishes at every integer. Check off the grid.
    for (const x of [0.5, -1.5, 2.25, -3.75]) {
      const actual: unknown = math.evaluate(expr, { [variable]: x });
      if (typeof actual !== 'number' || !Number.isFinite(actual)) return null;
      const predicted = coeffs.reduceRight((acc, c) => acc * x + c, 0);
      if (Math.abs(predicted - actual) > 1e-7 * Math.max(1, Math.abs(actual))) return null;
    }

    return coeffs;
  } catch {
    return null;
  }
}

/** Compute unsigned Stirling numbers of the first kind (for polynomial conversion) */
function stirling1(n: number, k: number): number {
  if (n === 0 && k === 0) return 1;
  if (n === 0 || k === 0) return 0;
  // s(n,k) = s(n-1,k-1) - (n-1)*s(n-1,k) for signed
  // We want signed Stirling numbers for converting Newton to standard form
  return stirling1(n - 1, k - 1) - (n - 1) * stirling1(n - 1, k);
}

function factorial(n: number): number {
  let result = 1;
  for (let i = 2; i <= n; i++) result *= i;
  return result;
}

/** Rounds to `precision` decimals for output, normalising -0 to 0. */
function roundTo(value: number, precision: number): number {
  const rounded = parseFloat(value.toFixed(precision));
  return rounded === 0 ? 0 : rounded;
}

/** Rounds every root for output and drops the duplicates rounding creates. */
function roundRoots(roots: Root[], precision: number): Root[] {
  const seen = new Set<string>();
  const output: Root[] = [];
  for (const root of roots) {
    const rounded =
      typeof root === 'number'
        ? roundTo(root, precision)
        : { re: roundTo(root.re, precision), im: roundTo(root.im, precision) };
    const key = JSON.stringify(rounded);
    if (!seen.has(key)) {
      seen.add(key);
      output.push(rounded);
    }
  }
  return output;
}

/** Drops leading-power coefficients that are zero. */
function trimCoefficients(coeffs: number[]): number[] {
  const trimmed = coeffs.slice();
  while (trimmed.length > 1 && Math.abs(trimmed[trimmed.length - 1]!) < 1e-10) {
    trimmed.pop();
  }
  return trimmed;
}

/**
 * Solve a polynomial given its trimmed coefficients [a0, a1, ..., an]
 * where the polynomial is a0 + a1*x + a2*x^2 + ... + an*x^n = 0.
 * A non-zero constant has no roots; the caller handles the zero polynomial.
 * Roots are returned unrounded.
 */
function solvePolynomial(coeffs: number[]): Root[] {
  const degree = coeffs.length - 1;

  if (degree === 0) {
    return [];
  }

  if (degree === 1) {
    // Linear: a0 + a1*x = 0 → x = -a0/a1
    return [-coeffs[0]! / coeffs[1]!];
  }

  if (degree === 2) {
    // Quadratic: a0 + a1*x + a2*x^2 = 0
    const c = coeffs[0]!;
    const b = coeffs[1]!;
    const a = coeffs[2]!;
    const discriminant = b * b - 4 * a * c;

    if (discriminant >= 0) {
      const sqrtD = Math.sqrt(discriminant);
      const x1 = (-b + sqrtD) / (2 * a);
      const x2 = (-b - sqrtD) / (2 * a);
      return Math.abs(x1 - x2) > 1e-10 ? [x1, x2] : [x1];
    }
    // Complex roots
    const realPart = -b / (2 * a);
    const imagPart = Math.sqrt(-discriminant) / (2 * a);
    return [
      { re: realPart, im: imagPart },
      { re: realPart, im: -imagPart },
    ];
  }

  // For higher degree, use numerical root finding (Durand-Kerner method)
  return durandKerner(coeffs);
}

/**
 * Durand-Kerner method for finding all roots of a polynomial.
 */
function durandKerner(coeffs: number[]): Root[] {
  const n = coeffs.length - 1; // degree
  const an = coeffs[n]!; // leading coefficient

  // Normalize coefficients
  const norm = coeffs.map((c) => c / an);

  // Initial guesses spread around the unit circle
  const roots: Array<{ re: number; im: number }> = [];
  for (let i = 0; i < n; i++) {
    const angle = (2 * Math.PI * i) / n + 0.4;
    roots.push({
      re: Math.cos(angle) * 1.5,
      im: Math.sin(angle) * 1.5,
    });
  }

  // Iterate
  const maxIter = 1000;
  const tol = 1e-12;

  for (let iter = 0; iter < maxIter; iter++) {
    let maxDelta = 0;

    for (let i = 0; i < n; i++) {
      const ri = roots[i]!;
      // Evaluate polynomial at roots[i]
      let pRe = norm[0]!;
      let pIm = 0;
      let zRe = 1;
      let zIm = 0;

      for (let k = 1; k <= n; k++) {
        const newZRe = zRe * ri.re - zIm * ri.im;
        const newZIm = zRe * ri.im + zIm * ri.re;
        zRe = newZRe;
        zIm = newZIm;
        pRe += norm[k]! * zRe;
        pIm += norm[k]! * zIm;
      }

      // Compute product of (roots[i] - roots[j]) for j != i
      let dRe = 1;
      let dIm = 0;
      for (let j = 0; j < n; j++) {
        if (j === i) continue;
        const rj = roots[j]!;
        const diffRe = ri.re - rj.re;
        const diffIm = ri.im - rj.im;
        const newDRe = dRe * diffRe - dIm * diffIm;
        const newDIm = dRe * diffIm + dIm * diffRe;
        dRe = newDRe;
        dIm = newDIm;
      }

      // delta = p(z_i) / product
      const denom = dRe * dRe + dIm * dIm;
      if (denom < 1e-30) continue;
      const deltaRe = (pRe * dRe + pIm * dIm) / denom;
      const deltaIm = (pIm * dRe - pRe * dIm) / denom;

      ri.re -= deltaRe;
      ri.im -= deltaIm;

      maxDelta = Math.max(maxDelta, Math.sqrt(deltaRe * deltaRe + deltaIm * deltaIm));
    }

    if (maxDelta < tol) break;
  }

  // Roots with a negligible imaginary part are real
  return roots.map((r) => (Math.abs(r.im) < 1e-8 ? r.re : { re: r.re, im: r.im }));
}

/**
 * Fallback: numeric root finding on SEARCH_INTERVAL for equations that are
 * not polynomials. Samples every SEARCH_STEP, then
 * - bisects each sign change and keeps the limit only if |f| vanishes there,
 *   so a sign change across a pole (tan(x) at pi/2, 1/x at 0) is rejected;
 * - at each local minimum of |f| without a sign change, bisects the sign
 *   change of the (central-difference) derivative and keeps the point only if
 *   |f| vanishes there: a touching root such as sin(x)^2 at pi.
 * Non-real and non-finite samples are skipped. Roots are returned sorted,
 * de-duplicated and unrounded.
 */
function numericalSolve(expr: string, variable: string): number[] {
  const code = math.compile(expr);
  const f = (x: number): number => {
    try {
      const y: unknown = code.evaluate({ [variable]: x });
      return typeof y === 'number' ? y : Number.NaN;
    } catch {
      return Number.NaN;
    }
  };
  const vanishesAt = (x: number, scale: number): boolean => {
    const y = f(x);
    return Number.isFinite(y) && Math.abs(y) <= ROOT_TOLERANCE * Math.max(1, scale);
  };
  /** Bisects `g` on [lo, hi], where g(lo) and g(hi) have opposite signs. */
  const bisect = (g: (x: number) => number, lo: number, hi: number): number => {
    let gLo = g(lo);
    for (let i = 0; i < 100; i++) {
      const mid = (lo + hi) / 2;
      if (mid === lo || mid === hi) break;
      const gMid = g(mid);
      if (gMid === 0) return mid;
      if (Math.sign(gMid) === Math.sign(gLo)) {
        lo = mid;
        gLo = gMid;
      } else {
        hi = mid;
      }
    }
    return (lo + hi) / 2;
  };
  const slope = (x: number): number => {
    const h = 1e-5 * Math.max(1, Math.abs(x));
    return (f(x + h) - f(x - h)) / (2 * h);
  };

  const count = Math.round((SEARCH_INTERVAL.upper - SEARCH_INTERVAL.lower) / SEARCH_STEP);
  const xs = Array.from({ length: count + 1 }, (_, i) => SEARCH_INTERVAL.lower + i * SEARCH_STEP);
  const ys = xs.map(f);

  const roots: number[] = [];
  for (let i = 0; i < xs.length; i++) {
    const x = xs[i]!;
    const y = ys[i]!;
    if (!Number.isFinite(y)) continue;

    if (Math.abs(y) <= ROOT_TOLERANCE) {
      roots.push(x);
      continue;
    }

    // Sign change on [x_{i-1}, x_i]
    const prevY = i > 0 ? ys[i - 1]! : Number.NaN;
    if (Number.isFinite(prevY) && Math.abs(prevY) > ROOT_TOLERANCE && prevY * y < 0) {
      const candidate = bisect(f, xs[i - 1]!, x);
      if (vanishesAt(candidate, Math.min(Math.abs(prevY), Math.abs(y)))) roots.push(candidate);
    }

    // Local minimum of |f| at x_i with no sign change on either side
    const nextY = i + 1 < xs.length ? ys[i + 1]! : Number.NaN;
    if (
      Number.isFinite(prevY) &&
      Number.isFinite(nextY) &&
      prevY * y > 0 &&
      y * nextY > 0 &&
      Math.abs(y) < Math.abs(prevY) &&
      Math.abs(y) <= Math.abs(nextY)
    ) {
      const lo = xs[i - 1]!;
      const hi = xs[i + 1]!;
      if (slope(lo) * slope(hi) < 0) {
        const candidate = bisect(slope, lo, hi);
        if (vanishesAt(candidate, Math.max(Math.abs(prevY), Math.abs(nextY)))) {
          roots.push(candidate);
        }
      }
    }
  }

  roots.sort((a, b) => a - b);
  return roots.filter(
    (root, index) =>
      index === 0 || Math.abs(root - roots[index - 1]!) > 1e-9 * Math.max(1, Math.abs(root)),
  );
}

/**
 * Solves algebraic equations
 *
 * Supported equation types:
 * - Linear: 2x + 5 = 13
 * - Quadratic: x^2 - 5x + 6 = 0
 * - Polynomial: x^3 + 2x^2 - x - 2 = 0
 *
 * @param request - Validated solve request
 * @returns Solution result with all roots
 */
export async function solveMathExpression(
  request: SolveRequest,
): Promise<ApiResponse<SolveResult>> {
  const startTime = performance.now();

  try {
    const { expression, variable, precision } = request;

    // Parse the equation (split on =)
    const parts = expression.split('=').map((part) => part.trim());

    if (parts.length !== 2) {
      return createErrorResponse('Equation must have exactly one equals sign', 'INVALID_EQUATION');
    }

    const leftSide = parts[0]!;
    const rightSide = parts[1]!;

    // Rewrite as: leftSide - rightSide = 0
    const equationToSolve = `${leftSide} - (${rightSide})`;

    let solutions: Root[];
    let solutionType: SolveResult['solutionType'] = 'numeric';
    let searchInterval: SolveResult['searchInterval'];

    try {
      // Parse to validate the expression
      math.parse(equationToSolve);

      // Try polynomial coefficient extraction
      const extracted = extractPolynomialCoefficients(equationToSolve, variable);

      if (extracted) {
        const coeffs = trimCoefficients(extracted);
        if (coeffs.length === 1 && Math.abs(coeffs[0]!) < 1e-10) {
          // The zero polynomial: every value of the variable is a solution
          return createSuccessResponse(
            { solutions: [], expression, variable, solutionType: 'identity' },
            performance.now() - startTime,
          );
        }
        // Solve with the exact coefficients; round only the output
        solutions = roundRoots(solvePolynomial(coeffs), precision);
        if (solutions.some((s) => typeof s === 'object')) {
          solutionType = 'complex';
        }
      } else {
        // Fallback to numerical root finding
        const numericRoots = numericalSolve(equationToSolve, variable);
        if (numericRoots.length === 0) {
          throw new Error(
            `Unable to find solutions in [${SEARCH_INTERVAL.lower}, ${SEARCH_INTERVAL.upper}]`,
          );
        }
        solutions = roundRoots(numericRoots, precision);
        searchInterval = { lower: SEARCH_INTERVAL.lower, upper: SEARCH_INTERVAL.upper };
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      return createErrorResponse(`Failed to solve equation: ${errorMessage}`, 'SOLVE_ERROR', {
        originalError: errorMessage,
      });
    }

    // Validate solutions exist
    if (!solutions || solutions.length === 0) {
      return createErrorResponse('No solutions found for the given equation', 'NO_SOLUTIONS');
    }

    const executionTime = performance.now() - startTime;

    const result: SolveResult = {
      solutions,
      expression,
      variable,
      solutionType,
      ...(searchInterval && { searchInterval }),
    };

    return createSuccessResponse(result, executionTime);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
    return createErrorResponse(
      `Unexpected error while solving: ${errorMessage}`,
      'INTERNAL_ERROR',
      { error: errorMessage },
    );
  }
}

/**
 * Verifies a solution by substituting it back into the original equation
 * @param expression - Original equation
 * @param variable - Variable name
 * @param solution - Solution to verify
 * @returns True if solution is valid (within tolerance)
 */
export function verifySolution(expression: string, variable: string, solution: number): boolean {
  try {
    const parts = expression.split('=');
    if (parts.length !== 2) return false;

    const leftSide = parts[0]!;
    const rightSide = parts[1]!;

    const leftResult = math.evaluate(leftSide, { [variable]: solution }) as number;
    const rightResult = math.evaluate(rightSide, { [variable]: solution }) as number;

    // Check if both sides are approximately equal (within tolerance)
    const tolerance = 1e-10;
    return Math.abs(leftResult - rightResult) < tolerance;
  } catch {
    return false;
  }
}

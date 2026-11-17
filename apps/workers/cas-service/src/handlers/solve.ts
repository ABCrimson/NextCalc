/**
 * Algebraic equation solver handler
 * Solves linear, quadratic, and polynomial equations with the service's
 * hardened mathjs instance
 */

import type { MathNode } from 'mathjs';
import { isFunctionNode, isOperatorNode, isSymbolNode, parseUntrusted } from '../math.js';
import type { ApiResponse, SolveRequest } from '../utils/validators.js';
import { createErrorResponse, createSuccessResponse } from '../utils/validators.js';

type Root = number | { re: number; im: number };

/** One side of the equation, evaluated at a value of the variable. */
type Side = (x: number) => unknown;

/**
 * Relative size (to the largest |side| sampled) below which a coefficient or a
 * finite difference counts as zero. Rounding noise in the order-10 differences
 * of the samples stays below about 2^10 * 2.2e-16 = 2.3e-13 of that size, so
 * this leaves a 40x margin while a genuine relative difference of 1e-10, as in
 * `x = x + 1e-9`, still counts as non-zero.
 */
const ZERO_TOLERANCE = 1e-11;

/** Interval scanned by the numeric fallback; roots outside it are not reported. */
const SEARCH_INTERVAL = { lower: -100, upper: 100 } as const;
const SEARCH_STEP = 0.5;
/** |f(x)| at or below this, relative to the size of f nearby, counts as a root. */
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

/** The polynomial left - right, with the magnitude its zero tests are relative to. */
interface Polynomial {
  /** [a0, a1, a2, ...] for a0 + a1*x + a2*x^2 + ..., unrounded. */
  coeffs: number[];
  /** The largest |left| or |right| over the samples x = 0..10. */
  scale: number;
}

/**
 * Extracts the coefficients of left(x) - right(x) from samples at x = 0..10.
 * Returns null if the difference is not a polynomial of degree at most 9 in
 * the variable. A difference counts as zero when it is at most
 * ZERO_TOLERANCE times `scale`, so the test follows the size of the sides
 * (`1e-9*x = 0` is linear, `0.1*x + 0.2*x = 0.3*x` is an identity).
 */
function extractPolynomialCoefficients(left: Side, right: Side): Polynomial | null {
  try {
    // For a polynomial of degree n, we need n+1 points
    const maxDegree = 10;
    const points: number[] = [];
    let scale = 0;

    for (let i = 0; i <= maxDegree; i++) {
      const l = left(i);
      const r = right(i);
      if (typeof l !== 'number' || typeof r !== 'number') return null;
      const val = l - r;
      if (!Number.isFinite(val)) return null;
      scale = Math.max(scale, Math.abs(l), Math.abs(r));
      points.push(val);
    }
    const zero = ZERO_TOLERANCE * scale;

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
      const allZero = diffs[d]!.every((v) => Math.abs(v) <= zero);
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
      const l = left(x);
      const r = right(x);
      if (typeof l !== 'number' || typeof r !== 'number') return null;
      const actual = l - r;
      if (!Number.isFinite(actual)) return null;
      const predicted = coeffs.reduceRight((acc, c) => acc * x + c, 0);
      if (Math.abs(predicted - actual) > 1e-7 * Math.max(1, Math.abs(actual))) return null;
    }

    return { coeffs, scale };
  } catch {
    return null;
  }
}

/**
 * True when `node` can be a polynomial in `variable`: no function other
 * than pow takes the variable as an argument and no power (^ or pow) has it in
 * the exponent. Samples alone cannot tell: sin(pi*x/200) matches its degree-9
 * Taylor polynomial on 0..10 and at every off-grid check point to within
 * rounding.
 */
function mayBePolynomial(node: MathNode, variable: string): boolean {
  const dependsOnVariable = (n: MathNode): boolean =>
    n.filter((child) => isSymbolNode(child) && child.name === variable).length > 0;
  const exponentHasVariable = (args: MathNode[]): boolean =>
    args[1] !== undefined && dependsOnVariable(args[1]);
  return (
    node.filter((child) => {
      if (isOperatorNode(child)) return child.op === '^' && exponentHasVariable(child.args);
      if (!isFunctionNode(child)) return false;
      return isSymbolNode(child.fn) && child.fn.name === 'pow'
        ? exponentHasVariable(child.args)
        : child.args.some(dependsOnVariable);
    }).length === 0
  );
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

/** Drops leading-power coefficients that are zero relative to `scale`. */
function trimCoefficients(coeffs: number[], scale: number): number[] {
  const trimmed = coeffs.slice();
  while (trimmed.length > 1 && Math.abs(trimmed[trimmed.length - 1]!) <= ZERO_TOLERANCE * scale) {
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
 * Fallback: numeric root finding of `f` on SEARCH_INTERVAL for equations that
 * are not polynomials. Samples every SEARCH_STEP, then
 * - keeps a grid point x_i whose |f| is at most ROOT_TOLERANCE times the
 *   smaller |f| of its finite neighbours (only one at an end of the interval
 *   or at the edge of the domain), so a function that is merely
 *   small, such as (x-0.3)^2*exp(x) for very negative x, has no spurious roots;
 * - bisects each sign change and keeps the limit only if |f| vanishes there,
 *   so a sign change across a pole (tan(x) at pi/2, 1/x at 0) is rejected;
 * - at each local minimum of |f| without a sign change, bisects the sign
 *   change of the (central-difference) derivative and keeps the point only if
 *   |f| vanishes there: a touching root such as sin(x)^2 at pi.
 * Non-real and non-finite samples are skipped. Roots are returned sorted,
 * de-duplicated and unrounded.
 */
function numericalSolve(f: (x: number) => number): number[] {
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
  let previousWasGridRoot = false;
  for (let i = 0; i < xs.length; i++) {
    const wasGridRoot = previousWasGridRoot;
    previousWasGridRoot = false;
    const x = xs[i]!;
    const y = ys[i]!;
    if (!Number.isFinite(y)) continue;

    const prevY = i > 0 ? ys[i - 1]! : Number.NaN;
    const nextY = i + 1 < xs.length ? ys[i + 1]! : Number.NaN;

    // A root on the grid: |f| vanishes relative to its finite neighbours
    const neighbours = [prevY, nextY].filter(Number.isFinite).map(Math.abs);
    if (neighbours.length > 0) {
      const neighbourhood = Math.min(...neighbours);
      if (neighbourhood > 0 && Math.abs(y) <= ROOT_TOLERANCE * neighbourhood) {
        roots.push(x);
        previousWasGridRoot = true;
        continue;
      }
    }

    // Sign change on [x_{i-1}, x_i], unless x_{i-1} is already a grid root
    if (Number.isFinite(prevY) && !wasGridRoot && prevY * y < 0) {
      const candidate = bisect(f, xs[i - 1]!, x);
      if (vanishesAt(candidate, Math.min(Math.abs(prevY), Math.abs(y)))) roots.push(candidate);
    }

    // Local minimum of |f| at x_i with no sign change on either side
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

/** Compiles one side of the equation; an evaluation error reads as NaN. */
function compileSide(node: MathNode, variable: string): Side {
  const code = node.compile();
  return (x) => {
    try {
      return code.evaluate({ [variable]: x });
    } catch {
      return Number.NaN;
    }
  };
}

/**
 * Solves algebraic equations
 *
 * Supported equation types:
 * - Linear: 2x + 5 = 13
 * - Quadratic: x^2 - 5x + 6 = 0
 * - Polynomial: x^3 + 2x^2 - x - 2 = 0
 *
 * Either side that does not parse or leaves the allow-list of
 * `parseUntrusted` yields `PARSE_ERROR`. Error messages are fixed texts; an
 * unexpected error propagates to the route, which answers with a generic 500.
 *
 * @param request - Validated solve request
 * @returns Solution result with all roots
 */
export async function solveMathExpression(
  request: SolveRequest,
): Promise<ApiResponse<SolveResult>> {
  const startTime = performance.now();
  const { expression, variable, precision } = request;

  // Parse the equation (split on =)
  const parts = expression.split('=').map((part) => part.trim());
  const [leftSide, rightSide] = parts;

  if (parts.length !== 2 || leftSide === undefined || rightSide === undefined) {
    return createErrorResponse('Equation must have exactly one equals sign', 'INVALID_EQUATION');
  }

  const leftParsed = parseUntrusted(leftSide, variable);
  if (!leftParsed.ok) return createErrorResponse(leftParsed.message, 'PARSE_ERROR');
  const rightParsed = parseUntrusted(rightSide, variable);
  if (!rightParsed.ok) return createErrorResponse(rightParsed.message, 'PARSE_ERROR');
  const left = compileSide(leftParsed.node, variable);
  const right = compileSide(rightParsed.node, variable);

  let solutions: Root[];
  let solutionType: SolveResult['solutionType'] = 'numeric';
  let searchInterval: SolveResult['searchInterval'];

  // Try polynomial coefficient extraction
  const polynomial =
    mayBePolynomial(leftParsed.node, variable) && mayBePolynomial(rightParsed.node, variable)
      ? extractPolynomialCoefficients(left, right)
      : null;

  if (polynomial) {
    const coeffs = trimCoefficients(polynomial.coeffs, polynomial.scale);
    if (coeffs.length === 1 && Math.abs(coeffs[0]!) <= ZERO_TOLERANCE * polynomial.scale) {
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
    // Fallback to numerical root finding of left - right
    const numericRoots = numericalSolve((x) => {
      const l = left(x);
      const r = right(x);
      return typeof l === 'number' && typeof r === 'number' ? l - r : Number.NaN;
    });
    if (numericRoots.length === 0) {
      return createErrorResponse(
        `Failed to solve equation: no solutions found in [${SEARCH_INTERVAL.lower}, ${SEARCH_INTERVAL.upper}]`,
        'SOLVE_ERROR',
      );
    }
    solutions = roundRoots(numericRoots, precision);
    searchInterval = { lower: SEARCH_INTERVAL.lower, upper: SEARCH_INTERVAL.upper };
  }

  // Validate solutions exist
  if (solutions.length === 0) {
    return createErrorResponse('No solutions found for the given equation', 'NO_SOLUTIONS');
  }

  const result: SolveResult = {
    solutions,
    expression,
    variable,
    solutionType,
    ...(searchInterval && { searchInterval }),
  };

  return createSuccessResponse(result, performance.now() - startTime);
}

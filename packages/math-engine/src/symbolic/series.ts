/**
 * Taylor and Maclaurin Series Expansion Engine
 *
 * Provides series expansion capabilities for symbolic expressions:
 * - Taylor series expansion around any point
 * - Maclaurin series (special case at x=0)
 * - Common series for elementary functions (sin, cos, exp, ln, etc.)
 * - Error estimation and remainder terms
 * - Radius of convergence computation
 * - Automatic term simplification
 *
 * Taylor coefficients come from truncated power-series arithmetic (falling
 * back to repeated symbolic differentiation for nodes it does not model);
 * Bernoulli and Euler numbers are computed exactly with BigInt rationals.
 */

import type {
  ConstantNode,
  ExpressionNode,
  FunctionNode,
  OperatorNode,
  UnaryOperatorNode,
} from '../parser/ast';
import {
  createConstantNode,
  createOperatorNode,
  createSymbolNode,
  isConstantNode,
  isFunctionNode,
  isOperatorNode,
  isSymbolNode,
  isUnaryOperatorNode,
  visit,
} from '../parser/ast';
import { evaluate } from '../parser/evaluator';
import { differentiate } from './differentiate';
import { simplify, substitute } from './simplify';

/** Module-level cache for memoized factorial results */
const FACTORIAL_CACHE = new Map<number, number>();

/**
 * Relative threshold for treating f^(n)(a) as an exact zero: the centre a is
 * rounded to a double (e.g. π), which shifts f^(n)(a) by about
 * |a| · ε · |f^(n+1)(a)|, so |f^(n)(a)| <= 16 ε · |a| · |f^(n+1)(a)| is
 * rounding noise (sin(π) = 1.2e-16), not a coefficient. At a = 0 nothing is
 * dropped.
 */
const ZERO_TOLERANCE = 16 * Number.EPSILON;

/**
 * Raised when a series cannot be expanded, e.g. the expression is not
 * analytic at the centre (log(x) at 0) so a derivative there is not finite.
 */
export class SeriesError extends Error {
  override readonly name = 'SeriesError';

  constructor(message: string, cause?: unknown) {
    super(message, { cause });
  }
}

/**
 * Configuration for series expansion
 */
export interface SeriesConfig {
  /** Center point for expansion (default: 0 for Maclaurin) */
  center?: number;
  /** Number of terms to compute (default: 5) */
  terms?: number;
  /** Include remainder term (default: false) */
  includeRemainder?: boolean;
  /** Simplify each term (default: true) */
  simplifyTerms?: boolean;
  /** Include step-by-step derivation (default: false) */
  includeSteps?: boolean;
}

/**
 * Result of series expansion
 */
export interface SeriesResult {
  /** Individual terms of the series */
  readonly terms: ReadonlyArray<ExpressionNode>;
  /** Combined polynomial expression */
  readonly polynomial: ExpressionNode;
  /** Remainder term (if requested) */
  readonly remainder?: ExpressionNode | undefined;
  /** Radius of convergence (if computable) */
  readonly radiusOfConvergence?: number | undefined;
  /** LaTeX representation */
  readonly latex: string;
  /** Step-by-step explanation */
  readonly steps?: readonly string[] | undefined;
}

/**
 * Compute Taylor series expansion of an expression
 *
 * Taylor Series Formula:
 * f(x) = Σ[n=0 to ∞] (f^(n)(a) / n!) * (x - a)^n
 *
 * where:
 * - f^(n)(a) is the nth derivative of f evaluated at a
 * - n! is the factorial of n
 * - a is the center of expansion
 *
 * @param expr - Expression to expand
 * @param variable - Variable to expand with respect to
 * @param config - Expansion configuration
 * @returns Series expansion result
 *
 * @example
 * ```typescript
 * // Taylor series of sin(x) around x=0 (Maclaurin series)
 * const expr = parse("sin(x)");
 * const result = taylorSeries(expr, 'x', { terms: 5 });
 * // Result: x - x^3/6 + x^5/120 - ...
 * ```
 */
export function taylorSeries(
  expr: ExpressionNode,
  variable: string,
  config: SeriesConfig = {},
): SeriesResult {
  const {
    center = 0,
    terms = 5,
    includeRemainder = false,
    simplifyTerms = true,
    includeSteps = false,
  } = config;

  const steps: string[] = [];

  if (includeSteps) {
    steps.push(
      `Computing Taylor series expansion around ${variable} = ${center} with ${terms} terms`,
    );
  }

  // Taylor coefficients f^(n)(a)/n!, by truncated power-series arithmetic
  // when every node supports it (linear in the number of terms), otherwise
  // by repeated symbolic differentiation.
  // One extra coefficient gives f^(n+1)(a), the scale of the error that
  // rounding the centre to a double puts into f^(n)(a).
  const coefficients = taylorCoefficients(expr, variable, center, terms + 1);

  // Generate individual terms
  const seriesTerms: ExpressionNode[] = [];

  for (let n = 0; n < terms; n++) {
    const coefficient = coefficients[n] ?? 0;
    const derivativeAtCenter = coefficient * computeFactorial(n);
    const nextDerivative = (coefficients[n + 1] ?? 0) * computeFactorial(n + 1);

    const isZero =
      Math.abs(derivativeAtCenter) <= ZERO_TOLERANCE * Math.abs(center) * Math.abs(nextDerivative);

    if (includeSteps) {
      steps.push(
        `Term ${n}: f^(${n})(${center}) = ${formatValue(isZero ? 0 : derivativeAtCenter)}`,
      );
    }

    // Skip zero terms (optimization)
    if (!isZero) {
      // Compute (x - a)^n
      const xMinusA =
        center === 0
          ? createSymbolNode(variable)
          : createOperatorNode('-', 'subtract', [
              createSymbolNode(variable),
              createConstantNode(center),
            ]);

      const power =
        n === 0
          ? createConstantNode(1)
          : n === 1
            ? xMinusA
            : createOperatorNode('^', 'pow', [xMinusA, createConstantNode(n)]);

      // Build term: coefficient * (x - a)^n
      let term: ExpressionNode;
      if (coefficient === 1) {
        term = power;
      } else {
        term = createOperatorNode('*', 'multiply', [createConstantNode(coefficient), power]);
      }

      // Simplify if requested
      if (simplifyTerms) {
        term = simplify(term);
      }

      seriesTerms.push(term);
    }
  }

  // Build polynomial by summing all terms
  let polynomial: ExpressionNode = seriesTerms[0] ?? createConstantNode(0);
  for (let i = 1; i < seriesTerms.length; i++) {
    const term = seriesTerms[i];
    if (term) {
      polynomial = createOperatorNode('+', 'add', [polynomial, term]);
    }
  }

  if (simplifyTerms) {
    polynomial = simplify(polynomial);
  }

  // Compute remainder term if requested
  let remainder: ExpressionNode | undefined;
  if (includeRemainder) {
    remainder = computeRemainderTerm(expr, variable, center, terms);
  }

  // Estimate radius of convergence
  const radiusOfConvergence = estimateRadiusOfConvergence(expr, variable, center);

  // Generate LaTeX representation
  const latex = generateSeriesLatex(seriesTerms, variable, center);

  return {
    terms: seriesTerms,
    polynomial,
    remainder,
    radiusOfConvergence,
    latex,
    steps: includeSteps ? steps : undefined,
  };
}

/**
 * Compute Maclaurin series (Taylor series at x=0)
 *
 * This is a convenience wrapper around taylorSeries with center=0.
 *
 * @param expr - Expression to expand
 * @param variable - Variable to expand with respect to
 * @param config - Expansion configuration (center will be set to 0)
 * @returns Series expansion result
 *
 * @example
 * ```typescript
 * // Maclaurin series of e^x
 * const expr = parse("exp(x)");
 * const result = maclaurinSeries(expr, 'x', { terms: 6 });
 * // Result: 1 + x + x^2/2 + x^3/6 + x^4/24 + x^5/120
 * ```
 */
export function maclaurinSeries(
  expr: ExpressionNode,
  variable: string,
  config: Omit<SeriesConfig, 'center'> = {},
): SeriesResult {
  return taylorSeries(expr, variable, { ...config, center: 0 });
}

/**
 * Get known series expansion for common functions
 *
 * Returns pre-computed series for elementary functions for better
 * performance and exactness.
 *
 * @param functionName - Name of the function
 * @param variable - Variable name
 * @param config - Expansion configuration
 * @returns Series expansion or null if not a known function
 *
 * @example
 * ```typescript
 * // Get exact series for sin(x)
 * const result = getKnownSeries('sin', 'x', { terms: 5 });
 * ```
 */
export function getKnownSeries(
  functionName: string,
  variable: string,
  config: SeriesConfig = {},
): SeriesResult | null {
  const { center = 0, terms = 5 } = config;

  // Only provide known series for center = 0 (Maclaurin)
  if (center !== 0) return null;

  switch (functionName) {
    case 'sin':
      return getSineSeries(variable, terms);
    case 'cos':
      return getCosineSeries(variable, terms);
    case 'exp':
      return getExponentialSeries(variable, terms);
    case 'ln':
    case 'log':
      return getLogarithmSeries(variable, terms);
    case 'tan':
      return getTangentSeries(variable, terms);
    case 'sec':
      return getSecantSeries(variable, terms);
    case 'cot':
      return getCotangentSeries(variable, terms);
    case 'sinh':
      return getSinhSeries(variable, terms);
    case 'cosh':
      return getCoshSeries(variable, terms);
    case 'tanh':
      return getTanhSeries(variable, terms);
    default:
      return null;
  }
}

/**
 * Compute even Bernoulli numbers B_2, B_4, ..., B_{2*count}.
 *
 * The values come from an exact Akiyama-Tanigawa table over BigInt
 * rationals, so each entry is the exact rational rounded to a double (e.g.
 * B_20 = -174611/330). Bernoulli numbers appear in the Taylor series of
 * trigonometric and hyperbolic functions (tan, cot, tanh) and in numerous
 * number-theoretic formulas.
 *
 * @param count - Number of even Bernoulli numbers to compute
 * @returns Array [B_2, B_4, ..., B_{2*count}]
 *
 * @example
 * ```typescript
 * const b = computeBernoulliNumbers(4);
 * // b = [1/6, -1/30, 1/42, -1/30]
 * // representing B_2, B_4, B_6, B_8
 * ```
 */
export function computeBernoulliNumbers(count: number): number[] {
  return bernoulliNumbers(count);
}

/**
 * Convert an AST expression node to a LaTeX string representation.
 *
 * Handles all node types in the math-engine AST:
 * - Constants: `5` -> `5`, fractions detected automatically
 * - Symbols: `x` -> `x`
 * - Addition: `a + b` -> `a + b`
 * - Subtraction: `a - b` -> `a - b`
 * - Multiplication: `a * b` -> `a \cdot b` (or juxtaposition when appropriate)
 * - Division: `a / b` -> `\frac{a}{b}`
 * - Powers: `a ^ b` -> `a^{b}`
 * - Functions: `sin(x)` -> `\sin\left(x\right)`, `sqrt(x)` -> `\sqrt{x}`
 * - Parenthesization based on operator precedence
 *
 * @param node - The AST node to convert
 * @returns LaTeX string representation
 *
 * @example
 * ```typescript
 * import { parse } from '@nextcalc/math-engine/parser';
 * import { astToLatex } from '@nextcalc/math-engine/symbolic';
 *
 * const expr = parse('sin(x^2) + 1/3');
 * const latex = astToLatex(expr);
 * // latex = '\\sin\\left(x^{2}\\right) + \\frac{1}{3}'
 * ```
 */
export function astToLatex(node: ExpressionNode): string {
  return nodeToLatex(node, 0, false);
}

// ============================================================================
// KNOWN SERIES EXPANSIONS
// ============================================================================

/**
 * Sine series: sin(x) = x - x^3/3! + x^5/5! - x^7/7! + ...
 */
function getSineSeries(variable: string, terms: number): SeriesResult {
  const seriesTerms: ExpressionNode[] = [];
  const x = createSymbolNode(variable);

  for (let n = 0; n < terms; n++) {
    const power = 2 * n + 1;
    const sign = n % 2 === 0 ? 1 : -1;
    const factorial = computeFactorial(power);
    const coefficient = sign / factorial;

    const term = createOperatorNode('*', 'multiply', [
      createConstantNode(coefficient),
      createOperatorNode('^', 'pow', [x, createConstantNode(power)]),
    ]);

    seriesTerms.push(simplify(term));
  }

  let polynomial: ExpressionNode = seriesTerms[0] ?? createConstantNode(0);
  for (let i = 1; i < seriesTerms.length; i++) {
    const term = seriesTerms[i];
    if (term) {
      polynomial = createOperatorNode('+', 'add', [polynomial, term]);
    }
  }

  return {
    terms: seriesTerms,
    polynomial: simplify(polynomial),
    radiusOfConvergence: Infinity,
    latex: generateSeriesLatex(seriesTerms, variable, 0),
  };
}

/**
 * Cosine series: cos(x) = 1 - x^2/2! + x^4/4! - x^6/6! + ...
 */
function getCosineSeries(variable: string, terms: number): SeriesResult {
  const seriesTerms: ExpressionNode[] = [];
  const x = createSymbolNode(variable);

  for (let n = 0; n < terms; n++) {
    const power = 2 * n;
    const sign = n % 2 === 0 ? 1 : -1;
    const factorial = computeFactorial(power);
    const coefficient = sign / factorial;

    const term =
      power === 0
        ? createConstantNode(coefficient)
        : createOperatorNode('*', 'multiply', [
            createConstantNode(coefficient),
            createOperatorNode('^', 'pow', [x, createConstantNode(power)]),
          ]);

    seriesTerms.push(simplify(term));
  }

  let polynomial: ExpressionNode = seriesTerms[0] ?? createConstantNode(0);
  for (let i = 1; i < seriesTerms.length; i++) {
    const term = seriesTerms[i];
    if (term) {
      polynomial = createOperatorNode('+', 'add', [polynomial, term]);
    }
  }

  return {
    terms: seriesTerms,
    polynomial: simplify(polynomial),
    radiusOfConvergence: Infinity,
    latex: generateSeriesLatex(seriesTerms, variable, 0),
  };
}

/**
 * Exponential series: e^x = 1 + x + x^2/2! + x^3/3! + x^4/4! + ...
 */
function getExponentialSeries(variable: string, terms: number): SeriesResult {
  const seriesTerms: ExpressionNode[] = [];
  const x = createSymbolNode(variable);

  for (let n = 0; n < terms; n++) {
    const factorial = computeFactorial(n);
    const coefficient = 1 / factorial;

    const term =
      n === 0
        ? createConstantNode(coefficient)
        : n === 1
          ? createOperatorNode('*', 'multiply', [createConstantNode(coefficient), x])
          : createOperatorNode('*', 'multiply', [
              createConstantNode(coefficient),
              createOperatorNode('^', 'pow', [x, createConstantNode(n)]),
            ]);

    seriesTerms.push(simplify(term));
  }

  let polynomial: ExpressionNode = seriesTerms[0] ?? createConstantNode(0);
  for (let i = 1; i < seriesTerms.length; i++) {
    const term = seriesTerms[i];
    if (term) {
      polynomial = createOperatorNode('+', 'add', [polynomial, term]);
    }
  }

  return {
    terms: seriesTerms,
    polynomial: simplify(polynomial),
    radiusOfConvergence: Infinity,
    latex: generateSeriesLatex(seriesTerms, variable, 0),
  };
}

/**
 * Natural logarithm series: ln(1+x) = x - x^2/2 + x^3/3 - x^4/4 + ...
 * Valid for |x| < 1
 */
function getLogarithmSeries(variable: string, terms: number): SeriesResult {
  const seriesTerms: ExpressionNode[] = [];
  const x = createSymbolNode(variable);

  for (let n = 1; n <= terms; n++) {
    const sign = n % 2 === 1 ? 1 : -1;
    const coefficient = sign / n;

    const term =
      n === 1
        ? createOperatorNode('*', 'multiply', [createConstantNode(coefficient), x])
        : createOperatorNode('*', 'multiply', [
            createConstantNode(coefficient),
            createOperatorNode('^', 'pow', [x, createConstantNode(n)]),
          ]);

    seriesTerms.push(simplify(term));
  }

  let polynomial: ExpressionNode = seriesTerms[0] ?? createConstantNode(0);
  for (let i = 1; i < seriesTerms.length; i++) {
    const term = seriesTerms[i];
    if (term) {
      polynomial = createOperatorNode('+', 'add', [polynomial, term]);
    }
  }

  return {
    terms: seriesTerms,
    polynomial: simplify(polynomial),
    radiusOfConvergence: 1,
    latex: generateSeriesLatex(seriesTerms, variable, 0),
  };
}

// ============================================================================
// EXACT RATIONAL ARITHMETIC (Bernoulli and Euler numbers)
// ============================================================================

/** Exact rational num/den with den > 0 and gcd(num, den) = 1. */
interface Rational {
  readonly num: bigint;
  readonly den: bigint;
}

function bigAbs(value: bigint): bigint {
  return value < 0n ? -value : value;
}

function bigGcd(a: bigint, b: bigint): bigint {
  let x = bigAbs(a);
  let y = bigAbs(b);
  while (y !== 0n) {
    [x, y] = [y, x % y];
  }
  return x;
}

function makeRational(num: bigint, den: bigint): Rational {
  if (den === 0n) throw new SeriesError('Rational with zero denominator');
  const sign = den < 0n ? -1n : 1n;
  const divisor = bigGcd(num, den) || 1n;
  return { num: (sign * num) / divisor, den: (sign * den) / divisor };
}

function bigFactorial(n: number): bigint {
  let result = 1n;
  for (let i = 2n; i <= BigInt(n); i++) result *= i;
  return result;
}

function bitLength(value: bigint): number {
  return value === 0n ? 0 : value.toString(2).length;
}

/**
 * Convert an exact rational to the nearest double (within one rounding of
 * a 64-bit quotient), without overflowing when num and den each exceed
 * Number.MAX_VALUE.
 */
function rationalToNumber({ num, den }: Rational): number {
  if (num === 0n) return 0;
  const magnitude = bigAbs(num);
  // Scale so the integer quotient carries 64 significant bits.
  const shift = 64 - (bitLength(magnitude) - bitLength(den));
  const quotient =
    shift >= 0 ? (magnitude << BigInt(shift)) / den : magnitude / (den << BigInt(-shift));
  // Apply 2^-shift in two halves so neither factor overflows or underflows early.
  const half = Math.trunc(shift / 2);
  const value = Number(quotient) * 2 ** -half * 2 ** -(shift - half);
  return num < 0n ? -value : value;
}

/**
 * Exact even Bernoulli numbers [B_2, B_4, ..., B_{2*count}] by the
 * Akiyama-Tanigawa algorithm over BigInt rationals.
 *
 * The algorithm builds a triangular table T where:
 *   T[0][k] = 1 / (k + 1)
 *   T[n][k] = (k + 1) * (T[n-1][k] - T[n-1][k+1])
 * and B_n = T[n][0]. Float64 arithmetic loses all accuracy here from about
 * B_16 on (the table differences cancel catastrophically), so the table is
 * kept exact.
 *
 * Only even-indexed values are returned: odd-indexed Bernoulli numbers
 * beyond B_1 are zero, and the tan/cot/tanh series use only B_{2n}, n >= 1.
 */
function exactBernoulliNumbers(count: number): Rational[] {
  if (count <= 0) return [];

  // Row n of the table yields B_n, so B_{2*count} needs 2*count + 1 entries.
  const totalRows = 2 * count + 1;
  const row: Rational[] = Array.from({ length: totalRows }, (_, k) =>
    makeRational(1n, BigInt(k + 1)),
  );

  const evenBernoulli: Rational[] = [];
  for (let n = 1; n <= 2 * count; n++) {
    const rowLength = totalRows - n;
    for (let k = 0; k < rowLength; k++) {
      const a = row[k] as Rational;
      const b = row[k + 1] as Rational;
      // (k + 1) * (a - b)
      row[k] = makeRational(BigInt(k + 1) * (a.num * b.den - b.num * a.den), a.den * b.den);
    }
    // row[0] is now B_n.
    if (n % 2 === 0) {
      evenBernoulli.push(row[0] as Rational);
    }
  }

  return evenBernoulli;
}

/**
 * Even Bernoulli numbers [B_2, ..., B_{2*count}] as doubles, each the
 * correctly rounded value of the exact rational.
 */
function bernoulliNumbers(count: number): number[] {
  return exactBernoulliNumbers(count).map(rationalToNumber);
}

/**
 * The coefficient 2^{2n} * (2^{2n} - 1) * B_{2n} / (2n)! (tan/tanh) or
 * 2^{2n} * B_{2n} / (2n)! (cot), computed exactly and rounded once to a
 * double. The series-specific (-1)^k factor is applied by the caller.
 */
function bernoulliSeriesCoefficient(b2n: Rational, n: number, withTangentFactor: boolean): number {
  const fourToN = 4n ** BigInt(n);
  const scale = withTangentFactor ? fourToN * (fourToN - 1n) : fourToN;
  return rationalToNumber(makeRational(scale * b2n.num, b2n.den * bigFactorial(2 * n)));
}

/**
 * Tangent series: tan(x) = x + x^3/3 + 2x^5/15 + 17x^7/315 + ...
 *
 * The general term formula is:
 *   tan(x) = Σ_{n=1}^{∞} (-1)^{n-1} * 2^{2n} * (2^{2n} - 1) * B_{2n} / (2n)! * x^{2n-1}
 *
 * where B_{2n} are the Bernoulli numbers.  Note that (-1)^{n-1} * B_{2n} is
 * always positive because B_{2n} has sign (-1)^{n+1} for n >= 1:
 *   B_2 = 1/6  (positive, n=1: (-1)^0 * 1/6 > 0)
 *   B_4 = -1/30 (negative, n=2: (-1)^1 * (-1/30) > 0)
 * So the coefficients are always positive.
 */
function getTangentSeries(variable: string, terms: number): SeriesResult {
  const seriesTerms: ExpressionNode[] = [];
  const x = createSymbolNode(variable);

  // Exact even Bernoulli numbers: B_2, B_4, ..., B_{2*terms}
  const evenB = exactBernoulliNumbers(terms);

  for (let n = 1; n <= terms; n++) {
    // n-th term uses B_{2n} (1-indexed: evenB[n-1])
    const b2n = evenB[n - 1];
    if (b2n === undefined) continue;
    const power = 2 * n - 1; // x^1, x^3, x^5, ...

    // coefficient = (-1)^{n-1} * 2^{2n} * (2^{2n} - 1) * B_{2n} / (2n)!
    const sign = n % 2 === 1 ? 1 : -1;
    const coefficient = sign * bernoulliSeriesCoefficient(b2n, n, true);

    if (coefficient === 0) continue;

    const term = createOperatorNode('*', 'multiply', [
      createConstantNode(coefficient),
      createOperatorNode('^', 'pow', [x, createConstantNode(power)]),
    ]);

    seriesTerms.push(simplify(term));
  }

  let polynomial: ExpressionNode = seriesTerms[0] ?? createConstantNode(0);
  for (let i = 1; i < seriesTerms.length; i++) {
    const term = seriesTerms[i];
    if (term) {
      polynomial = createOperatorNode('+', 'add', [polynomial, term]);
    }
  }

  return {
    terms: seriesTerms,
    polynomial: simplify(polynomial),
    radiusOfConvergence: Math.PI / 2,
    latex: generateSeriesLatex(seriesTerms, variable, 0),
  };
}

/**
 * Secant series: sec(x) = 1 + x^2/2 + 5x^4/24 + 61x^6/720 + ...
 *
 * The general term formula uses Euler numbers E_{2n}:
 *   sec(x) = Σ_{n=0}^{∞} (-1)^n * E_{2n} / (2n)! * x^{2n}
 *
 * Euler numbers can be computed from Bernoulli numbers and powers of 2
 * via the secant coefficients. We use the recurrence relation for Euler
 * numbers directly:
 *   E_0 = 1
 *   E_{2n} = -Σ_{k=0}^{n-1} C(2n, 2k) * E_{2k}
 *
 * All secant coefficients are positive since the (-1)^n cancels the sign
 * of E_{2n}.
 */
function getSecantSeries(variable: string, terms: number): SeriesResult {
  const seriesTerms: ExpressionNode[] = [];
  const x = createSymbolNode(variable);

  // Compute Euler numbers E_0, E_2, ..., E_{2*(terms-1)} via recurrence
  const euler = eulerNumbers(terms);

  for (let n = 0; n < terms; n++) {
    const e2n = euler[n];
    if (e2n === undefined) continue;
    const power = 2 * n;

    // coefficient = (-1)^n * E_{2n} / (2n)!, rounded once from the exact rational
    const sign = n % 2 === 0 ? 1n : -1n;
    const coefficient = rationalToNumber(makeRational(sign * e2n, bigFactorial(power)));

    if (coefficient === 0) continue;

    const term =
      power === 0
        ? createConstantNode(coefficient)
        : createOperatorNode('*', 'multiply', [
            createConstantNode(coefficient),
            createOperatorNode('^', 'pow', [x, createConstantNode(power)]),
          ]);

    seriesTerms.push(simplify(term));
  }

  let polynomial: ExpressionNode = seriesTerms[0] ?? createConstantNode(0);
  for (let i = 1; i < seriesTerms.length; i++) {
    const term = seriesTerms[i];
    if (term) {
      polynomial = createOperatorNode('+', 'add', [polynomial, term]);
    }
  }

  return {
    terms: seriesTerms,
    polynomial: simplify(polynomial),
    radiusOfConvergence: Math.PI / 2,
    latex: generateSeriesLatex(seriesTerms, variable, 0),
  };
}

/**
 * Compute Euler numbers E_0, E_2, ..., E_{2*(count-1)} using the recurrence:
 *   E_0 = 1
 *   E_{2n} = -Σ_{k=0}^{n-1} C(2n, 2k) * E_{2k}
 *
 * The sum is kept in exact BigInt arithmetic: the alternating sum cancels terms far larger
 * than 2^53 (E_22 alone is about 6.9e16), so float64 would lose digits.
 *
 * @param count - Number of Euler numbers to compute
 * @returns Array [E_0, E_2, E_4, ...]
 */
function eulerNumbers(count: number): bigint[] {
  if (count <= 0) return [];

  const result: bigint[] = [1n]; // E_0 = 1

  for (let n = 1; n < count; n++) {
    let sum = 0n;
    for (let k = 0; k < n; k++) {
      sum += binomialCoefficient(2 * n, 2 * k) * (result[k] ?? 0n);
    }
    result.push(-sum);
  }

  return result;
}

/**
 * Exact binomial coefficient C(n, k) = n! / (k! * (n-k)!) by the
 * multiplicative formula; every intermediate quotient is an integer.
 */
function binomialCoefficient(n: number, k: number): bigint {
  if (k < 0 || k > n) return 0n;
  // Leverage symmetry: C(n,k) = C(n,n-k)
  const r = Math.min(k, n - k);

  let result = 1n;
  for (let i = 0; i < r; i++) {
    result = (result * BigInt(n - i)) / BigInt(i + 1);
  }
  return result;
}

/**
 * Cotangent series: cot(x) = 1/x - x/3 - x^3/45 - 2x^5/945 - ...
 *
 * The general term formula is:
 *   cot(x) = 1/x + Σ_{n=1}^{∞} (-1)^n * 2^{2n} * B_{2n} / (2n)! * x^{2n-1}
 *
 * where B_{2n} are the Bernoulli numbers.
 *
 * Note: cot(x) has a pole at x=0 (the 1/x term). We include the 1/x
 * leading term and then the regular part of the Laurent series.
 */
function getCotangentSeries(variable: string, terms: number): SeriesResult {
  const seriesTerms: ExpressionNode[] = [];
  const x = createSymbolNode(variable);

  // Leading term: 1/x
  const leadingTerm = createOperatorNode('/', 'divide', [createConstantNode(1), x]);
  seriesTerms.push(simplify(leadingTerm));

  // Remaining terms use Bernoulli numbers
  const effectiveTerms = Math.max(terms - 1, 0);
  if (effectiveTerms > 0) {
    const evenB = exactBernoulliNumbers(effectiveTerms);

    for (let n = 1; n <= effectiveTerms; n++) {
      const b2n = evenB[n - 1];
      if (b2n === undefined) continue;
      const power = 2 * n - 1;

      // coefficient = (-1)^n * 2^{2n} * B_{2n} / (2n)!
      const sign = n % 2 === 0 ? 1 : -1;
      const coefficient = sign * bernoulliSeriesCoefficient(b2n, n, false);

      if (coefficient === 0) continue;

      const term =
        power === 1
          ? createOperatorNode('*', 'multiply', [createConstantNode(coefficient), x])
          : createOperatorNode('*', 'multiply', [
              createConstantNode(coefficient),
              createOperatorNode('^', 'pow', [x, createConstantNode(power)]),
            ]);

      seriesTerms.push(simplify(term));
    }
  }

  let polynomial: ExpressionNode = seriesTerms[0] ?? createConstantNode(0);
  for (let i = 1; i < seriesTerms.length; i++) {
    const term = seriesTerms[i];
    if (term) {
      polynomial = createOperatorNode('+', 'add', [polynomial, term]);
    }
  }

  return {
    terms: seriesTerms,
    polynomial: simplify(polynomial),
    radiusOfConvergence: Math.PI,
    latex: generateSeriesLatex(seriesTerms, variable, 0),
  };
}

/**
 * Hyperbolic tangent series: tanh(x) = x - x^3/3 + 2x^5/15 - 17x^7/315 + ...
 *
 * The general term formula is:
 *   tanh(x) = Σ_{n=1}^{∞} 2^{2n} * (2^{2n} - 1) * B_{2n} / (2n)! * x^{2n-1}
 *
 * This is similar to the tangent series but without the (-1)^{n-1} factor,
 * and with alternating signs coming purely from the Bernoulli numbers.
 */
function getTanhSeries(variable: string, terms: number): SeriesResult {
  const seriesTerms: ExpressionNode[] = [];
  const x = createSymbolNode(variable);

  const evenB = exactBernoulliNumbers(terms);

  for (let n = 1; n <= terms; n++) {
    const b2n = evenB[n - 1];
    if (b2n === undefined) continue;
    const power = 2 * n - 1;

    // coefficient = 2^{2n} * (2^{2n} - 1) * B_{2n} / (2n)!
    const coefficient = bernoulliSeriesCoefficient(b2n, n, true);

    if (coefficient === 0) continue;

    const term = createOperatorNode('*', 'multiply', [
      createConstantNode(coefficient),
      createOperatorNode('^', 'pow', [x, createConstantNode(power)]),
    ]);

    seriesTerms.push(simplify(term));
  }

  let polynomial: ExpressionNode = seriesTerms[0] ?? createConstantNode(0);
  for (let i = 1; i < seriesTerms.length; i++) {
    const term = seriesTerms[i];
    if (term) {
      polynomial = createOperatorNode('+', 'add', [polynomial, term]);
    }
  }

  return {
    terms: seriesTerms,
    polynomial: simplify(polynomial),
    radiusOfConvergence: Math.PI / 2,
    latex: generateSeriesLatex(seriesTerms, variable, 0),
  };
}

/**
 * Hyperbolic sine series: sinh(x) = x + x^3/3! + x^5/5! + x^7/7! + ...
 */
function getSinhSeries(variable: string, terms: number): SeriesResult {
  const seriesTerms: ExpressionNode[] = [];
  const x = createSymbolNode(variable);

  for (let n = 0; n < terms; n++) {
    const power = 2 * n + 1;
    const factorial = computeFactorial(power);
    const coefficient = 1 / factorial;

    const term = createOperatorNode('*', 'multiply', [
      createConstantNode(coefficient),
      createOperatorNode('^', 'pow', [x, createConstantNode(power)]),
    ]);

    seriesTerms.push(simplify(term));
  }

  let polynomial: ExpressionNode = seriesTerms[0] ?? createConstantNode(0);
  for (let i = 1; i < seriesTerms.length; i++) {
    const term = seriesTerms[i];
    if (term) {
      polynomial = createOperatorNode('+', 'add', [polynomial, term]);
    }
  }

  return {
    terms: seriesTerms,
    polynomial: simplify(polynomial),
    radiusOfConvergence: Infinity,
    latex: generateSeriesLatex(seriesTerms, variable, 0),
  };
}

/**
 * Hyperbolic cosine series: cosh(x) = 1 + x^2/2! + x^4/4! + x^6/6! + ...
 */
function getCoshSeries(variable: string, terms: number): SeriesResult {
  const seriesTerms: ExpressionNode[] = [];
  const x = createSymbolNode(variable);

  for (let n = 0; n < terms; n++) {
    const power = 2 * n;
    const factorial = computeFactorial(power);
    const coefficient = 1 / factorial;

    const term =
      power === 0
        ? createConstantNode(coefficient)
        : createOperatorNode('*', 'multiply', [
            createConstantNode(coefficient),
            createOperatorNode('^', 'pow', [x, createConstantNode(power)]),
          ]);

    seriesTerms.push(simplify(term));
  }

  let polynomial: ExpressionNode = seriesTerms[0] ?? createConstantNode(0);
  for (let i = 1; i < seriesTerms.length; i++) {
    const term = seriesTerms[i];
    if (term) {
      polynomial = createOperatorNode('+', 'add', [polynomial, term]);
    }
  }

  return {
    terms: seriesTerms,
    polynomial: simplify(polynomial),
    radiusOfConvergence: Infinity,
    latex: generateSeriesLatex(seriesTerms, variable, 0),
  };
}

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

/**
 * Taylor coefficients [c_0, ..., c_{count-1}] of `expr` around `center`,
 * where c_n = f^(n)(center) / n!.
 *
 * Truncated power-series (jet) arithmetic computes them in O(count^2) per
 * node with no symbolic growth. Nodes it does not model (floor, factorial,
 * Si, a variable-free `%`, ...) fall back to repeated symbolic
 * differentiation, simplified at every step.
 *
 * @throws SeriesError when a coefficient is not finite, i.e. the expression
 *   is not analytic at the centre (log(x) at 0, 1/x at 0).
 */
function taylorCoefficients(
  expr: ExpressionNode,
  variable: string,
  center: number,
  count: number,
): number[] {
  if (count <= 0) return [];

  let coefficients: number[];
  try {
    coefficients = jetOf(expr, { variable, center, size: count });
  } catch (error) {
    if (!(error instanceof UnsupportedJetError)) throw error;
    coefficients = differentiationCoefficients(expr, variable, center, count);
  }

  coefficients.forEach((value, n) => {
    if (!Number.isFinite(value)) {
      throw new SeriesError(
        `Not analytic at ${variable} = ${center}: Taylor coefficient c_${n} = ${value}`,
      );
    }
  });
  return coefficients;
}

/** c_n = f^(n)(a) / n! by repeated symbolic differentiation. */
function differentiationCoefficients(
  expr: ExpressionNode,
  variable: string,
  center: number,
  count: number,
): number[] {
  const coefficients: number[] = [];
  let derivative = expr;
  for (let n = 0; n < count; n++) {
    const value = evaluateAtPoint(derivative, variable, center) / computeFactorial(n);
    coefficients.push(value);
    // A non-finite coefficient ends the expansion; taylorCoefficients reports it.
    if (!Number.isFinite(value)) break;
    if (n < count - 1) {
      derivative = differentiateSimplified(derivative, variable);
    }
  }
  return coefficients;
}

/** Signals a node the jet arithmetic does not model; triggers the fallback. */
class UnsupportedJetError extends Error {
  override readonly name = 'UnsupportedJetError';
}

interface JetContext {
  readonly variable: string;
  readonly center: number;
  /** Number of coefficients carried (truncation order + 1). */
  readonly size: number;
}

/** Taylor coefficients of a sub-expression, truncated to `ctx.size` entries. */
type Jet = number[];

function constantJet(value: number, size: number): Jet {
  const jet = new Array<number>(size).fill(0);
  jet[0] = value;
  return jet;
}

function at(jet: Jet, k: number): number {
  return jet[k] ?? 0;
}

function isConstantJet(jet: Jet): boolean {
  return jet.every((value, k) => k === 0 || value === 0);
}

function jetOf(node: ExpressionNode, ctx: JetContext): Jet {
  const { size } = ctx;

  if (isConstantNode(node)) {
    const { value } = node;
    if (typeof value === 'number') return constantJet(value, size);
    if (typeof value === 'bigint') return constantJet(Number(value), size);
    throw new UnsupportedJetError('non-numeric constant');
  }

  if (isSymbolNode(node)) {
    if (node.name === ctx.variable) {
      const jet = constantJet(ctx.center, size);
      if (size > 1) jet[1] = 1;
      return jet;
    }
    // Named constants (pi, e, ...) resolve through the evaluator; free
    // parameters do not, and the symbolic fallback reports them.
    const result = evaluate(node, { variables: {}, mode: 'approximate' });
    if (result.success && typeof result.value === 'number') {
      return constantJet(result.value, size);
    }
    throw new UnsupportedJetError(`free symbol ${node.name}`);
  }

  if (isUnaryOperatorNode(node)) {
    const inner = jetOf(node.args[0], ctx);
    return node.op === '-' ? inner.map((value) => -value) : inner;
  }

  if (isOperatorNode(node)) {
    const left = jetOf(node.args[0], ctx);
    const right = jetOf(node.args[1], ctx);
    switch (node.op) {
      case '+':
        return left.map((value, k) => value + at(right, k));
      case '-':
        return left.map((value, k) => value - at(right, k));
      case '*':
        return jetMultiply(left, right);
      case '/':
        return jetDivide(left, right);
      case '^':
        return jetPower(left, right);
      default:
        throw new UnsupportedJetError(`operator ${node.op}`);
    }
  }

  if (isFunctionNode(node)) {
    // Multi-argument forms (log(x, b)) are left to the symbolic fallback.
    const [argument, extra] = node.args;
    if (argument === undefined || extra !== undefined) {
      throw new UnsupportedJetError(`${node.fn} arity`);
    }
    const u = jetOf(argument, ctx);
    switch (node.fn) {
      case 'exp':
        return jetExp(u);
      case 'log':
      case 'ln':
        return jetLog(u);
      case 'log10':
        return jetLog(u).map((value) => value / Math.LN10);
      case 'log2':
        return jetLog(u).map((value) => value / Math.LN2);
      case 'sqrt':
        return jetRealPower(u, 0.5, Math.sqrt(at(u, 0)));
      case 'cbrt':
        return jetRealPower(u, 1 / 3, Math.cbrt(at(u, 0)));
      case 'sin':
        return jetSinCos(u, false).sin;
      case 'cos':
        return jetSinCos(u, false).cos;
      case 'tan': {
        const { sin, cos } = jetSinCos(u, false);
        return jetDivide(sin, cos);
      }
      case 'sec':
        return jetDivide(constantJet(1, size), jetSinCos(u, false).cos);
      case 'csc':
        return jetDivide(constantJet(1, size), jetSinCos(u, false).sin);
      case 'cot': {
        const { sin, cos } = jetSinCos(u, false);
        return jetDivide(cos, sin);
      }
      case 'sinh':
        return jetSinCos(u, true).sin;
      case 'cosh':
        return jetSinCos(u, true).cos;
      case 'tanh': {
        const { sin, cos } = jetSinCos(u, true);
        return jetDivide(sin, cos);
      }
      case 'atan':
        // atan(u)' = u' / (1 + u^2)
        return jetIntegrate(
          Math.atan(at(u, 0)),
          jetDivide(jetDerivative(u), jetAdd(constantJet(1, size), jetMultiply(u, u))),
        );
      case 'asin':
        // asin(u)' = u' / sqrt(1 - u^2)
        return jetIntegrate(Math.asin(at(u, 0)), jetDivide(jetDerivative(u), sqrtOneMinusSq(u)));
      case 'acos':
        // acos(u)' = -u' / sqrt(1 - u^2)
        return jetIntegrate(
          Math.acos(at(u, 0)),
          jetDivide(jetDerivative(u), sqrtOneMinusSq(u)).map((value) => -value),
        );
      case 'abs': {
        const u0 = at(u, 0);
        if (u0 === 0) throw new UnsupportedJetError('abs at a zero of its argument');
        return u0 > 0 ? u : u.map((value) => -value);
      }
      default:
        throw new UnsupportedJetError(`function ${node.fn}`);
    }
  }

  throw new UnsupportedJetError(`node type ${node.type}`);
}

function jetAdd(a: Jet, b: Jet): Jet {
  return a.map((value, k) => value + at(b, k));
}

function jetMultiply(a: Jet, b: Jet): Jet {
  return a.map((_, k) => {
    let sum = 0;
    for (let j = 0; j <= k; j++) sum += at(a, j) * at(b, k - j);
    return sum;
  });
}

/** c = a / b: c_k = (a_k - Σ_{j=1..k} b_j c_{k-j}) / b_0. */
function jetDivide(a: Jet, b: Jet): Jet {
  const b0 = at(b, 0);
  const c: Jet = [];
  for (let k = 0; k < a.length; k++) {
    let sum = at(a, k);
    for (let j = 1; j <= k; j++) sum -= at(b, j) * at(c, k - j);
    // b_0 = 0 yields ±∞/NaN, which taylorCoefficients reports as non-analytic.
    c.push(sum / b0);
  }
  return c;
}

/** e = exp(u): k e_k = Σ_{j=1..k} j u_j e_{k-j}. */
function jetExp(u: Jet): Jet {
  const e: Jet = [Math.exp(at(u, 0))];
  for (let k = 1; k < u.length; k++) {
    let sum = 0;
    for (let j = 1; j <= k; j++) sum += j * at(u, j) * at(e, k - j);
    e.push(sum / k);
  }
  return e;
}

/** l = log(u): l_k = (u_k - (1/k) Σ_{j=1..k-1} j l_j u_{k-j}) / u_0. */
function jetLog(u: Jet): Jet {
  const u0 = at(u, 0);
  // log of a non-positive u_0 is -∞ or NaN: not analytic over the reals.
  const l: Jet = [Math.log(u0)];
  for (let k = 1; k < u.length; k++) {
    let sum = 0;
    for (let j = 1; j < k; j++) sum += j * at(l, j) * at(u, k - j);
    l.push((at(u, k) - sum / k) / u0);
  }
  return l;
}

/**
 * v = u^p for real p with u_0 != 0, given v_0:
 * v_k = (1 / (k u_0)) Σ_{j=1..k} ((p + 1) j - k) u_j v_{k-j}.
 */
function jetRealPower(u: Jet, p: number, v0: number): Jet {
  const u0 = at(u, 0);
  const v: Jet = [v0];
  for (let k = 1; k < u.length; k++) {
    let sum = 0;
    for (let j = 1; j <= k; j++) sum += ((p + 1) * j - k) * at(u, j) * at(v, k - j);
    // u_0 = 0 yields ±∞/NaN: a branch point, reported as non-analytic.
    v.push(sum / (k * u0));
  }
  return v;
}

function jetPower(base: Jet, exponent: Jet): Jet {
  if (!isConstantJet(exponent)) {
    // a^b = exp(b log a)
    return jetExp(jetMultiply(exponent, jetLog(base)));
  }
  const p = at(exponent, 0);
  if (Number.isInteger(p) && p >= 0) {
    // Exact exponentiation by squaring; valid even where base_0 = 0.
    let result = constantJet(1, base.length);
    let b = base;
    let e = p;
    while (e > 0) {
      if (e % 2 === 1) result = jetMultiply(result, b);
      e = Math.floor(e / 2);
      if (e > 0) b = jetMultiply(b, b);
    }
    return result;
  }
  return jetRealPower(base, p, at(base, 0) ** p);
}

/**
 * (sin u, cos u), or (sinh u, cosh u) when `hyperbolic`:
 * k s_k = Σ j u_j c_{k-j},  k c_k = ∓ Σ j u_j s_{k-j}.
 */
function jetSinCos(u: Jet, hyperbolic: boolean): { sin: Jet; cos: Jet } {
  const u0 = at(u, 0);
  const sin: Jet = [hyperbolic ? Math.sinh(u0) : Math.sin(u0)];
  const cos: Jet = [hyperbolic ? Math.cosh(u0) : Math.cos(u0)];
  const cosSign = hyperbolic ? 1 : -1;
  for (let k = 1; k < u.length; k++) {
    let sinSum = 0;
    let cosSum = 0;
    for (let j = 1; j <= k; j++) {
      sinSum += j * at(u, j) * at(cos, k - j);
      cosSum += j * at(u, j) * at(sin, k - j);
    }
    sin.push(sinSum / k);
    cos.push((cosSign * cosSum) / k);
  }
  return { sin, cos };
}

/** Coefficients of du/dt, padded with 0 to the same length. */
function jetDerivative(u: Jet): Jet {
  return u.map((_, k) => (k + 1) * at(u, k + 1));
}

/** Antiderivative with constant term c0: F_k = f_{k-1} / k. */
function jetIntegrate(c0: number, f: Jet): Jet {
  return f.map((_, k) => (k === 0 ? c0 : at(f, k - 1) / k));
}

/** sqrt(1 - u^2), the shared factor of the asin/acos derivatives. */
function sqrtOneMinusSq(u: Jet): Jet {
  const w = jetMultiply(u, u).map((value, k) => (k === 0 ? 1 : 0) - value);
  return jetRealPower(w, 0.5, Math.sqrt(at(w, 0)));
}

/**
 * Evaluate expression at a specific point
 */
function evaluateAtPoint(expr: ExpressionNode, variable: string, point: number): number {
  const substituted = substitute(expr, variable, point);

  try {
    const simplified = simplify(substituted);
    if (isConstantNode(simplified)) {
      const val = simplified.value;
      if (typeof val === 'number') return val;
    }
  } catch {
    // simplify() rejects some constant expressions (e.g. a division by
    // zero); the numerical evaluator below still reports them as ±∞/NaN.
  }

  // Fallback: use numerical evaluator for cases where simplify
  // doesn't reduce function calls (e.g. sin(π/2) → 1)
  const result = evaluate(substituted, { variables: {}, mode: 'approximate' });
  if (result.success && typeof result.value === 'number') {
    return result.value;
  }

  throw new SeriesError(
    `Cannot evaluate expression at ${variable} = ${point}`,
    result.success ? undefined : result.error,
  );
}

/**
 * Differentiate and simplify in one step. Simplifying between successive
 * derivatives keeps the tree size polynomial in the order instead of
 * roughly doubling it with every quotient/product-rule application.
 */
function differentiateSimplified(expr: ExpressionNode, variable: string): ExpressionNode {
  const derivative = differentiate(expr, variable);
  try {
    return simplify(derivative);
  } catch {
    return derivative;
  }
}

/**
 * Compute factorial with memoization.
 *
 * Results are cached in a module-level Map so repeated calls for the same n
 * (which occur frequently during series expansion coefficient computation)
 * pay only a single Map lookup after the first evaluation.
 */
function computeFactorial(n: number): number {
  if (n < 0) throw new Error('Factorial of negative number');
  const cached = FACTORIAL_CACHE.get(n);
  if (cached !== undefined) return cached;
  let result = 1;
  for (let i = 2; i <= n; i++) result *= i;
  FACTORIAL_CACHE.set(n, result);
  return result;
}

/**
 * Compute Lagrange remainder term
 *
 * R_n(x) = f^(n+1)(ξ) / (n+1)! * (x - a)^(n+1)
 * where ξ is between a and x
 */
function computeRemainderTerm(
  expr: ExpressionNode,
  variable: string,
  center: number,
  n: number,
): ExpressionNode {
  // Compute (n+1)th derivative symbolically
  let derivative = expr;
  for (let i = 0; i <= n; i++) {
    derivative = differentiateSimplified(derivative, variable);
  }

  // Build (x - a)^(n+1)
  const xMinusA =
    center === 0
      ? createSymbolNode(variable)
      : createOperatorNode('-', 'subtract', [
          createSymbolNode(variable),
          createConstantNode(center),
        ]);

  const power = createOperatorNode('^', 'pow', [xMinusA, createConstantNode(n + 1)]);

  // Build coefficient: 1 / (n+1)!
  const factorial = computeFactorial(n + 1);
  const coefficient = createConstantNode(1 / factorial);

  // Build: f^(n+1)(ξ) / (n+1)! * (x - a)^(n+1)
  // Note: ξ is represented symbolically
  const xi = createSymbolNode('ξ');
  const derivativeAtXi = substitute(derivative, variable, xi);

  const term = createOperatorNode('*', 'multiply', [
    createOperatorNode('*', 'multiply', [coefficient, derivativeAtXi]),
    power,
  ]);

  return simplify(term);
}

/**
 * Estimate radius of convergence
 *
 * For power series, uses ratio test when possible.
 * Returns Infinity if series converges everywhere.
 */
function estimateRadiusOfConvergence(
  expr: ExpressionNode,
  variable: string,
  center: number,
): number | undefined {
  // Check for known functions with known convergence
  if (isFunctionNode(expr)) {
    const arg = expr.args[0];
    if (!arg) return undefined;

    // For f(g(x)), if g(x) = x and center = 0, use known values
    if (isSymbolNode(arg) && arg.name === variable && center === 0) {
      switch (expr.fn) {
        case 'sin':
        case 'cos':
        case 'exp':
        case 'sinh':
        case 'cosh':
          return Infinity;
        case 'ln':
        case 'log':
          return 1; // for ln(1+x)
        case 'tan':
        case 'sec':
        case 'tanh':
          return Math.PI / 2;
        case 'cot':
          return Math.PI;
        default:
          return undefined;
      }
    }
  }

  // For general expressions, would need ratio test implementation
  return undefined;
}

// ============================================================================
// AST-TO-LATEX SERIALIZATION
// ============================================================================

/**
 * Operator precedence levels for parenthesization decisions.
 * Higher numbers bind more tightly.
 */
const PRECEDENCE: Record<string, number> = {
  '+': 10,
  '-': 10,
  '*': 20,
  '/': 20,
  '%': 20,
  '^': 30,
};

/**
 * Return the precedence of an OperatorNode's operator symbol.
 */
function operatorPrecedence(op: string): number {
  return PRECEDENCE[op] ?? 0;
}

/**
 * Format a numeric constant as a LaTeX string.
 * - Integers and simple fractions are displayed cleanly.
 * - Negative numbers are wrapped in braces to prevent ambiguity in
 *   exponents and fraction numerators.
 * - Floating-point values are rounded to 10 significant digits to
 *   eliminate accumulation noise from floating-point arithmetic.
 */
function formatConstantLatex(value: number | bigint | string): string {
  if (typeof value === 'bigint') {
    return value.toString();
  }
  if (typeof value === 'string') {
    return value;
  }

  // Handle special IEEE 754 values
  if (Number.isNaN(value)) {
    return '\\text{NaN}';
  }
  if (!Number.isFinite(value)) {
    return value > 0 ? '\\infty' : '-\\infty';
  }

  // Round to 10 significant figures to eliminate floating-point noise
  const rounded = parseFloat(value.toPrecision(10));

  // Detect integer values (within tolerance)
  if (Math.abs(rounded - Math.round(rounded)) < 1e-9) {
    return Math.round(rounded).toString();
  }

  // Detect simple fractions p/q with q <= 10000 using the continued-fraction
  // convergents of |value|, which are its best rational approximations.
  const sign = rounded < 0 ? -1 : 1;
  const absVal = Math.abs(rounded);
  let [pPrev, p] = [1, Math.floor(absVal)];
  let [qPrev, q] = [0, 1];
  let remainder = absVal - Math.floor(absVal);
  for (let step = 0; step < 40; step++) {
    if (p > 0 && Math.abs(p / q - absVal) < 1e-9) {
      const num = sign * p;
      if (q === 1) return num.toString();
      return `\\frac{${num}}{${q}}`;
    }
    if (remainder < 1e-12) break;
    const inverse = 1 / remainder;
    const term = Math.floor(inverse);
    const nextQ = term * q + qPrev;
    if (nextQ > 10000) break;
    [pPrev, p] = [p, term * p + pPrev];
    [qPrev, q] = [q, nextQ];
    remainder = inverse - term;
  }

  // Fallback: use toPrecision with up to 6 digits
  return parseFloat(value.toPrecision(6)).toString();
}

/**
 * Convert a MathFunction name to its LaTeX command.
 */
function functionToLatex(fn: string): string {
  const latexCommands: Record<string, string> = {
    sin: '\\sin',
    cos: '\\cos',
    tan: '\\tan',
    sec: '\\sec',
    csc: '\\csc',
    cot: '\\cot',
    asin: '\\arcsin',
    acos: '\\arccos',
    atan: '\\arctan',
    sinh: '\\sinh',
    cosh: '\\cosh',
    tanh: '\\tanh',
    exp: '\\exp',
    ln: '\\ln',
    log: '\\log',
    log10: '\\log_{10}',
    log2: '\\log_{2}',
    sqrt: '\\sqrt',
    cbrt: '\\sqrt[3]',
    abs: '\\left|', // handled specially below
    ceil: '\\lceil', // handled specially below
    floor: '\\lfloor', // handled specially below
    erf: '\\operatorname{erf}',
    Si: '\\operatorname{Si}',
    Ci: '\\operatorname{Ci}',
    li: '\\operatorname{li}',
  };
  return latexCommands[fn] ?? `\\operatorname{${fn}}`;
}

/**
 * Recursively convert an ExpressionNode to a LaTeX string.
 *
 * @param node - The AST node to serialize.
 * @param parentPrecedence - Precedence of the enclosing operator, used to
 *   decide whether this subexpression needs to be parenthesized.
 * @param isRightChild - True when this node is the right-hand operand of a
 *   non-commutative operator (subtraction, division, exponentiation), which
 *   requires parenthesization at equal precedence.
 */
function nodeToLatex(node: ExpressionNode, parentPrecedence = 0, isRightChild = false): string {
  return visit<string>(node, {
    visitConstant(n: ConstantNode): string {
      return formatConstantLatex(n.value);
    },

    visitSymbol(n): string {
      return n.name;
    },

    visitUnaryOperator(n: UnaryOperatorNode): string {
      const operand = nodeToLatex(n.args[0], 25);
      if (n.op === '-') {
        // Wrap in parens when nested inside something that binds tighter
        // than addition/subtraction to avoid ambiguity.
        const result = `-${operand}`;
        return parentPrecedence > 10 ? `\\left(${result}\\right)` : result;
      }
      return operand;
    },

    visitOperator(n: OperatorNode): string {
      const prec = operatorPrecedence(n.op);
      const [left, right] = n.args;

      // Division: render as \frac{numerator}{denominator}
      if (n.op === '/') {
        // \frac{...}{...} never needs outer parentheses because its
        // horizontal bar is an implicit grouping.
        const num = nodeToLatex(left, 0, false);
        const den = nodeToLatex(right, 0, false);
        const frac = `\\frac{${num}}{${den}}`;
        return parentPrecedence > 20 ? `\\left(${frac}\\right)` : frac;
      }

      // Exponentiation: render as {base}^{exponent}
      if (n.op === '^') {
        // The base must be parenthesized when it is itself a binary
        // operation (including another power) or a unary minus.
        const baseNeedsParens = isOperatorNode(left) || isUnaryOperatorNode(left);
        const baseStr = baseNeedsParens
          ? `\\left(${nodeToLatex(left, 0, false)}\\right)`
          : nodeToLatex(left, 30, false);
        // The exponent is always braced in LaTeX so no extra parens needed.
        const expStr = nodeToLatex(right, 0, false);
        const power = `${baseStr}^{${expStr}}`;
        // Exponentiation right-associative; still parenthesize if embedded
        // as right child of another ^ or as child of * / etc.
        return parentPrecedence > 30 ? `\\left(${power}\\right)` : power;
      }

      // Addition and subtraction
      if (n.op === '+' || n.op === '-') {
        const leftStr = nodeToLatex(left, prec, false);
        // The right operand of '-' only needs parens if it itself is an
        // additive expression (otherwise '-' already groups it correctly).
        let rightStr: string;
        if (n.op === '-') {
          const needsParens = isOperatorNode(right) && (right.op === '+' || right.op === '-');
          rightStr = needsParens
            ? `\\left(${nodeToLatex(right, 0, false)}\\right)`
            : nodeToLatex(right, prec, true);
        } else {
          rightStr = nodeToLatex(right, prec, false);
        }

        const expr = `${leftStr} ${n.op} ${rightStr}`;
        // Wrap in parens when this additive expression appears inside a
        // higher-precedence context (*, /, ^).
        return parentPrecedence > prec ? `\\left(${expr}\\right)` : expr;
      }

      // Multiplication: use \cdot between two generic subexpressions,
      // but elide the operator when the left factor is a numeric constant
      // and the right factor is a symbol or a power thereof (e.g. 3x, 3x^2).
      if (n.op === '*') {
        const leftStr = nodeToLatex(left, prec, false);
        const rightStr = nodeToLatex(right, prec, isRightChild);

        const isLeftNumeric = isConstantNode(left);
        const isRightSymbolOrPower =
          isSymbolNode(right) ||
          (isOperatorNode(right) && right.op === '^' && isSymbolNode(right.args[0]));

        const separator = isLeftNumeric && isRightSymbolOrPower ? '' : ' \\cdot ';
        const expr = `${leftStr}${separator}${rightStr}`;
        return parentPrecedence > prec ? `\\left(${expr}\\right)` : expr;
      }

      // Modulo: render with \bmod, because a bare % starts a comment in KaTeX
      if (n.op === '%') {
        const expr = `${nodeToLatex(left, 21, false)} \\bmod ${nodeToLatex(right, 21, true)}`;
        return parentPrecedence >= 20 ? `\\left(${expr}\\right)` : expr;
      }

      // Fallback for any other operator
      const leftStr = nodeToLatex(left, prec, false);
      const rightStr = nodeToLatex(right, prec, true);
      return `${leftStr} ${n.op} ${rightStr}`;
    },

    visitFunction(n: FunctionNode): string {
      // Special rendering for functions that use delimiters instead of
      // parentheses: abs, ceil, floor.
      if (n.fn === 'abs') {
        const inner = nodeToLatex(n.args[0] ?? createConstantNode(0), 0);
        return `\\left|${inner}\\right|`;
      }
      if (n.fn === 'ceil') {
        const inner = nodeToLatex(n.args[0] ?? createConstantNode(0), 0);
        return `\\left\\lceil ${inner} \\right\\rceil`;
      }
      if (n.fn === 'floor') {
        const inner = nodeToLatex(n.args[0] ?? createConstantNode(0), 0);
        return `\\left\\lfloor ${inner} \\right\\rfloor`;
      }

      // sqrt and cbrt use \sqrt[n]{...} syntax (no outer parens needed)
      if (n.fn === 'sqrt') {
        const inner = nodeToLatex(n.args[0] ?? createConstantNode(0), 0);
        return `\\sqrt{${inner}}`;
      }
      if (n.fn === 'cbrt') {
        const inner = nodeToLatex(n.args[0] ?? createConstantNode(0), 0);
        return `\\sqrt[3]{${inner}}`;
      }

      // Standard function: \fn(arg1, arg2, ...)
      const cmd = functionToLatex(n.fn);
      const args = n.args.map((a) => nodeToLatex(a, 0)).join(', ');
      return `${cmd}\\left(${args}\\right)`;
    },

    visitRelational(n): string {
      const relationLatex: Record<string, string> = {
        '=': '=',
        '<': '<',
        '<=': '\\le',
        '>': '>',
        '>=': '\\ge',
      };
      const left = nodeToLatex(n.args[0], 0);
      const right = nodeToLatex(n.args[1], 0);
      return `${left} ${relationLatex[n.op] ?? n.op} ${right}`;
    },
  });
}

/**
 * Generate a LaTeX representation of a series from its term AST nodes.
 *
 * Terms are joined with '+' or '-' (the sign of each term is detected by
 * inspecting the leading coefficient so that we can write
 * "x - \frac{x^{3}}{6}" instead of "x + -\frac{x^{3}}{6}").
 *
 * A trailing "+ \cdots" is appended, and if the center is non-zero an
 * annotation "\\text{ around } variable = center" is added.
 */
function generateSeriesLatex(terms: ExpressionNode[], variable: string, center: number): string {
  if (terms.length === 0) {
    const centerStr = center === 0 ? '' : ` \\text{ around } ${variable} = ${center}`;
    return `0 + \\cdots${centerStr}`;
  }

  /**
   * Determine the leading numeric sign of a term node.
   * Returns -1 when the outermost structure is clearly negative
   * (a unary minus, or a multiply whose left child is a negative constant);
   * otherwise returns 1.
   */
  function leadingSign(node: ExpressionNode): -1 | 1 {
    if (isUnaryOperatorNode(node) && node.op === '-') return -1;
    if (isConstantNode(node)) {
      const v = node.value;
      return typeof v === 'number' && v < 0 ? -1 : 1;
    }
    if (isOperatorNode(node) && node.op === '*') {
      const [left] = node.args;
      if (isConstantNode(left)) {
        const v = left.value;
        return typeof v === 'number' && v < 0 ? -1 : 1;
      }
    }
    return 1;
  }

  /**
   * Negate the outermost leading factor of a node so we can render it
   * after a '-' operator without a redundant sign.
   * e.g. a term "(-1/6) * x^3" becomes "(1/6) * x^3".
   */
  function negateLeadingConstant(node: ExpressionNode): ExpressionNode {
    if (isUnaryOperatorNode(node) && node.op === '-') {
      // Strip the unary minus
      return node.args[0];
    }
    if (isConstantNode(node)) {
      const v = node.value;
      if (typeof v === 'number') return createConstantNode(-v);
    }
    if (isOperatorNode(node) && node.op === '*') {
      const [left, right] = node.args;
      if (isConstantNode(left)) {
        const v = left.value;
        if (typeof v === 'number') {
          return createOperatorNode('*', 'multiply', [createConstantNode(-v), right]);
        }
      }
    }
    // Cannot negate cleanly — return as-is (the caller will keep the '-')
    return node;
  }

  const parts: string[] = [];

  for (let i = 0; i < terms.length; i++) {
    const term = terms[i];
    if (!term) continue;

    if (i === 0) {
      // First term: render unconditionally, let its own sign appear.
      parts.push(nodeToLatex(term, 0));
    } else {
      const sign = leadingSign(term);
      if (sign === -1) {
        // Render as "- positiveVersion" so we get "- \frac{x^3}{6}"
        // instead of "+ -\frac{x^3}{6}".
        const positive = negateLeadingConstant(term);
        parts.push(`- ${nodeToLatex(positive, 0)}`);
      } else {
        parts.push(`+ ${nodeToLatex(term, 0)}`);
      }
    }
  }

  const centerStr = center === 0 ? '' : ` \\text{ around } ${variable} = ${center}`;
  return `${parts.join(' ')} + \\cdots${centerStr}`;
}

/**
 * Format numeric value for display
 */
function formatValue(value: number): string {
  if (Math.abs(value) < 1e-10) return '0';
  if (Math.abs(value - Math.round(value)) < 1e-10) {
    return Math.round(value).toString();
  }
  return value.toFixed(6);
}

/**
 * Symbolic Limit Computation Engine
 *
 * Provides comprehensive limit calculation capabilities:
 * - One-sided limits (left, right)
 * - Two-sided limits
 * - Limits at infinity
 * - Indeterminate forms (0/0, ∞/∞, 0·∞, ∞-∞, 0^0, 1^∞, ∞^0)
 * - L'Hôpital's rule application
 * - Common limit patterns (sin(x)/x, (1+1/x)^x, etc.)
 * - Series expansion for difficult limits
 *
 * All implementations follow rigorous mathematical definitions and maintain
 * numerical stability through careful evaluation strategies.
 */

import type { ExpressionNode, OperatorNode } from '../parser/ast';
import {
  assertNever,
  createConstantNode,
  createFunctionNode,
  createOperatorNode,
  createUnaryOperatorNode,
  isConstantNode,
  isFunctionNode,
  isOperatorNode,
  isSymbolNode,
  isUnaryOperatorNode,
} from '../parser/ast';
import { evaluate } from '../parser/evaluator';
import { formatTraceNumber, type TraceCollector } from '../trace/step-trace';
import { differentiate } from './differentiate';
import { maclaurinSeries, taylorSeries } from './series';
import { astEquals, simplify, substitute } from './simplify';

/**
 * Limit direction specification
 */
export type LimitDirection = 'left' | 'right' | 'both';

/**
 * Limit point specification
 */
export type LimitPoint = number | 'infinity' | '-infinity';

/**
 * Working value of the internal strategies: a number, a signed infinity, `'DNE'` (one-sided
 * limits disagree) or `'undefined'` (no conclusion). {@link toLimitResult} maps it to the public
 * {@link LimitResult} union at the module boundary.
 */
type RawLimitValue = number | 'infinity' | '-infinity' | 'undefined' | 'DNE';

/**
 * Indeterminate form types
 */
export type IndeterminateForm = '0/0' | '∞/∞' | '0·∞' | '∞-∞' | '0^0' | '1^∞' | '∞^0' | 'none';

/**
 * Limit computation method
 */
export type LimitMethod =
  | 'direct' // Direct substitution
  | 'lhopital' // L'Hôpital's rule
  | 'series' // Taylor series expansion
  | 'algebraic' // Algebraic manipulation
  | 'numerical' // Numerical approximation
  | 'pattern'; // Known limit pattern

/**
 * Configuration for limit computation
 */
export interface LimitConfig {
  /** Direction of the limit (default: 'both') */
  direction?: LimitDirection;
  /** Point at which to compute the limit */
  point: LimitPoint;
  /**
   * Relative tolerance of the numerical fallback: how closely successive
   * one-sided samples must agree to count as converged (default: 1e-6)
   */
  tolerance?: number;
  /** Maximum iterations for L'Hôpital's rule (default: 5) */
  maxLhopitalIterations?: number;
  /** Include step-by-step explanation (default: false) */
  includeSteps?: boolean;
  /**
   * Structured step tracing (opt-in). When provided, the computation emits
   * {ruleId, params, before, after} trace steps. Costs nothing when omitted.
   */
  trace?: TraceCollector;
  /** @internal Skip algebraic simplification to prevent recursion */
  _skipAlgebraic?: boolean;
}

/** Fields every {@link LimitResult} carries, whatever its kind. */
export interface LimitResultInfo {
  /** Method used to compute the limit */
  readonly method: LimitMethod;
  /** Indeterminate form encountered (if any) */
  readonly indeterminateForm?: IndeterminateForm | undefined;
  /** Step-by-step explanation */
  readonly steps?: readonly string[] | undefined;
  /** LaTeX representation of the result */
  readonly latex?: string | undefined;
}

/**
 * Result of limit computation, discriminated by `kind`:
 * - `finite`: the limit exists and equals `value`;
 * - `infinite`: the expression grows without bound with the given `sign`;
 * - `dne`: the limit does not exist because the one-sided limits disagree;
 * - `unknown`: no method reached a conclusion (failed evaluation, oscillation, no convergence).
 */
export type LimitResult = LimitResultInfo &
  (
    | { readonly kind: 'finite'; readonly value: number }
    | { readonly kind: 'infinite'; readonly sign: 1 | -1 }
    | { readonly kind: 'dne' }
    | { readonly kind: 'unknown' }
  );

/** Map an internal working value and its metadata to the public {@link LimitResult}. */
function toLimitResult(value: RawLimitValue, info: LimitResultInfo): LimitResult {
  if (typeof value === 'number') {
    return Number.isNaN(value) ? { ...info, kind: 'unknown' } : { ...info, kind: 'finite', value };
  }
  switch (value) {
    case 'infinity':
      return { ...info, kind: 'infinite', sign: 1 };
    case '-infinity':
      return { ...info, kind: 'infinite', sign: -1 };
    case 'DNE':
      return { ...info, kind: 'dne' };
    case 'undefined':
      return { ...info, kind: 'unknown' };
    default:
      return assertNever(value);
  }
}

/**
 * Compute the limit of an expression
 *
 * Implements a comprehensive limit computation strategy:
 * 1. Known pattern recognition (must precede direct substitution to avoid
 *    numerical constant-folding stealing results for patterns like (1+1/x)^x)
 * 2. Direct substitution
 * 3. Algebraic simplification
 * 4. L'Hôpital's rule for indeterminate forms
 * 5. Series expansion (Taylor/Maclaurin)
 * 6. Numerical approximation (fallback)
 *
 * @param input - Expression to compute limit of
 * @param variable - Variable approaching the limit point
 * @param config - Limit configuration
 * @returns Limit computation result
 *
 * @example
 * ```typescript
 * // lim (x→0) sin(x)/x = 1
 * const expr = parse("sin(x) / x");
 * const result = limit(expr, 'x', { point: 0 });
 * console.log(result); // { kind: 'finite', value: 1, method: 'pattern', ... }
 * ```
 */
export function limit(input: ExpressionNode, variable: string, config: LimitConfig): LimitResult {
  // w^(-c) = 1/(w^c) and a*(1/b) = a/b: a product with a negative power
  // reaches the quotient strategies. abs(u)^(2k) = abs(u^(2k)) = u^(2k) for
  // real u: that rewrite removes a corner that is not there, so L'Hôpital
  // and series expansion stay available.
  const expr = rewriteEvenAbsPowers(rewriteNegativePowers(input));
  const {
    direction = 'both',
    point,
    tolerance = 1e-6,
    maxLhopitalIterations = 5,
    includeSteps = false,
    trace,
  } = config;

  const steps: string[] = [];

  if (includeSteps) {
    steps.push(`Computing lim (${variable}→${formatPoint(point)}) of expression`);
  }

  // Announce the limit once — the internal recursion after algebraic
  // simplification (marked by _skipAlgebraic) shares the same collector
  // and must not emit a second setup step.
  if (!config._skipAlgebraic) {
    trace?.emit('limit.setup', input, expr, {
      variable,
      point: formatPoint(point),
      direction,
    });
  }

  // Step 1: Check for known patterns before direct substitution.
  // Pattern recognition must run first because some indeterminate forms
  // (e.g. (1+1/x)^x as x→∞) constant-fold numerically to a finite value
  // via simplify(), which would cause direct substitution to succeed and
  // return method: 'direct' instead of the correct method: 'pattern'.
  const patternResult = tryKnownPatterns(expr, variable, point, steps, includeSteps);
  if (patternResult.success) {
    trace?.emit('limit.pattern', expr, limitValueToNode(patternResult.value), {
      pattern: patternResult.pattern ?? '',
      value: formatValueParam(patternResult.value),
    });
    return toLimitResult(patternResult.value, {
      method: 'pattern',
      indeterminateForm: patternResult.form,
      steps: includeSteps ? steps : undefined,
    });
  }

  // floor, ceil, round and % jump, and abs has a corner: direct substitution
  // is wrong at a jump, and L'Hôpital and series expansion assume
  // differentiability. Such expressions go to one-sided numerical sampling.
  const regularity = analyzeRegularity(expr, variable, point);
  const smooth = !regularity.discontinuous && !regularity.nonSmooth;

  // Step 2: Try direct substitution
  const directResult: SubstitutionResult = regularity.discontinuous
    ? { success: false, value: 'undefined' }
    : tryDirectSubstitution(expr, variable, point, steps, includeSteps);
  if (directResult.success) {
    trace?.emit('limit.direct', expr, limitValueToNode(directResult.value), {
      value: formatValueParam(directResult.value),
    });
    return toLimitResult(directResult.value, {
      method: 'direct',
      steps: includeSteps ? steps : undefined,
    });
  }

  // Step 3: Try algebraic simplification (skip if already simplified to prevent recursion)
  if (!config._skipAlgebraic) {
    const algebraicResult = tryAlgebraicSimplification(expr, variable, point, steps, includeSteps);
    if (algebraicResult.success) {
      trace?.emit('limit.simplify', expr, algebraicResult.simplified);
      // NOTE: `...config` deliberately carries `trace` through the recursion
      // so nested L'Hôpital / series steps keep collecting.
      return limit(algebraicResult.simplified, variable, {
        ...config,
        includeSteps: false,
        _skipAlgebraic: true,
      });
    }
  }

  // Step 4: Apply L'Hôpital's rule for indeterminate forms
  const indeterminateForm = detectIndeterminateForm(directResult);
  if (indeterminateForm !== 'none') {
    trace?.emit('limit.indeterminate', expr, expr, { form: indeterminateForm });
  }
  if (smooth && (indeterminateForm === '0/0' || indeterminateForm === '∞/∞')) {
    trace?.emit('limit.lhopital', expr, expr, { form: indeterminateForm });
    const lhopitalResult = tryLhopitalsRule(
      expr,
      variable,
      point,
      maxLhopitalIterations,
      steps,
      includeSteps,
      trace,
    );
    if (lhopitalResult.success) {
      return toLimitResult(lhopitalResult.value, {
        method: 'lhopital',
        indeterminateForm,
        steps: includeSteps ? steps : undefined,
      });
    }
  }

  // Step 5: Try series expansion for difficult limits.
  // Expands numerator and denominator as Taylor series around the limit point,
  // cancels common leading-order factors of (x - a)^n, and evaluates the
  // simplified ratio. Handles 0/0 indeterminate forms that survive L'Hôpital
  // (e.g. when symbolic differentiation produces expressions whose evaluation
  // still requires the numerical evaluator fallback).
  if (smooth && typeof point === 'number') {
    const seriesResult = trySeriesExpansion(
      expr,
      variable,
      point,
      direction,
      steps,
      includeSteps,
      trace,
    );
    if (seriesResult.success) {
      trace?.emit('limit.seriesResult', expr, limitValueToNode(seriesResult.value), {
        value: formatValueParam(seriesResult.value),
      });
      return toLimitResult(seriesResult.value, {
        method: 'series',
        ...(indeterminateForm !== 'none' ? { indeterminateForm } : {}),
        steps: includeSteps ? steps : undefined,
      });
    }
  }

  // Step 6: Numerical approximation (fallback)
  trace?.emit('limit.numerical', expr, expr);
  const numericalResult = tryNumericalApproximation(
    expr,
    variable,
    point,
    direction,
    tolerance,
    steps,
    includeSteps,
  );

  if (numericalResult.value !== 'undefined' && numericalResult.value !== 'DNE') {
    trace?.emit('limit.numericalResult', expr, limitValueToNode(numericalResult.value), {
      value: formatValueParam(numericalResult.value),
    });
  }

  return toLimitResult(numericalResult.value, {
    method: 'numerical',
    steps: includeSteps ? steps : undefined,
  });
}

/**
 * Convert a limit value into an AST node for trace `after` fields.
 * Non-numeric values map to the corresponding IEEE constants so that the
 * node is still a plain ConstantNode (NaN encodes "undefined"/"DNE").
 */
function formatValueParam(value: RawLimitValue): string {
  return typeof value === 'number' ? formatTraceNumber(value) : formatLimitValue(value);
}

function limitValueToNode(value: RawLimitValue): ExpressionNode {
  if (typeof value === 'number') return createConstantNode(value);
  if (value === 'infinity') return createConstantNode(Number.POSITIVE_INFINITY);
  if (value === '-infinity') return createConstantNode(Number.NEGATIVE_INFINITY);
  return createConstantNode(Number.NaN);
}

// ============================================================================
// DIRECT SUBSTITUTION
// ============================================================================

interface SubstitutionResult {
  success: boolean;
  value: RawLimitValue;
  numeratorValue?: RawLimitValue;
  denominatorValue?: RawLimitValue;
}

/**
 * Attempt direct substitution.
 *
 * For quotient expressions, numerator and denominator are evaluated separately
 * BEFORE attempting to evaluate the full expression: the full quotient at a
 * 0/0 point has no value, and only the separate values carry the
 * indeterminate form that detectIndeterminateForm() needs.
 */
function tryDirectSubstitution(
  expr: ExpressionNode,
  variable: string,
  point: LimitPoint,
  steps: string[],
  includeSteps: boolean,
): SubstitutionResult {
  // For quotient expressions, evaluate numerator and denominator independently
  // so we can track the indeterminate form even when the full expression throws.
  let numeratorValue: RawLimitValue | undefined;
  let denominatorValue: RawLimitValue | undefined;

  if (isOperatorNode(expr) && expr.op === '/') {
    const [numerator, denominator] = expr.args;
    try {
      numeratorValue = evaluateAtPoint(numerator, variable, point);
    } catch {
      numeratorValue = 'undefined';
    }
    try {
      denominatorValue = evaluateAtPoint(denominator, variable, point);
    } catch {
      denominatorValue = 'undefined';
    }
  }

  // A quotient or negative power whose denominator (or base) vanishes at a
  // finite point is a 0/0 or c/0 form, which substitution cannot decide
  // anywhere in the tree. The check does not rely on simplify() to notice:
  // it can fold 0/u to 0 when u does not reduce to a constant node, as
  // abs(0) does not.
  if (typeof point === 'number' && hasVanishingDenominator(expr, variable, point)) {
    if (includeSteps) {
      steps.push('Direct substitution: a denominator vanishes at the limit point');
    }
    return {
      success: false,
      value: 'undefined',
      ...(numeratorValue !== undefined ? { numeratorValue } : {}),
      ...(denominatorValue !== undefined ? { denominatorValue } : {}),
    };
  }

  try {
    const value = evaluateAtPoint(expr, variable, point);

    if (includeSteps) {
      steps.push(`Direct substitution: ${formatLimitValue(value)}`);
    }

    // Check if the value is well-defined
    if (typeof value === 'number' && !Number.isNaN(value) && Number.isFinite(value)) {
      return { success: true, value };
    }

    // An infinite value at infinity is the limit. At a finite point it is a
    // pole whose sign depends on the side of approach, which substitution
    // cannot see; the series and numerical stages decide it.
    if ((value === 'infinity' || value === '-infinity') && typeof point !== 'number') {
      return { success: true, value };
    }

    // Return failure with numerator/denominator values for indeterminate form detection
    return {
      success: false,
      value: 'undefined',
      ...(numeratorValue !== undefined ? { numeratorValue } : {}),
      ...(denominatorValue !== undefined ? { denominatorValue } : {}),
    };
  } catch {
    // evaluateAtPoint threw (simplify() rejected the substituted tree).
    // Return the separately-evaluated numerator/denominator so that
    // detectIndeterminateForm() can still identify 0/0 or ∞/∞.
    return {
      success: false,
      value: 'undefined',
      ...(numeratorValue !== undefined ? { numeratorValue } : {}),
      ...(denominatorValue !== undefined ? { denominatorValue } : {}),
    };
  }
}

/**
 * Evaluate expression at a specific point.
 *
 * Uses staged evaluation:
 * 1. Symbolic simplification via simplify() — handles exact cases such as
 *    sin(0)=0, cos(0)=1, and constant arithmetic folding.
 * 1b. At a finite point, numerical evaluation of a simplified tree that is
 *    not a constant node (simplify() keeps p/0 as a quotient of constants).
 * 2. Numerical fallback via evaluate() on the substituted tree — handles
 *    transcendental functions at arbitrary non-zero points (e.g. sin(ε),
 *    cos(ε)) that simplify() leaves as un-reduced FunctionNodes.
 *
 * For infinity limits, substitutes Infinity/-Infinity directly so that
 * Math.pow(Infinity, 2) = Infinity propagates correctly through simplify(),
 * giving the correct 'infinity' result for divergent expressions.
 */
function evaluateAtPoint(expr: ExpressionNode, variable: string, point: LimitPoint): RawLimitValue {
  // Convert limit point to a numeric substitution value.
  // Using the actual Infinity constant (rather than a large finite proxy like 1e10)
  // ensures that divergent expressions such as x^2 correctly fold to Infinity
  // rather than a finite number like 1e20.
  let numericPoint: number;
  if (point === 'infinity') {
    numericPoint = Infinity;
  } else if (point === '-infinity') {
    numericPoint = -Infinity;
  } else {
    numericPoint = point;
  }

  const substValue = createConstantNode(numericPoint);
  const substituted = substitute(expr, variable, substValue);
  const simplified = simplify(substituted);

  // Stage 1: check whether symbolic simplification produced a constant node
  if (isConstantNode(simplified)) {
    const val = simplified.value;
    if (typeof val === 'number') return rawFromNumber(val);
  }

  if (Number.isFinite(numericPoint)) {
    // Stage 1b: simplify() leaves some variable-free trees unfolded, such as a
    // quotient p/q of two constants with q = 0; evaluate that tree numerically.
    if (!isConstantNode(simplified)) {
      const folded = evaluate(simplified, { variables: {}, mode: 'approximate' });
      if (folded.success && typeof folded.value === 'number') return rawFromNumber(folded.value);
    }

    // Stage 2: numerical fallback for transcendental expressions at non-zero
    // finite points. simplify() only reduces trig functions at exactly 0
    // (e.g. sin(0)=0, cos(0)=1). For nearby points like sin(1e-6), the result
    // remains a FunctionNode. The full evaluator handles these numerically.
    const evalResult = evaluate(substituted, {
      variables: {},
      mode: 'approximate',
    });
    if (evalResult.success && typeof evalResult.value === 'number') {
      return rawFromNumber(evalResult.value);
    }
  }

  return 'undefined';
}

/** A computed number as a working value: NaN has no value, ±Infinity is a signed infinity. */
function rawFromNumber(value: number): RawLimitValue {
  if (Number.isNaN(value)) return 'undefined';
  if (!Number.isFinite(value)) return value > 0 ? 'infinity' : '-infinity';
  return value;
}

// ============================================================================
// INDETERMINATE FORM DETECTION
// ============================================================================

/**
 * Detect indeterminate form from substitution result
 */
function detectIndeterminateForm(result: SubstitutionResult): IndeterminateForm {
  const { numeratorValue, denominatorValue } = result;

  // 0/0 form
  if (numeratorValue === 0 && denominatorValue === 0) {
    return '0/0';
  }

  // ∞/∞ form
  if (
    (numeratorValue === 'infinity' || numeratorValue === '-infinity') &&
    (denominatorValue === 'infinity' || denominatorValue === '-infinity')
  ) {
    return '∞/∞';
  }

  // More complex forms would be detected here
  // 0·∞, ∞-∞, 0^0, 1^∞, ∞^0

  return 'none';
}

// ============================================================================
// L'HÔPITAL'S RULE
// ============================================================================

interface LhopitalResult {
  success: boolean;
  value: RawLimitValue;
}

/**
 * Apply L'Hôpital's rule for 0/0 or ∞/∞ indeterminate forms
 *
 * L'Hôpital's Rule: If lim f(x)/g(x) is 0/0 or ∞/∞, then
 * lim f(x)/g(x) = lim f'(x)/g'(x) (if the latter limit exists)
 */
function tryLhopitalsRule(
  expr: ExpressionNode,
  variable: string,
  point: LimitPoint,
  maxIterations: number,
  steps: string[],
  includeSteps: boolean,
  trace?: TraceCollector,
): LhopitalResult {
  // L'Hôpital's rule only applies to quotients
  if (!isOperatorNode(expr) || expr.op !== '/') {
    return { success: false, value: 'undefined' };
  }

  const [numerator, denominator] = expr.args;

  if (includeSteps) {
    steps.push("Applying L'Hôpital's rule...");
  }

  let currentNum = numerator;
  let currentDen = denominator;
  let previousQuotient: ExpressionNode = expr;

  for (let i = 0; i < maxIterations; i++) {
    // Differentiate numerator and denominator
    try {
      currentNum = differentiateSimplified(currentNum, variable);
      currentDen = differentiateSimplified(currentDen, variable);

      if (includeSteps) {
        steps.push(`Iteration ${i + 1}: Differentiated numerator and denominator`);
      }

      // Try direct substitution
      const newExpr = createOperatorNode('/', 'divide', [currentNum, currentDen]);
      trace?.emit('limit.lhopitalDifferentiate', previousQuotient, newExpr, {
        iteration: i + 1,
      });
      previousQuotient = newExpr;
      const result = tryDirectSubstitution(newExpr, variable, point, steps, false);

      if (result.success) {
        if (includeSteps) {
          steps.push(`L'Hôpital's rule succeeded: ${formatLimitValue(result.value)}`);
        }
        trace?.emit('limit.lhopitalResult', newExpr, limitValueToNode(result.value), {
          value: formatValueParam(result.value),
        });
        return { success: true, value: result.value };
      }

      // Check if we still have an indeterminate form
      const form = detectIndeterminateForm(result);
      trace?.emit('limit.lhopitalIterationCheck', newExpr, newExpr, {
        iteration: i + 1,
        form,
      });
      if (form !== '0/0' && form !== '∞/∞') {
        // No longer an indeterminate form, but substitution failed
        break;
      }
    } catch {
      break;
    }
  }

  if (includeSteps) {
    steps.push("L'Hôpital's rule did not converge");
  }

  return { success: false, value: 'undefined' };
}

// ============================================================================
// SERIES EXPANSION
// ============================================================================

interface SeriesExpansionResult {
  success: boolean;
  value: RawLimitValue;
}

/**
 * Attempt to evaluate a limit using Taylor/Maclaurin series expansion.
 *
 * Strategy for quotient limits lim(x→a) f(x)/g(x):
 * 1. Expand f(x) and g(x) as Taylor series around x = a.
 * 2. Identify the leading non-zero term in each series expansion.
 * 3. Compare the orders (powers of (x - a)) of the leading terms.
 * 4. Return the ratio of leading coefficients when orders match,
 *    0 when numerator order > denominator order, or otherwise ±∞ by the
 *    side of approach (DNE two-sided when the order gap is odd).
 *
 * Strategy for general expressions:
 * 1. Expand as a Taylor series around x = a.
 * 2. The constant term of the Taylor polynomial equals f(a), so evaluating
 *    the polynomial at x = a gives the limit value.
 *
 * This handles cases that survive L'Hôpital because the differentiated
 * expression is still symbolically complex, and complements the numerical
 * evaluator fallback in tryDirectSubstitution for simpler post-L'Hôpital cases.
 *
 * @example
 * lim(x→0) sin(x)/x:
 *   sin(x) series: x - x^3/6 + ... leading term: power=1, coeff=1
 *   x series:      x               leading term: power=1, coeff=1
 *   same order → limit = 1/1 = 1
 *
 * @example
 * lim(x→0) x^2/(1-cos(x)):
 *   x^2        series: x^2             leading term: power=2, coeff=1
 *   1-cos(x)   series: x^2/2 - x^4/24 leading term: power=2, coeff=0.5
 *   same order → limit = 1 / 0.5 = 2
 */
function trySeriesExpansion(
  expr: ExpressionNode,
  variable: string,
  point: number,
  direction: LimitDirection,
  steps: string[],
  includeSteps: boolean,
  trace?: TraceCollector,
): SeriesExpansionResult {
  const SERIES_TERMS = 8;

  if (includeSteps) {
    steps.push(`Trying series expansion around ${variable} = ${point}...`);
  }

  try {
    // For quotient expressions, expand numerator and denominator separately
    // and cancel common leading-order factors.
    if (isOperatorNode(expr) && expr.op === '/') {
      const [numerator, denominator] = expr.args;

      const numSeries =
        point === 0
          ? maclaurinSeries(numerator, variable, { terms: SERIES_TERMS })
          : taylorSeries(numerator, variable, { center: point, terms: SERIES_TERMS });

      const denSeries =
        point === 0
          ? maclaurinSeries(denominator, variable, { terms: SERIES_TERMS })
          : taylorSeries(denominator, variable, { center: point, terms: SERIES_TERMS });

      // Find the lowest-power non-zero term in each expansion.
      trace?.emit('limit.seriesTermProbe', numerator, numerator, { part: 'numerator' });
      const numLeading = extractLeadingTerm(numSeries.terms, variable, point);
      trace?.emit('limit.seriesTermProbe', denominator, denominator, { part: 'denominator' });
      const denLeading = extractLeadingTerm(denSeries.terms, variable, point);

      if (numLeading === null || denLeading === null) {
        if (includeSteps) {
          steps.push('Series expansion: could not extract leading terms');
        }
        return { success: false, value: 'undefined' };
      }

      trace?.emit('limit.series', expr, expr, {
        numPower: numLeading.power,
        denPower: denLeading.power,
        numCoefficient: formatTraceNumber(numLeading.coefficient),
        denCoefficient: formatTraceNumber(denLeading.coefficient),
      });

      if (includeSteps) {
        steps.push(
          `Series expansion: numerator leading term O((x-a)^${numLeading.power}), ` +
            `coefficient ${numLeading.coefficient}`,
        );
        steps.push(
          `Series expansion: denominator leading term O((x-a)^${denLeading.power}), ` +
            `coefficient ${denLeading.coefficient}`,
        );
      }

      // After cancelling (x-a)^min(numPower, denPower) from both sides,
      // the effective power difference (and, for a pole, its parity and the
      // direction of approach) determines the limit.
      const effectiveNumPower = numLeading.power - denLeading.power;

      if (effectiveNumPower > 0) {
        // Numerator vanishes faster than denominator: limit is 0
        if (includeSteps) {
          steps.push('Series expansion: numerator order > denominator order → limit is 0');
        }
        return { success: true, value: 0 };
      }

      if (effectiveNumPower < 0) {
        // Denominator vanishes faster: f/g ~ (c_f/c_g) * (x - a)^-k with
        // k = denPower - numPower. From the right (x - a)^-k > 0; from the
        // left its sign is (-1)^k, so an odd k gives opposite infinities.
        const rightSign = Math.sign(numLeading.coefficient / denLeading.coefficient);
        const leftSign = -effectiveNumPower % 2 === 0 ? rightSign : -rightSign;
        const toInfinity = (sign: number): RawLimitValue => (sign > 0 ? 'infinity' : '-infinity');
        const value: RawLimitValue =
          direction === 'right'
            ? toInfinity(rightSign)
            : direction === 'left'
              ? toInfinity(leftSign)
              : rightSign === leftSign
                ? toInfinity(rightSign)
                : 'DNE';
        if (includeSteps) {
          steps.push(
            `Series expansion: numerator order < denominator order by ${-effectiveNumPower} → ` +
              `limit is ${value === 'DNE' ? 'DNE (one-sided limits differ)' : formatLimitValue(value)}`,
          );
        }
        return { success: true, value };
      }

      // Same order: limit equals the ratio of leading coefficients
      if (denLeading.coefficient === 0) {
        return { success: false, value: 'undefined' };
      }

      const limitValue = numLeading.coefficient / denLeading.coefficient;

      if (!Number.isFinite(limitValue) || Number.isNaN(limitValue)) {
        return { success: false, value: 'undefined' };
      }

      if (includeSteps) {
        steps.push(
          `Series expansion succeeded: leading coefficient ratio = ` +
            `${numLeading.coefficient} / ${denLeading.coefficient} = ${limitValue}`,
        );
      }

      return { success: true, value: limitValue };
    }

    // For non-quotient expressions: expand as a series and evaluate the
    // polynomial at the limit point. The constant term of the Taylor series
    // equals f(a), so this recovers the limit via the polynomial approximation.
    const series =
      point === 0
        ? maclaurinSeries(expr, variable, { terms: SERIES_TERMS })
        : taylorSeries(expr, variable, { center: point, terms: SERIES_TERMS });

    const polyAtPoint = evaluateAtPoint(series.polynomial, variable, point);

    if (
      typeof polyAtPoint === 'number' &&
      Number.isFinite(polyAtPoint) &&
      !Number.isNaN(polyAtPoint)
    ) {
      if (includeSteps) {
        steps.push(
          `Series expansion: polynomial evaluates to ${polyAtPoint} at ${variable}=${point}`,
        );
      }
      return { success: true, value: polyAtPoint };
    }

    return { success: false, value: 'undefined' };
  } catch {
    // Series expansion may fail for non-analytic functions or when the
    // Taylor series does not converge at the limit point.
    if (includeSteps) {
      steps.push('Series expansion failed (function may not be analytic at this point)');
    }
    return { success: false, value: 'undefined' };
  }
}

/**
 * Extract the leading (lowest-power, non-zero) term from a series expansion.
 *
 * Taylor series terms are built as coefficient * (x - a)^n nodes. To
 * determine the power of each term, we evaluate at two points offset from
 * the center by small amounts h and 2h. A term c*(x-a)^n satisfies:
 *
 *   term(a + h)  ≈ c * h^n
 *   term(a + 2h) ≈ c * (2h)^n
 *   ratio        = term(a+2h) / term(a+h) ≈ 2^n
 *
 * so n ≈ log₂(ratio). The coefficient is then term(a+h) / h^n.
 *
 * @param terms - Series term AST nodes (from taylorSeries / maclaurinSeries)
 * @param variable - The expansion variable name
 * @param center - The expansion center point
 * @returns { power, coefficient } of the leading term, or null if none found
 */
function extractLeadingTerm(
  terms: ReadonlyArray<ExpressionNode>,
  variable: string,
  center: number,
): { power: number; coefficient: number } | null {
  const h1 = 1e-3;
  const h2 = 2e-3;

  for (let n = 0; n < terms.length; n++) {
    const term = terms[n];
    if (!term) continue;

    try {
      const v1 = evaluateTermNumerically(term, variable, center + h1);
      if (v1 === null || Math.abs(v1) < 1e-15) continue;

      const v2 = evaluateTermNumerically(term, variable, center + h2);
      if (v2 === null || Math.abs(v2) < 1e-20) continue;

      // Estimate the power: ratio = (h2/h1)^power = 2^power
      const ratio = v2 / v1;
      const estimatedPower = Math.log2(Math.abs(ratio));
      const power = Math.round(estimatedPower);

      // Reject noisy or non-integer power estimates
      if (Math.abs(estimatedPower - power) > 0.2) continue;

      // Coefficient = v1 / h1^power
      const coefficient = v1 / h1 ** power;

      if (Math.abs(coefficient) < 1e-12) continue;

      return { power, coefficient };
    } catch {}
  }

  return null;
}

/**
 * Evaluate a single series term AST node at a specific numerical point.
 *
 * First tries symbolic simplification (fast path for polynomial terms).
 * Falls back to the full numerical evaluator for terms containing
 * transcendental functions.
 *
 * @returns The numerical value, or null if evaluation fails or is non-finite
 */
function evaluateTermNumerically(
  term: ExpressionNode,
  variable: string,
  point: number,
): number | null {
  try {
    const substituted = substitute(term, variable, createConstantNode(point));
    const simplified = simplify(substituted);

    if (isConstantNode(simplified)) {
      const val = simplified.value;
      if (typeof val === 'number' && Number.isFinite(val)) {
        return val;
      }
    }

    // Fallback to full numerical evaluator for transcendental terms
    const evalResult = evaluate(substituted, { variables: {}, mode: 'approximate' });
    if (
      evalResult.success &&
      typeof evalResult.value === 'number' &&
      Number.isFinite(evalResult.value)
    ) {
      return evalResult.value;
    }

    return null;
  } catch {
    return null;
  }
}

// ============================================================================
// KNOWN PATTERN RECOGNITION
// ============================================================================

interface PatternResult {
  success: boolean;
  value: RawLimitValue;
  form?: IndeterminateForm;
  /** Human-readable pattern name (plain text, ICU-safe) */
  pattern?: string;
}

/**
 * Recognize and evaluate known limit patterns
 */
function tryKnownPatterns(
  expr: ExpressionNode,
  variable: string,
  point: LimitPoint,
  steps: string[],
  includeSteps: boolean,
): PatternResult {
  // Pattern: lim (x→0) sin(x)/x = 1
  if (point === 0) {
    const sinXOverX = matchSinXOverX(expr, variable);
    if (sinXOverX) {
      if (includeSteps) {
        steps.push('Recognized pattern: sin(x)/x → 1 as x → 0');
      }
      return { success: true, value: 1, form: '0/0', pattern: `sin(${variable})/${variable}` };
    }

    // Pattern: lim (x→0) (1-cos(x))/x = 0
    const oneMinusCosOverX = matchOneMinusCosXOverX(expr, variable);
    if (oneMinusCosOverX) {
      if (includeSteps) {
        steps.push('Recognized pattern: (1-cos(x))/x → 0 as x → 0');
      }
      return {
        success: true,
        value: 0,
        form: '0/0',
        pattern: `(1 - cos(${variable}))/${variable}`,
      };
    }

    // Pattern: lim (x→0) tan(x)/x = 1
    const tanXOverX = matchTanXOverX(expr, variable);
    if (tanXOverX) {
      if (includeSteps) {
        steps.push('Recognized pattern: tan(x)/x → 1 as x → 0');
      }
      return { success: true, value: 1, form: '0/0', pattern: `tan(${variable})/${variable}` };
    }
  }

  // Pattern: lim (x→∞) (1 + 1/x)^x = e
  if (point === 'infinity') {
    const oneOverXToX = matchOnePlusOneOverXToX(expr, variable);
    if (oneOverXToX) {
      if (includeSteps) {
        steps.push('Recognized pattern: (1 + 1/x)^x → e as x → ∞');
      }
      return {
        success: true,
        value: Math.E,
        form: '1^∞',
        pattern: `(1 + 1/${variable})^${variable}`,
      };
    }
  }

  return { success: false, value: 'undefined' };
}

/**
 * Match sin(x)/x pattern
 */
function matchSinXOverX(expr: ExpressionNode, variable: string): boolean {
  if (!isOperatorNode(expr) || expr.op !== '/') return false;

  const [num, den] = expr.args;

  // Numerator should be sin(x)
  if (!isFunctionNode(num) || num.fn !== 'sin') return false;
  const sinArg = num.args[0];
  if (!sinArg || !isSymbolNode(sinArg) || sinArg.name !== variable) return false;

  // Denominator should be x
  if (!isSymbolNode(den) || den.name !== variable) return false;

  return true;
}

/**
 * Match (1 - cos(x))/x pattern
 */
function matchOneMinusCosXOverX(expr: ExpressionNode, variable: string): boolean {
  if (!isOperatorNode(expr) || expr.op !== '/') return false;

  const [num, den] = expr.args;

  // Numerator should be 1 - cos(x)
  if (!isOperatorNode(num) || num.op !== '-') return false;
  const [left, right] = num.args;

  if (!isConstantNode(left) || left.value !== 1) return false;
  if (!isFunctionNode(right) || right.fn !== 'cos') return false;

  const cosArg = right.args[0];
  if (!cosArg || !isSymbolNode(cosArg) || cosArg.name !== variable) return false;

  // Denominator should be x
  if (!isSymbolNode(den) || den.name !== variable) return false;

  return true;
}

/**
 * Match tan(x)/x pattern
 */
function matchTanXOverX(expr: ExpressionNode, variable: string): boolean {
  if (!isOperatorNode(expr) || expr.op !== '/') return false;

  const [num, den] = expr.args;

  // Numerator should be tan(x)
  if (!isFunctionNode(num) || num.fn !== 'tan') return false;
  const tanArg = num.args[0];
  if (!tanArg || !isSymbolNode(tanArg) || tanArg.name !== variable) return false;

  // Denominator should be x
  if (!isSymbolNode(den) || den.name !== variable) return false;

  return true;
}

/**
 * Match (1 + 1/x)^x pattern
 */
function matchOnePlusOneOverXToX(expr: ExpressionNode, variable: string): boolean {
  if (!isOperatorNode(expr) || expr.op !== '^') return false;

  const [base, exponent] = expr.args;

  // Exponent should be x
  if (!isSymbolNode(exponent) || exponent.name !== variable) return false;

  // Base should be 1 + 1/x
  if (!isOperatorNode(base) || base.op !== '+') return false;
  const [left, right] = base.args;

  if (!isConstantNode(left) || left.value !== 1) return false;
  if (!isOperatorNode(right) || right.op !== '/') return false;

  const [numRight, denRight] = right.args;
  if (!isConstantNode(numRight) || numRight.value !== 1) return false;
  if (!isSymbolNode(denRight) || denRight.name !== variable) return false;

  return true;
}

// ============================================================================
// ALGEBRAIC SIMPLIFICATION
// ============================================================================

interface AlgebraicResult {
  success: boolean;
  simplified: ExpressionNode;
}

/**
 * Try algebraic manipulation to simplify the limit
 */
function tryAlgebraicSimplification(
  expr: ExpressionNode,
  _variable: string,
  _point: LimitPoint,
  steps: string[],
  includeSteps: boolean,
): AlgebraicResult {
  // Simplify the expression
  const simplified = simplify(expr);

  // Check if simplification made a difference
  if (!astEquals(simplified, expr)) {
    if (includeSteps) {
      steps.push('Applied algebraic simplification');
    }
    return { success: true, simplified };
  }

  return { success: false, simplified: expr };
}

// ============================================================================
// NUMERICAL APPROXIMATION
// ============================================================================

interface NumericalResult {
  value: RawLimitValue;
}

/** Sampling offsets h = 10^-k (or |x| = 10^k at infinity) for k = 3..8. */
const SAMPLE_EXPONENTS = [3, 4, 5, 6, 7, 8] as const;

/** Outcome of sampling one side of the limit point. */
type SideEstimate =
  | { readonly kind: 'finite'; readonly value: number }
  | { readonly kind: 'infinite'; readonly sign: 1 | -1 }
  | { readonly kind: 'unknown' };

type KnownSideEstimate = Exclude<SideEstimate, { kind: 'unknown' }>;

/**
 * Compute limit using numerical approximation.
 *
 * Each side is sampled on a geometric sequence approaching the point
 * (x = a ± 10^-k, or x = ±10^k at infinity, k = 3..8). A side converges
 * when its last samples agree to the relative `tolerance`; its value is then
 * the Richardson extrapolation for a first-order error with step ratio 10.
 * A side diverges when the samples move monotonically away from zero with
 * increments that do not shrink (1/x, log x). A two-sided limit whose sides
 * converge to different values or diverge to opposite infinities is 'DNE';
 * anything else (oscillation, failed evaluation) stays 'undefined'.
 */
function tryNumericalApproximation(
  expr: ExpressionNode,
  variable: string,
  point: LimitPoint,
  direction: LimitDirection,
  tolerance: number,
  steps: string[],
  includeSteps: boolean,
): NumericalResult {
  if (includeSteps) {
    steps.push('Using numerical approximation...');
  }

  const sides: Array<-1 | 1> =
    typeof point !== 'number'
      ? [point === 'infinity' ? 1 : -1]
      : direction === 'left'
        ? [-1]
        : direction === 'right'
          ? [1]
          : [-1, 1];

  const estimates = sides.map((side) =>
    estimateSide(sampleSide(expr, variable, point, side), tolerance),
  );

  const value = combineSides(estimates, tolerance);

  if (includeSteps) {
    steps.push(
      value === 'undefined'
        ? 'Numerical approximation did not converge'
        : value === 'DNE'
          ? 'Numerical approximation: one-sided limits differ'
          : `Numerical approximation converged to ${formatLimitValue(value)}`,
    );
  }

  return { value };
}

/** Evaluate expr on the geometric sample sequence on one side of the point. */
function sampleSide(
  expr: ExpressionNode,
  variable: string,
  point: LimitPoint,
  side: -1 | 1,
): number[] {
  const values: number[] = [];
  for (const k of SAMPLE_EXPONENTS) {
    const x = typeof point === 'number' ? point + side * 10 ** -k : side * 10 ** k;
    try {
      const value = evaluateAtPoint(expr, variable, x);
      if (typeof value === 'number') values.push(value);
      else if (value === 'infinity') values.push(Number.POSITIVE_INFINITY);
      else if (value === '-infinity') values.push(Number.NEGATIVE_INFINITY);
    } catch {
      // A failed sample leaves a gap; too many gaps make the side unknown.
    }
  }
  return values;
}

function estimateSide(values: readonly number[], tolerance: number): SideEstimate {
  if (values.length < 3) return { kind: 'unknown' };
  const last = values.at(-1) as number;
  const previous = values.at(-2) as number;
  const beforePrevious = values.at(-3) as number;

  if (!Number.isFinite(last)) {
    if (Number.isNaN(last)) return { kind: 'unknown' };
    return { kind: 'infinite', sign: last > 0 ? 1 : -1 };
  }
  if (values.some((value) => !Number.isFinite(value))) return { kind: 'unknown' };

  // Divergence: every increment pushes away from zero in the direction of
  // the last sample, and increments do not shrink geometrically.
  const increments = values.slice(1).map((value, i) => value - (values[i] as number));
  const outward = increments.every((d) => d !== 0 && Math.sign(d) === Math.sign(last));
  const notShrinking = increments.every(
    (d, i) => i === 0 || Math.abs(d) >= 0.99 * Math.abs(increments[i - 1] as number),
  );
  if (outward && notShrinking && Math.abs(last) > Math.abs(values[0] as number)) {
    return { kind: 'infinite', sign: last > 0 ? 1 : -1 };
  }

  // Convergence: the last two increments are within tolerance of the scale.
  const scale = Math.max(1, Math.abs(last));
  if (
    Math.abs(last - previous) <= tolerance * scale &&
    Math.abs(previous - beforePrevious) <= 10 * tolerance * scale
  ) {
    // Richardson extrapolation for an O(h) error with h shrinking 10x
    const extrapolated = last + (last - previous) / 9;
    return { kind: 'finite', value: Math.abs(extrapolated) <= tolerance ? 0 : extrapolated };
  }

  return { kind: 'unknown' };
}

function sideValue(estimate: KnownSideEstimate): RawLimitValue {
  if (estimate.kind === 'finite') return estimate.value;
  return estimate.sign > 0 ? 'infinity' : '-infinity';
}

function combineSides(estimates: readonly SideEstimate[], tolerance: number): RawLimitValue {
  const known = estimates.filter(
    (estimate): estimate is KnownSideEstimate => estimate.kind !== 'unknown',
  );
  if (known.length !== estimates.length) return 'undefined';

  const [first, second] = known;
  if (first === undefined) return 'undefined';
  if (second === undefined) return sideValue(first);

  if (first.kind === 'finite' && second.kind === 'finite') {
    const scale = Math.max(1, Math.abs(first.value), Math.abs(second.value));
    return Math.abs(first.value - second.value) <= 10 * tolerance * scale
      ? (first.value + second.value) / 2
      : 'DNE';
  }
  if (first.kind === 'infinite' && second.kind === 'infinite' && first.sign === second.sign) {
    return sideValue(first);
  }
  return 'DNE';
}

// ============================================================================
// REGULARITY ANALYSIS
// ============================================================================

const DISCONTINUOUS_FUNCTIONS: ReadonlySet<string> = new Set(['floor', 'ceil', 'round']);
const NON_SMOOTH_FUNCTIONS: ReadonlySet<string> = new Set(['abs']);

interface Regularity {
  /** Contains a step function (floor, ceil, round, %) of the variable */
  readonly discontinuous: boolean;
  /** Contains abs of the variable with its corner at the (finite) limit point */
  readonly nonSmooth: boolean;
}

function childrenOf(node: ExpressionNode): readonly ExpressionNode[] {
  return 'args' in node ? (node.args as readonly ExpressionNode[]) : [];
}

function dependsOn(node: ExpressionNode, variable: string): boolean {
  if (isSymbolNode(node)) return node.name === variable;
  return childrenOf(node).some((child) => dependsOn(child, variable));
}

function analyzeRegularity(node: ExpressionNode, variable: string, point: LimitPoint): Regularity {
  let discontinuous = false;
  let nonSmooth = false;
  const walk = (current: ExpressionNode): void => {
    if (isFunctionNode(current) && dependsOn(current, variable)) {
      if (DISCONTINUOUS_FUNCTIONS.has(current.fn)) discontinuous = true;
      if (NON_SMOOTH_FUNCTIONS.has(current.fn) && hasCornerAt(current, variable, point)) {
        nonSmooth = true;
      }
    }
    if (isOperatorNode(current) && current.op === '%' && dependsOn(current, variable)) {
      discontinuous = true;
    }
    for (const child of childrenOf(current)) walk(child);
  };
  walk(node);
  return { discontinuous, nonSmooth };
}

/**
 * Whether a non-smooth function node (abs) has its corner at a finite limit
 * point: its argument vanishes there, or cannot be evaluated. Away from the
 * corner abs is smooth, so L'Hôpital and series expansion stay valid.
 */
function hasCornerAt(node: ExpressionNode, variable: string, point: LimitPoint): boolean {
  if (typeof point !== 'number') return false;
  const arg = childrenOf(node)[0];
  if (!arg) return false;
  try {
    const v = evaluateAtPoint(arg, variable, point);
    return typeof v !== 'number' || !Number.isFinite(v) || Math.abs(v) <= 1e-12;
  } catch {
    return true;
  }
}

/**
 * Whether some quotient or negative power in the tree divides by a quantity
 * that depends on the variable and evaluates to exactly zero at the
 * finite point: the denominator of a quotient, or the base of a power whose
 * exponent does not depend on the variable and is negative.
 */
function hasVanishingDenominator(node: ExpressionNode, variable: string, point: number): boolean {
  if (isOperatorNode(node) && node.op === '/') {
    const denominator = node.args[1];
    if (dependsOn(denominator, variable) && vanishesAt(denominator, variable, point)) return true;
  }
  if (isOperatorNode(node) && node.op === '^') {
    const [base, exponent] = node.args;
    if (dependsOn(base, variable) && !dependsOn(exponent, variable)) {
      try {
        const e = evaluateAtPoint(exponent, variable, point);
        if (typeof e === 'number' && e < 0 && vanishesAt(base, variable, point)) return true;
      } catch {
        // An unevaluable exponent is left to the full substitution.
      }
    }
  }
  return childrenOf(node).some((child) => hasVanishingDenominator(child, variable, point));
}

/** Whether the expression evaluates to exactly zero at the point. */
function vanishesAt(expr: ExpressionNode, variable: string, point: number): boolean {
  try {
    const v = evaluateAtPoint(expr, variable, point);
    return v === 0;
  } catch {
    // An unevaluable expression is left to the full substitution.
    return false;
  }
}

/**
 * The positive constant c of an exponent written -c (a unary minus over a
 * positive numeric constant) or as a negative numeric constant; undefined
 * for any other exponent.
 */
function negatedPositiveConstant(exponent: ExpressionNode): ExpressionNode | undefined {
  if (isUnaryOperatorNode(exponent) && exponent.op === '-') {
    const [operand] = exponent.args;
    if (isConstantNode(operand) && typeof operand.value === 'number' && operand.value > 0) {
      return operand;
    }
  }
  if (isConstantNode(exponent) && typeof exponent.value === 'number' && exponent.value < 0) {
    return createConstantNode(-exponent.value);
  }
  return undefined;
}

/** Whether the node is the quotient 1/b. */
function isReciprocal(node: ExpressionNode): node is OperatorNode {
  return (
    isOperatorNode(node) &&
    node.op === '/' &&
    isConstantNode(node.args[0]) &&
    node.args[0].value === 1
  );
}

/**
 * Rewrite every w^(-c) with a positive numeric constant c to 1/(w^c), then
 * every a*(1/b) and (1/b)*a to a/b, so a product with a negative power
 * reaches the quotient strategies (L'Hôpital, quotient series) as a/b.
 */
function rewriteNegativePowers(node: ExpressionNode): ExpressionNode {
  if (isOperatorNode(node)) {
    const left = rewriteNegativePowers(node.args[0]);
    const right = rewriteNegativePowers(node.args[1]);
    if (node.op === '^') {
      const c = negatedPositiveConstant(right);
      if (c) {
        return createOperatorNode('/', 'divide', [
          createConstantNode(1),
          createOperatorNode('^', node.fn, [left, c]),
        ]);
      }
    }
    if (node.op === '*') {
      if (isReciprocal(right)) return createOperatorNode('/', 'divide', [left, right.args[1]]);
      if (isReciprocal(left)) return createOperatorNode('/', 'divide', [right, left.args[1]]);
    }
    return createOperatorNode(node.op, node.fn, [left, right]);
  }
  if (isUnaryOperatorNode(node)) {
    return createUnaryOperatorNode(node.op, node.fn, [rewriteNegativePowers(node.args[0])]);
  }
  if (isFunctionNode(node)) {
    return createFunctionNode(node.fn, node.args.map(rewriteNegativePowers));
  }
  return node;
}

/** Whether the node is an even positive integer numeric constant. */
function isEvenPositiveInteger(node: ExpressionNode): boolean {
  return (
    isConstantNode(node) &&
    typeof node.value === 'number' &&
    Number.isInteger(node.value) &&
    node.value > 0 &&
    node.value % 2 === 0
  );
}

/**
 * Rewrite every abs(u)^n and abs(u^n) with an even integer constant n > 0 to
 * u^n, which is equal for real u and has no corner.
 */
function rewriteEvenAbsPowers(node: ExpressionNode): ExpressionNode {
  if (isOperatorNode(node)) {
    const [base, exponent] = node.args;
    if (
      node.op === '^' &&
      isFunctionNode(base) &&
      base.fn === 'abs' &&
      base.args.length === 1 &&
      isEvenPositiveInteger(exponent)
    ) {
      const [inner] = base.args;
      if (inner) {
        return createOperatorNode('^', node.fn, [rewriteEvenAbsPowers(inner), exponent]);
      }
    }
    return createOperatorNode(node.op, node.fn, [
      rewriteEvenAbsPowers(base),
      rewriteEvenAbsPowers(exponent),
    ]);
  }
  if (isUnaryOperatorNode(node)) {
    return createUnaryOperatorNode(node.op, node.fn, [rewriteEvenAbsPowers(node.args[0])]);
  }
  if (isFunctionNode(node)) {
    const [inner] = node.args;
    if (
      node.fn === 'abs' &&
      node.args.length === 1 &&
      inner &&
      isOperatorNode(inner) &&
      inner.op === '^' &&
      isEvenPositiveInteger(inner.args[1])
    ) {
      return createOperatorNode('^', inner.fn, [
        rewriteEvenAbsPowers(inner.args[0]),
        inner.args[1],
      ]);
    }
    return createFunctionNode(node.fn, node.args.map(rewriteEvenAbsPowers));
  }
  return node;
}

/**
 * Differentiate and simplify in one step, so repeated L'Hôpital iterations
 * do not double the tree with every quotient/product-rule application.
 */
function differentiateSimplified(expr: ExpressionNode, variable: string): ExpressionNode {
  const derivative = differentiate(expr, variable);
  try {
    return simplify(derivative);
  } catch {
    return derivative;
  }
}

// ============================================================================
// UTILITY FUNCTIONS
// ============================================================================

/**
 * Format limit point for display
 */
function formatPoint(point: LimitPoint): string {
  if (point === 'infinity') return '∞';
  if (point === '-infinity') return '-∞';
  return point.toString();
}

/**
 * Format limit value for display
 */
function formatLimitValue(value: RawLimitValue): string {
  if (value === 'infinity') return '∞';
  if (value === '-infinity') return '-∞';
  if (value === 'undefined' || value === 'DNE') return 'undefined';
  return value.toString();
}

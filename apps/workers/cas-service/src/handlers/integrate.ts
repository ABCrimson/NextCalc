/**
 * Integration handler
 *
 * Indefinite integrals come from a rule-based integrator on the mathjs AST
 * whose every result is checked by differentiating it back. Definite
 * integrals and arc lengths come from adaptive Simpson quadrature.
 */

import type { MathNode } from 'mathjs';
import { all, create } from 'mathjs';
import type { ApiResponse, IntegrateRequest } from '../utils/validators.js';
import { createErrorResponse, createSuccessResponse } from '../utils/validators.js';

// `all!`: mathjs 15.2.0's types destructure `all` from a `Record<string,
// FactoryFunctionMap>`, so under this project's `noUncheckedIndexedAccess`
// the binding types as `FactoryFunctionMap | undefined` although the runtime
// export is always defined; `create()` does not accept `undefined`.
const math = create(all!);

/**
 * Result type for integration operations
 */
export interface IntegrateResult {
  integral: string;
  originalExpression: string;
  variable: string;
  definite: boolean;
  bounds?: {
    lower: number;
    upper: number;
  };
  numericValue?: number;
  /** Error estimate of the adaptive quadrature behind `numericValue`. */
  estimatedError?: number;
  simplified: boolean;
  latex?: string;
}

/**
 * Computes the integral of an expression.
 *
 * - Indefinite: a closed-form antiderivative from the rule-based integrator
 *   (linearity, constant factors, the power rule including 1/u -> log(abs(u)),
 *   and sin, cos, exp, sqrt and c^u of arguments linear in the variable).
 *   Each candidate is accepted only if its derivative equals the integrand at
 *   several sample points; otherwise the response is `NO_CLOSED_FORM`.
 * - Definite: the numeric value from adaptive Simpson quadrature together
 *   with its error estimate, plus the antiderivative when one is found. A
 *   non-real or non-finite integrand on the interval yields
 *   `NON_REAL_OR_SINGULAR`; a quadrature that cannot meet its tolerance
 *   yields `NOT_CONVERGED`.
 *
 * Examples:
 * - ∫ x^2 dx = x^3/3 + C
 * - ∫[0,1] x^2 dx = 1/3
 * - ∫ sin(x) dx = -cos(x) + C
 *
 * @param request - Validated integrate request
 * @returns Integral result with symbolic and/or numeric value
 */
export async function integrateMathExpression(
  request: IntegrateRequest,
): Promise<ApiResponse<IntegrateResult>> {
  const startTime = performance.now();

  try {
    const { expression, variable, lowerBound, upperBound, simplify } = request;

    let parsedExpression: MathNode;
    try {
      parsedExpression = math.parse(expression);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Parse error';
      return createErrorResponse(`Failed to parse expression: ${errorMessage}`, 'PARSE_ERROR', {
        originalError: errorMessage,
      });
    }

    const antiderivative = findAntiderivative(parsedExpression, variable, simplify);

    let quadrature: Quadrature | undefined;
    if (lowerBound !== undefined && upperBound !== undefined) {
      try {
        quadrature = integrateNumerically(parsedExpression, variable, lowerBound, upperBound);
      } catch (error) {
        return quadratureErrorResponse(error);
      }
    } else if (!antiderivative) {
      return createErrorResponse(
        'No closed-form antiderivative was found. Provide lowerBound and upperBound for a numeric value.',
        'NO_CLOSED_FORM',
      );
    }

    const integralString = antiderivative
      ? antiderivative.toString()
      : `Numeric: ${quadrature?.value}`;

    let latexOutput: string | undefined;
    try {
      latexOutput = antiderivative?.toTex();
    } catch {
      // LaTeX conversion is optional
      latexOutput = undefined;
    }

    const executionTime = performance.now() - startTime;

    const result: IntegrateResult = {
      integral: integralString,
      originalExpression: expression,
      variable,
      definite: quadrature !== undefined,
      ...(lowerBound !== undefined &&
        upperBound !== undefined && {
          bounds: { lower: lowerBound, upper: upperBound },
        }),
      ...(quadrature && {
        numericValue: quadrature.value,
        estimatedError: quadrature.estimatedError,
      }),
      simplified: simplify,
      ...(latexOutput && { latex: latexOutput }),
    };

    return createSuccessResponse(result, executionTime);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
    return createErrorResponse(
      `Unexpected error during integration: ${errorMessage}`,
      'INTERNAL_ERROR',
      { error: errorMessage },
    );
  }
}

// ---------------------------------------------------------------------------
// Symbolic integration
// ---------------------------------------------------------------------------

/**
 * Returns a verified antiderivative of `node` in `variable`, simplified when
 * requested, or `undefined` when the rules find none.
 */
function findAntiderivative(
  node: MathNode,
  variable: string,
  simplify: boolean,
): MathNode | undefined {
  let candidate: MathNode | undefined;
  try {
    candidate = antiderivativeOf(node, variable);
  } catch {
    return undefined;
  }
  if (!candidate) return undefined;

  if (simplify) {
    try {
      const simplified = math.simplify(candidate);
      if (isAntiderivative(simplified, node, variable)) return simplified;
    } catch {
      // Fall through to the unsimplified candidate
    }
  }
  return isAntiderivative(candidate, node, variable) ? candidate : undefined;
}

/** Parses `source`; every rule builds its result through this. */
function build(source: string): MathNode {
  return math.parse(source);
}

/** Parenthesised source of a node, safe to splice into a larger expression. */
function wrap(node: MathNode): string {
  return `(${node.toString()})`;
}

/** True when `node` refers to `variable` (function names do not count). */
function dependsOn(node: MathNode, variable: string): boolean {
  return (
    node.filter(
      (child, path) => path !== 'fn' && math.isSymbolNode(child) && child.name === variable,
    ).length > 0
  );
}

/**
 * The slope `a` of an argument `u = a*variable + b`, or `undefined` when `u`
 * is not linear in the variable.
 */
function linearSlope(u: MathNode, variable: string): MathNode | undefined {
  if (!dependsOn(u, variable)) return undefined;
  const slope = math.simplify(math.derivative(u, variable));
  if (dependsOn(slope, variable)) return undefined;
  if (math.isConstantNode(slope) && slope.value === 0) return undefined;
  return slope;
}

/** Numeric value of a variable-free node, or `undefined` if it has none. */
function numericValue(node: MathNode): number | undefined {
  try {
    const value: unknown = node.evaluate();
    return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

/** Source text for `exponent + 1`, as an exact ratio when it is one. */
function nextExponentSource(exponent: MathNode, value: number): string {
  const next = value + 1;
  if (Number.isInteger(next)) return String(next);
  const ratio = math.fraction(next);
  if (Number(ratio.d) <= 1000 && Number(ratio.n) / Number(ratio.d) === Math.abs(next)) {
    return `(${next < 0 ? '-' : ''}${ratio.n}/${ratio.d})`;
  }
  return `(${wrap(exponent)} + 1)`;
}

/** ∫ base^exponent d(variable) for a base linear in the variable. */
function integratePower(
  base: MathNode,
  exponent: MathNode,
  variable: string,
): MathNode | undefined {
  const slope = linearSlope(base, variable);
  if (!slope) return undefined;
  const value = numericValue(exponent);
  if (value === undefined) return undefined;
  if (value === -1) {
    return build(`log(abs(${wrap(base)})) / ${wrap(slope)}`);
  }
  const next = nextExponentSource(exponent, value);
  return build(`${wrap(base)} ^ ${next} / (${next} * ${wrap(slope)})`);
}

/**
 * Rule-based antiderivative on the mathjs AST. The result is a candidate:
 * `findAntiderivative` verifies it before use.
 */
function antiderivativeOf(node: MathNode, variable: string): MathNode | undefined {
  if (!dependsOn(node, variable)) {
    return build(`${wrap(node)} * ${variable}`);
  }

  if (math.isParenthesisNode(node)) {
    return antiderivativeOf(node.content, variable);
  }

  if (math.isSymbolNode(node)) {
    return build(`${variable} ^ 2 / 2`);
  }

  if (math.isOperatorNode(node)) {
    const { fn, args } = node;

    if (args.length === 1) {
      const [operand] = args as [MathNode];
      if (fn === 'unaryPlus') return antiderivativeOf(operand, variable);
      if (fn === 'unaryMinus') {
        const inner = antiderivativeOf(operand, variable);
        return inner && build(`-${wrap(inner)}`);
      }
      return undefined;
    }

    if (args.length !== 2) return undefined;
    const [left, right] = args as [MathNode, MathNode];

    switch (fn) {
      case 'add':
      case 'subtract': {
        const leftIntegral = antiderivativeOf(left, variable);
        const rightIntegral = antiderivativeOf(right, variable);
        if (!leftIntegral || !rightIntegral) return undefined;
        return build(`${wrap(leftIntegral)} ${node.op} ${wrap(rightIntegral)}`);
      }
      case 'multiply': {
        // Exactly one factor depends on the variable (constant factor rule).
        const [constant, dependent] = dependsOn(left, variable) ? [right, left] : [left, right];
        if (dependsOn(constant, variable)) return undefined;
        const inner = antiderivativeOf(dependent, variable);
        return inner && build(`${wrap(constant)} * ${wrap(inner)}`);
      }
      case 'divide': {
        if (!dependsOn(right, variable)) {
          const inner = antiderivativeOf(left, variable);
          return inner && build(`${wrap(inner)} / ${wrap(right)}`);
        }
        if (dependsOn(left, variable)) return undefined;
        // c / u^n = c * u^(-n); c / u = c * u^(-1)
        const denominator = math.isParenthesisNode(right) ? right.content : right;
        const reciprocal =
          math.isOperatorNode(denominator) && denominator.fn === 'pow'
            ? integratePower(
                denominator.args[0] as MathNode,
                build(`-${wrap(denominator.args[1] as MathNode)}`),
                variable,
              )
            : integratePower(denominator, build('-1'), variable);
        return reciprocal && build(`${wrap(left)} * ${wrap(reciprocal)}`);
      }
      case 'pow': {
        if (!dependsOn(right, variable)) {
          return integratePower(left, right, variable);
        }
        if (dependsOn(left, variable)) return undefined;
        // c^u with u linear: c^u / (a * log(c))
        const slope = linearSlope(right, variable);
        return slope && build(`${wrap(node)} / (${wrap(slope)} * log(${wrap(left)}))`);
      }
      default:
        return undefined;
    }
  }

  if (math.isFunctionNode(node) && node.args.length === 1) {
    const name = math.isSymbolNode(node.fn) ? node.fn.name : undefined;
    const argument = node.args[0] as MathNode;
    if (name === 'sqrt') {
      return integratePower(argument, build('1/2'), variable);
    }
    const slope = linearSlope(argument, variable);
    if (!slope) return undefined;
    const u = wrap(argument);
    const a = wrap(slope);
    switch (name) {
      case 'sin':
        return build(`-cos(${u}) / ${a}`);
      case 'cos':
        return build(`sin(${u}) / ${a}`);
      case 'exp':
        return build(`exp(${u}) / ${a}`);
      default:
        return undefined;
    }
  }

  return undefined;
}

/** Points at which a candidate antiderivative is checked. */
const VERIFICATION_POINTS = [-2.3, -1.1, -0.45, 0.35, 0.8, 1.6, 2.7] as const;

/**
 * True when d/d(variable) `candidate` equals `integrand` at every sample point
 * where the integrand is a finite real number, with at least three such
 * points. Other free symbols are given fixed sample values.
 */
function isAntiderivative(candidate: MathNode, integrand: MathNode, variable: string): boolean {
  let derivative: MathNode;
  try {
    derivative = math.derivative(candidate, variable);
  } catch {
    return false;
  }

  const parameters = new Set<string>();
  for (const root of [candidate, integrand]) {
    root.traverse((child, path) => {
      if (
        path !== 'fn' &&
        math.isSymbolNode(child) &&
        child.name !== variable &&
        !(child.name in math)
      ) {
        parameters.add(child.name);
      }
    });
  }
  const scope: Record<string, number> = {};
  [...parameters].forEach((name, index) => {
    scope[name] = 1.37 + 0.29 * index;
  });

  const integrandCode = integrand.compile();
  const derivativeCode = derivative.compile();
  let agreeing = 0;
  for (const point of VERIFICATION_POINTS) {
    scope[variable] = point;
    let expected: unknown;
    try {
      expected = integrandCode.evaluate({ ...scope });
    } catch {
      continue;
    }
    if (typeof expected !== 'number' || !Number.isFinite(expected)) continue;
    let actual: unknown;
    try {
      actual = derivativeCode.evaluate({ ...scope });
    } catch {
      return false;
    }
    if (typeof actual !== 'number' || !Number.isFinite(actual)) return false;
    if (Math.abs(actual - expected) > 1e-8 * Math.max(1, Math.abs(expected))) return false;
    agreeing++;
  }
  return agreeing >= 3;
}

// ---------------------------------------------------------------------------
// Numeric integration
// ---------------------------------------------------------------------------

interface Quadrature {
  value: number;
  estimatedError: number;
}

/** The integrand is complex, infinite or undefined somewhere on the interval. */
class NonRealOrSingularError extends Error {}

/** Adaptive quadrature could not reach its tolerance (divergent or too oscillatory). */
class NotConvergedError extends Error {}

const QUADRATURE_TOLERANCE = 1e-10;
const QUADRATURE_ACCEPTED_ERROR = 1e-6;
const QUADRATURE_MAX_DEPTH = 50;
const QUADRATURE_MAX_EVALUATIONS = 200_000;

/**
 * Adaptive Simpson quadrature with Richardson extrapolation.
 *
 * Every sample must be a finite real number, otherwise a
 * `NonRealOrSingularError` is thrown. A `NotConvergedError` is thrown when the
 * evaluation budget runs out or the accumulated error estimate exceeds
 * `QUADRATURE_ACCEPTED_ERROR` relative to the result (a non-integrable
 * singularity inside the interval ends up here, because its neighbourhood
 * never converges).
 */
function integrateNumerically(
  node: MathNode,
  variable: string,
  lower: number,
  upper: number,
): Quadrature {
  const code = node.compile();
  let evaluations = 0;

  const f = (x: number): number => {
    evaluations++;
    if (evaluations > QUADRATURE_MAX_EVALUATIONS) {
      throw new NotConvergedError('evaluation budget exhausted');
    }
    let y: unknown;
    try {
      y = code.evaluate({ [variable]: x });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new NonRealOrSingularError(
        `integrand cannot be evaluated at ${variable} = ${x}: ${reason}`,
      );
    }
    if (typeof y !== 'number' || !Number.isFinite(y)) {
      throw new NonRealOrSingularError(
        `integrand is not a finite real number at ${variable} = ${x}`,
      );
    }
    return y;
  };

  const simpson = (
    a: number,
    fa: number,
    m: number,
    fm: number,
    b: number,
    fb: number,
    whole: number,
    tolerance: number,
    depth: number,
  ): Quadrature => {
    const leftMid = (a + m) / 2;
    const rightMid = (m + b) / 2;
    const fLeftMid = f(leftMid);
    const fRightMid = f(rightMid);
    const left = ((m - a) / 6) * (fa + 4 * fLeftMid + fm);
    const right = ((b - m) / 6) * (fm + 4 * fRightMid + fb);
    const delta = left + right - whole;
    if (depth >= QUADRATURE_MAX_DEPTH || Math.abs(delta) <= 15 * tolerance) {
      return { value: left + right + delta / 15, estimatedError: Math.abs(delta) / 15 };
    }
    const nextTolerance = Math.max(tolerance / 2, 1e-15);
    const l = simpson(a, fa, leftMid, fLeftMid, m, fm, left, nextTolerance, depth + 1);
    const r = simpson(m, fm, rightMid, fRightMid, b, fb, right, nextTolerance, depth + 1);
    return { value: l.value + r.value, estimatedError: l.estimatedError + r.estimatedError };
  };

  const fa = f(lower);
  const fb = f(upper);
  const mid = (lower + upper) / 2;
  const fm = f(mid);
  const whole = ((upper - lower) / 6) * (fa + 4 * fm + fb);
  const result = simpson(lower, fa, mid, fm, upper, fb, whole, QUADRATURE_TOLERANCE, 0);

  if (
    !Number.isFinite(result.value) ||
    result.estimatedError > QUADRATURE_ACCEPTED_ERROR * Math.max(1, Math.abs(result.value))
  ) {
    throw new NotConvergedError(
      `estimated error ${result.estimatedError} exceeds the accepted tolerance`,
    );
  }
  return result;
}

/** Maps a quadrature failure to the API error it stands for. */
function quadratureErrorResponse(error: unknown): ApiResponse<never> {
  if (error instanceof NonRealOrSingularError) {
    return createErrorResponse(
      `The integrand is not real and finite on the interval: ${error.message}`,
      'NON_REAL_OR_SINGULAR',
    );
  }
  if (error instanceof NotConvergedError) {
    return createErrorResponse(
      `Numeric integration did not converge (the integral may diverge): ${error.message}`,
      'NOT_CONVERGED',
    );
  }
  const errorMessage = error instanceof Error ? error.message : 'Integration error';
  return createErrorResponse(`Failed to compute integral: ${errorMessage}`, 'INTEGRATION_ERROR', {
    originalError: errorMessage,
  });
}

/**
 * Computes the arc length of a curve y = f(x) from a to b
 * Arc length = ∫[a,b] √(1 + (dy/dx)²) dx
 *
 * @param expression - Function f(x)
 * @param variable - Variable (typically 'x')
 * @param lower - Lower bound
 * @param upper - Upper bound
 * @returns Arc length as numeric value
 */
export async function computeArcLength(
  expression: string,
  variable: string,
  lower: number,
  upper: number,
): Promise<ApiResponse<number>> {
  const startTime = performance.now();

  let integrand: MathNode;
  try {
    const parsed = math.parse(expression);
    const derivative = math.derivative(parsed, variable);
    integrand = build(`sqrt(1 + ${wrap(derivative)} ^ 2)`);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return createErrorResponse(`Failed to compute arc length: ${errorMessage}`, 'ARC_LENGTH_ERROR');
  }

  try {
    const { value } = integrateNumerically(integrand, variable, lower, upper);
    return createSuccessResponse(value, performance.now() - startTime);
  } catch (error) {
    return quadratureErrorResponse(error);
  }
}

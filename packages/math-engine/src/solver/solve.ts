/**
 * Equation Solving Engine
 *
 * Supports:
 * 1. Linear equations: ax + b = 0
 * 2. Quadratic equations: ax² + bx + c = 0
 * 3. Higher-degree polynomial and transcendental equations, numerically: Newton-Raphson
 *    from a grid of starts, returning every distinct real root found near the initial guess
 *
 * The closed forms apply only to polynomial expressions (by structure); their coefficients are
 * read off by sampling degree + 1 points, so cancelled higher-degree terms are detected.
 */

import type { ExpressionNode, RelationalNode } from '../parser/ast';
import {
  createConstantNode,
  createOperatorNode,
  isConstantNode,
  isFunctionNode,
  isOperatorNode,
  isRelationalNode,
  isSymbolNode,
  isUnaryOperatorNode,
} from '../parser/ast';
import { evaluate } from '../parser/evaluator';
import { isRelationalExpression, parse, parseRelationSystem } from '../parser/parser';
import { differentiate } from '../symbolic/differentiate';
import { formatTraceNumber, type TraceCollector } from '../trace/step-trace';

/**
 * Immutable complex value for complex solutions.
 *
 * Unlike the `complex/` module's `Complex`, the constructor does not validate its parts and the
 * string form is the compact `a+bi` shown to students.
 */
export class Complex {
  readonly real: number;
  readonly imag: number;

  constructor(real: number, imag: number) {
    this.real = real;
    this.imag = imag;
  }

  toString(): string {
    if (this.imag === 0) return this.real.toString();
    if (this.real === 0) return `${this.imag}i`;
    const sign = this.imag > 0 ? '+' : '';
    return `${this.real}${sign}${this.imag}i`;
  }

  equals(other: Complex, tolerance = 1e-10): boolean {
    return (
      Math.abs(this.real - other.real) < tolerance && Math.abs(this.imag - other.imag) < tolerance
    );
  }
}

/**
 * Solution to an equation
 */
export interface Solution {
  value: number | Complex;
  multiplicity?: number;
}

/**
 * Solve linear equation: ax + b = 0
 * @returns Array of solutions
 */
function solveLinear(
  a: number,
  b: number,
  trace?: TraceCollector,
  expr?: ExpressionNode,
): Solution[] {
  if (trace && expr) {
    trace.emit('linear.coefficients', expr, expr, {
      a: formatTraceNumber(a),
      b: formatTraceNumber(b),
    });
  }

  if (Math.abs(a) < 1e-10) {
    if (Math.abs(b) < 1e-10) {
      // 0 = 0, infinite solutions
      if (trace && expr) trace.emit('linear.allReals', expr, expr);
      return [{ value: Number.POSITIVE_INFINITY, multiplicity: Number.POSITIVE_INFINITY }];
    }
    // 0 = b (b ≠ 0), no solution
    if (trace && expr) trace.emit('linear.noSolution', expr, expr, { b: formatTraceNumber(b) });
    return [];
  }

  const root = -b / a;
  if (trace && expr) {
    trace.emit('linear.divide', expr, createConstantNode(root), {
      a: formatTraceNumber(a),
      solution: formatTraceNumber(root),
    });
  }
  return [{ value: root, multiplicity: 1 }];
}

/**
 * Solve quadratic equation: ax² + bx + c = 0
 * @returns Array of solutions (may include complex numbers)
 */
function solveQuadratic(
  a: number,
  b: number,
  c: number,
  trace?: TraceCollector,
  expr?: ExpressionNode,
): Solution[] {
  if (Math.abs(a) < 1e-10) {
    return solveLinear(b, c, trace, expr);
  }

  const discriminant = b * b - 4 * a * c;

  if (trace && expr) {
    trace.emit('quadratic.coefficients', expr, expr, {
      a: formatTraceNumber(a),
      b: formatTraceNumber(b),
      c: formatTraceNumber(c),
    });
    trace.emit('quadratic.formula', expr, expr, {
      a: formatTraceNumber(a),
      b: formatTraceNumber(b),
      c: formatTraceNumber(c),
      discriminant: formatTraceNumber(discriminant),
    });
  }

  if (discriminant > 1e-10) {
    // Two real solutions
    const sqrtD = Math.sqrt(discriminant);
    const r1 = (-b + sqrtD) / (2 * a);
    const r2 = (-b - sqrtD) / (2 * a);
    if (trace && expr) {
      trace.emit('quadratic.evaluateRoots', expr, createConstantNode(r1), {
        r1: formatTraceNumber(r1),
        r2: formatTraceNumber(r2),
      });
    }
    return [
      { value: r1, multiplicity: 1 },
      { value: r2, multiplicity: 1 },
    ];
  }

  if (Math.abs(discriminant) < 1e-10) {
    // One repeated solution
    const root = -b / (2 * a);
    if (trace && expr) {
      trace.emit('quadratic.repeatedRoot', expr, createConstantNode(root), {
        r: formatTraceNumber(root),
      });
    }
    return [{ value: root, multiplicity: 2 }];
  }

  // Two complex solutions
  const real = -b / (2 * a);
  const imag = Math.sqrt(-discriminant) / (2 * a);
  if (trace && expr) {
    trace.emit('quadratic.complexRoots', expr, expr, {
      realPart: formatTraceNumber(real),
      imagPart: formatTraceNumber(imag),
      discriminant: formatTraceNumber(discriminant),
    });
  }
  return [
    { value: new Complex(real, imag), multiplicity: 1 },
    { value: new Complex(real, -imag), multiplicity: 1 },
  ];
}

/**
 * Structural polynomial degree of `expr` in `variable`.
 *
 * Returns the degree when the expression is built only from `+`, `-`, `*`, division by a
 * variable-free expression, and non-negative integer powers of polynomial bases; other symbols
 * and function calls on variable-free arguments count as constants (degree 0). Returns `null`
 * for anything else (`1/x`, `ln(x)`, `x^0.5`, …). The degree is an upper bound: terms that
 * cancel (`x^3 - x^3`) are not detected here; the coefficient extractors detect them.
 */
function polynomialDegree(expr: ExpressionNode, variable: string): number | null {
  if (isConstantNode(expr)) return 0;
  if (isSymbolNode(expr)) return expr.name === variable ? 1 : 0;
  if (isUnaryOperatorNode(expr)) return polynomialDegree(expr.args[0], variable);
  if (isFunctionNode(expr)) {
    return expr.args.every((arg) => polynomialDegree(arg, variable) === 0) ? 0 : null;
  }
  if (!isOperatorNode(expr)) return null;

  const [left, right] = expr.args;
  const dl = polynomialDegree(left, variable);
  const dr = polynomialDegree(right, variable);
  if (dl === null || dr === null) return null;

  switch (expr.op) {
    case '+':
    case '-':
      return Math.max(dl, dr);
    case '*':
      return dl + dr;
    case '/':
      return dr === 0 ? dl : null;
    case '^': {
      if (dr !== 0) return null;
      if (dl === 0) return 0;
      const exponent = evaluateAt(right, variable, 0);
      return Number.isInteger(exponent) && exponent >= 0 ? dl * exponent : null;
    }
    case '%':
      return dl === 0 && dr === 0 ? 0 : null;
  }
}

/**
 * Evaluate `expr` at `variable = x` as a real number; `NaN` when evaluation fails.
 */
function evaluateAt(expr: ExpressionNode, variable: string, x: number): number {
  try {
    const result = evaluate(expr, { variables: { [variable]: x } });
    return result.success ? Number(result.value) : Number.NaN;
  } catch {
    return Number.NaN;
  }
}

/**
 * Tolerance for the sampling cross-check of extracted coefficients, relative to the sample size.
 * The comparison is written as `!(diff <= tol)` so that a NaN difference fails it.
 */
function agrees(actual: number, expected: number): boolean {
  return Math.abs(actual - expected) <= 1e-9 * Math.max(1, Math.abs(actual), Math.abs(expected));
}

/**
 * Coefficients of ax + b for an expression of structural degree `degree`.
 * Samples at x = 0, 1 and cross-checks at x = 2..max(2, degree); every sample must be finite.
 * A polynomial of degree ≤ d is fixed by d + 1 samples, so a structurally higher-degree
 * expression whose higher terms cancel (`(x+1)^2 - x^2`) passes, and one whose terms do not
 * cancel fails.
 */
function extractLinearCoefficients(
  expr: ExpressionNode,
  variable: string,
  degree: number,
): { a: number; b: number } | null {
  const b = evaluateAt(expr, variable, 0);
  const ab = evaluateAt(expr, variable, 1);
  if (![b, ab].every(Number.isFinite)) return null;

  const a = ab - b;
  for (let k = 2; k <= Math.max(2, degree); k++) {
    if (!agrees(evaluateAt(expr, variable, k), a * k + b)) return null;
  }
  return { a, b };
}

/**
 * Coefficients of ax² + bx + c for an expression of structural degree `degree`.
 * Samples at x = 0, 1, 2 and cross-checks at x = 3..max(3, degree); every sample must be finite.
 * As for the linear case, d + 1 samples fix a polynomial of degree ≤ d, so cancelled higher
 * terms (`(x+1)^3 - x^3`) are detected.
 */
function extractQuadraticCoefficients(
  expr: ExpressionNode,
  variable: string,
  degree: number,
): { a: number; b: number; c: number } | null {
  const c = evaluateAt(expr, variable, 0);
  const v1 = evaluateAt(expr, variable, 1); // a + b + c
  const v2 = evaluateAt(expr, variable, 2); // 4a + 2b + c
  if (![c, v1, v2].every(Number.isFinite)) return null;

  // a + b = v1 - c and 4a + 2b = v2 - c give 2a = v2 + c - 2·v1.
  const a = (v2 + c - 2 * v1) / 2;
  const b = v1 - c - a;
  for (let k = 3; k <= Math.max(3, degree); k++) {
    if (!agrees(evaluateAt(expr, variable, k), a * k * k + b * k + c)) return null;
  }
  return { a, b, c };
}

/** Offsets from the initial guess tried when f or f' is undefined at the guess itself. */
const GUESS_NUDGES = [0, 1, -1, 0.5, -0.5, 0.1, -0.1, 2, -2, 5, -5] as const;

/** Half-width and step of the multi-start grid used by the automatic numerical fallback. */
const SCAN_HALF_WIDTH = 10;
const SCAN_STEP = 0.5;

/**
 * One Newton-Raphson run from `x0`: x_{n+1} = x_n - f(x_n)/f'(x_n).
 * Returns the root and the iteration count, or `null` when an iterate leaves the domain, the
 * derivative vanishes away from a root, the residual at the limit is not small, or the run
 * does not converge.
 */
function newton(
  expr: ExpressionNode,
  derivative: ExpressionNode,
  variable: string,
  x0: number,
  tolerance: number,
  maxIterations: number,
): { root: number; iterations: number } | null {
  let x = x0;
  for (let i = 0; i < maxIterations; i++) {
    const fx = evaluateAt(expr, variable, x);
    if (!Number.isFinite(fx)) return null;
    if (fx === 0) return { root: x, iterations: i };

    const fpx = evaluateAt(derivative, variable, x);
    if (!Number.isFinite(fpx) || Math.abs(fpx) < 1e-15) return null;

    const xNew = x - fx / fpx;
    if (!Number.isFinite(xNew)) return null;

    if (Math.abs(xNew - x) < tolerance) {
      const residual = evaluateAt(expr, variable, xNew);
      if (!(Math.abs(residual) <= 1e-6 * Math.max(1, Math.abs(fpx)))) return null;
      return { root: xNew, iterations: i + 1 };
    }
    x = xNew;
  }
  return null;
}

/**
 * Solve numerically by Newton-Raphson from `initialGuess`. When f or f' is undefined at the
 * guess, or the run from it fails, the guess is nudged (±1, ±0.5, ±0.1, ±2, ±5) and the first
 * converged root is returned.
 */
function solveNumerical(
  expr: ExpressionNode,
  variable: string,
  initialGuess = 0,
  trace?: TraceCollector,
  tolerance = 1e-10,
  maxIterations = 100,
): Solution[] {
  trace?.emit('numeric.newton', expr, expr, {
    initialGuess: formatTraceNumber(initialGuess),
  });
  const derivative = differentiate(expr, variable);

  for (const nudge of GUESS_NUDGES) {
    const run = newton(expr, derivative, variable, initialGuess + nudge, tolerance, maxIterations);
    if (run) {
      trace?.emit('numeric.converged', expr, createConstantNode(run.root), {
        root: formatTraceNumber(run.root),
        iterations: run.iterations,
      });
      return [{ value: run.root, multiplicity: 1 }];
    }
  }

  trace?.emit('numeric.failed', expr, expr);
  throw new Error('Numerical solving failed: Newton-Raphson did not converge');
}

/**
 * Automatic numerical fallback: Newton-Raphson from the nudged initial guesses and from a grid
 * of starts over [initialGuess - 10, initialGuess + 10], returning every distinct real root found
 * (roots within a relative 1e-4 are merged), sorted ascending. Throws when no start converges.
 */
function solveMultiStart(
  expr: ExpressionNode,
  variable: string,
  initialGuess: number,
  trace?: TraceCollector,
  tolerance = 1e-10,
  maxIterations = 100,
): Solution[] {
  trace?.emit('numeric.newton', expr, expr, {
    initialGuess: formatTraceNumber(initialGuess),
  });
  const derivative = differentiate(expr, variable);

  const starts: number[] = GUESS_NUDGES.map((nudge) => initialGuess + nudge);
  for (let offset = -SCAN_HALF_WIDTH; offset <= SCAN_HALF_WIDTH; offset += SCAN_STEP) {
    starts.push(initialGuess + offset);
  }

  const roots: number[] = [];
  for (const start of starts) {
    const run = newton(expr, derivative, variable, start, tolerance, maxIterations);
    if (!run) continue;
    // Newton converges slowly to a multiple root and stops at slightly different points from
    // different starts; points within a relative 1e-4 are the same root, and the one with the
    // smaller residual |f| is kept.
    const duplicate = roots.findIndex(
      (r) => Math.abs(r - run.root) <= 1e-4 * Math.max(1, Math.abs(r)),
    );
    if (duplicate !== -1) {
      const kept = roots[duplicate] as number;
      if (
        Math.abs(evaluateAt(expr, variable, run.root)) < Math.abs(evaluateAt(expr, variable, kept))
      ) {
        roots[duplicate] = run.root;
      }
      continue;
    }
    roots.push(run.root);
    trace?.emit('numeric.converged', expr, createConstantNode(run.root), {
      root: formatTraceNumber(run.root),
      iterations: run.iterations,
    });
  }

  if (roots.length === 0) {
    trace?.emit('numeric.failed', expr, expr);
    throw new Error('Numerical solving failed: Newton-Raphson did not converge');
  }
  return roots.sort((a, b) => a - b).map((value) => ({ value, multiplicity: 1 }));
}

/**
 * Find multiple solutions in a range by trying different initial guesses
 */
export function solveInRange(
  equation: string | ExpressionNode,
  variable: string,
  min: number,
  max: number,
  numGuesses = 10,
): Solution[] {
  const expr = typeof equation === 'string' ? parse(equation) : equation;
  const solutions: Solution[] = [];
  const step = (max - min) / numGuesses;

  for (let i = 0; i <= numGuesses; i++) {
    const guess = min + i * step;
    try {
      const sol = solveNumerical(expr, variable, guess);
      const firstSol = sol[0];
      if (!firstSol) continue;
      // Check if this is a new solution
      const isNew = !solutions.some((s) =>
        typeof s.value === 'number' && typeof firstSol.value === 'number'
          ? Math.abs(s.value - firstSol.value) < 1e-6
          : false,
      );
      if (isNew) {
        solutions.push(...sol);
      }
    } catch {}
  }

  return solutions.sort((a, b) => {
    const aVal = typeof a.value === 'number' ? a.value : a.value.real;
    const bVal = typeof b.value === 'number' ? b.value : b.value.real;
    return aVal - bVal;
  });
}

/**
 * Reduces an equation to the expression whose zeros are its solutions: `lhs = rhs` becomes
 * `lhs - rhs`, and an expression without a relation is taken as `expr = 0`. Equations go through
 * the shared relation parser, so `=` and `==` are both accepted; inequalities and chained
 * relations (`a = b = c`) are not single equations and throw a `RangeError`.
 */
function toZeroForm(equation: string | ExpressionNode): ExpressionNode {
  if (typeof equation === 'string') {
    if (!isRelationalExpression(equation)) return parse(equation);
    const relations = parseRelationSystem(equation);
    if (relations.length !== 1) {
      throw new RangeError(`solve() handles a single equation, not a chain: ${equation}`);
    }
    return relationToZeroForm(relations[0]!);
  }
  return isRelationalNode(equation) ? relationToZeroForm(equation) : equation;
}

function relationToZeroForm(relation: RelationalNode): ExpressionNode {
  if (relation.op !== '=') {
    throw new RangeError(`solve() handles equations only, not the relation '${relation.op}'`);
  }
  return createOperatorNode('-', 'subtract', [relation.args[0], relation.args[1]]);
}

/**
 * Solve an equation
 * @param equation - Equation string (`"x^2 - 4 = 0"`, `"x^2 == 4"` or just `"x^2 - 4"`) or AST; a
 *   relational node must be an equation. Inequalities and chained relations throw `RangeError`.
 * @param variable - Variable to solve for (default: 'x')
 * @param options - Solver options
 * @returns Array of solutions. Degree ≤ 2 polynomials get every root (complex included); the
 *   automatic numerical fallback returns every distinct real root found within ±10 of the
 *   initial guess; `method: 'numerical'` returns the single root Newton-Raphson reaches.
 *
 * @example
 * solve("x^2 - 4", "x") // [{ value: 2 }, { value: -2 }]
 * solve("x^2 + 1", "x") // [{ value: Complex(0, 1) }, { value: Complex(0, -1) }]
 */
export function solve(
  equation: string | ExpressionNode,
  variable = 'x',
  options: { method?: 'auto' | 'numerical'; initialGuess?: number; trace?: TraceCollector } = {},
): Solution[] {
  const { method = 'auto', initialGuess = 0, trace } = options;

  const expr = toZeroForm(equation);

  if (method === 'auto') {
    // Closed forms apply only to polynomials in the variable. The structural degree is an upper
    // bound (terms may cancel), so the extractors sample degree + 1 points and accept the
    // linear or quadratic form only when every sample agrees with it.
    const degree = polynomialDegree(expr, variable);
    if (degree !== null) {
      const linearCoeffs = extractLinearCoefficients(expr, variable, degree);
      if (linearCoeffs) {
        return solveLinear(linearCoeffs.a, linearCoeffs.b, trace, expr);
      }
      if (degree >= 2) {
        const quadraticCoeffs = extractQuadraticCoefficients(expr, variable, degree);
        if (quadraticCoeffs) {
          return solveQuadratic(
            quadraticCoeffs.a,
            quadraticCoeffs.b,
            quadraticCoeffs.c,
            trace,
            expr,
          );
        }
      }
    }

    return solveMultiStart(expr, variable, initialGuess, trace);
  }

  // Force numerical
  return solveNumerical(expr, variable, initialGuess, trace);
}

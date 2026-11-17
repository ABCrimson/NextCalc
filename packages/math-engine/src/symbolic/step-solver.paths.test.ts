/**
 * Tests for the step solver's variable handling, its per-type routing
 * (Integral, Limit, Factorization) and its LaTeX output.
 */

import { describe, expect, it } from 'vitest';
import type { ExpressionNode } from '../parser/ast';
import { evaluate } from '../parser/evaluator';
import { parse } from '../parser/parser';
import { differentiate } from './differentiate';
import { astToString } from './integrate';
import { ProblemType, StepCategory, type StepSolution, solveWithSteps } from './step-solver';

function answerNode(solution: StepSolution): ExpressionNode {
  const { answer } = solution;
  if (typeof answer === 'number' || Array.isArray(answer)) {
    throw new Error('expected an expression answer');
  }
  return answer as ExpressionNode;
}

function valueAt(node: ExpressionNode, variables: Record<string, number>): number {
  const result = evaluate(node, { variables });
  if (!result.success) throw new Error(`evaluation failed for ${astToString(node)}`);
  return Number(result.value);
}

describe('solveWithSteps — differentiation variable', () => {
  it('differentiates x*y with respect to y when the problem says d/dy', () => {
    const solution = solveWithSteps('d/dy x*y', ProblemType.Derivative);
    const answer = answerNode(solution);
    // d/dy (x*y) = x: equal to x at several points, independent of y
    for (const [x, y] of [
      [2, 5],
      [-3, 0.5],
      [7, -1],
    ] as const) {
      expect(valueAt(answer, { x, y })).toBeCloseTo(x, 12);
    }
    expect(solution.steps.at(-1)?.latex).toContain("f'(y)");
  });

  it('differentiates t^2 with respect to t (d/dt t^2 = 2t)', () => {
    const answer = answerNode(solveWithSteps('d/dt t^2', ProblemType.Derivative));
    expect(valueAt(answer, { t: 3 })).toBeCloseTo(6, 12);
    expect(valueAt(answer, { t: -1.5 })).toBeCloseTo(-3, 12);
  });

  it('honours an explicit variable option over the default', () => {
    const answer = answerNode(solveWithSteps('x*y^2', ProblemType.Derivative, { variable: 'y' }));
    // d/dy (x*y^2) = 2xy
    expect(valueAt(answer, { x: 2, y: 3 })).toBeCloseTo(12, 12);
  });

  it('infers the single free variable when none is stated', () => {
    const answer = answerNode(solveWithSteps('sin(t)', ProblemType.Derivative));
    expect(valueAt(answer, { t: 0.4 })).toBeCloseTo(Math.cos(0.4), 12);
  });

  it('matches the quick-result differentiate() for the chosen variable', () => {
    const expr = 'x^2*y + y^3';
    const quick = differentiate(parse(expr), 'y');
    const stepped = answerNode(solveWithSteps(expr, ProblemType.Derivative, { variable: 'y' }));
    for (const [x, y] of [
      [1, 2],
      [-2, 0.3],
    ] as const) {
      expect(valueAt(stepped, { x, y })).toBeCloseTo(valueAt(quick, { x, y }), 12);
    }
  });
});

describe('solveWithSteps — equation variable', () => {
  it("solves 'y^2 = 4' for y", () => {
    const solution = solveWithSteps('y^2 = 4', ProblemType.Equation, { variable: 'y' });
    const roots = (solution.answer as ReadonlyArray<{ value: unknown }>)
      .map((s) => s.value as number)
      .sort((a, b) => a - b);
    expect(roots).toEqual([-2, 2]);
  });

  it("infers t for '2*t + 1 = 7'", () => {
    const solution = solveWithSteps('2*t + 1 = 7');
    const roots = (solution.answer as ReadonlyArray<{ value: unknown }>).map((s) => s.value);
    expect(roots).toEqual([3]);
  });
});

describe('solveWithSteps — problem-type routing', () => {
  it('integrates rather than simplifies for ProblemType.Integral', () => {
    const solution = solveWithSteps('3*x^2 + 2*x', ProblemType.Integral);
    expect(solution.problemType).toBe(ProblemType.Integral);
    expect(solution.steps.some((s) => s.category === StepCategory.Integration)).toBe(true);
    // F(x) = x^3 + x^2 (closed form): F(2) - F(0) = 12
    const answer = answerNode(solution);
    expect(valueAt(answer, { x: 2 }) - valueAt(answer, { x: 0 })).toBeCloseTo(12, 10);
    expect(solution.steps.at(-1)?.latex).toContain('+ C');
    expect(solution.steps.map((s) => s.explanation).join(' ')).not.toContain(
      'most simplified form',
    );
  });

  it('integrates with respect to the stated variable', () => {
    const solution = solveWithSteps('cos(t)', ProblemType.Integral, { variable: 't' });
    // ∫cos(t) dt = sin(t): F(π/2) - F(0) = 1
    const answer = answerNode(solution);
    expect(valueAt(answer, { t: Math.PI / 2 }) - valueAt(answer, { t: 0 })).toBeCloseTo(1, 12);
  });

  it("auto-detects 'integrate x^2' as an integral", () => {
    const solution = solveWithSteps('integrate x^2');
    expect(solution.problemType).toBe(ProblemType.Integral);
    // ∫x^2 dx = x^3/3: F(3) - F(0) = 9
    const answer = answerNode(solution);
    expect(valueAt(answer, { x: 3 }) - valueAt(answer, { x: 0 })).toBeCloseTo(9, 10);
  });

  it("factors 'factor x^2-1' instead of parsing 'factor' as a symbol", () => {
    const solution = solveWithSteps('factor x^2-1');
    expect(solution.problemType).toBe(ProblemType.Factorization);
    const answer = answerNode(solution);
    expect(astToString(answer)).not.toContain('factor');
    // The factored form equals x^2 - 1 everywhere
    for (const x of [-3, 0, 0.5, 4]) {
      expect(valueAt(answer, { x })).toBeCloseTo(x * x - 1, 12);
    }
    expect(solution.steps.some((s) => s.category === StepCategory.Factorization)).toBe(true);
  });

  it('routes ProblemType.Limit to the limit solver', () => {
    const solution = solveWithSteps('lim x->0 sin(x)/x', ProblemType.Limit);
    expect(solution.problemType).toBe(ProblemType.Limit);
    expect(solution.answer).toBe(1);
    expect(solution.steps.every((s) => s.category !== StepCategory.Simplification)).toBe(true);
  });

  it('auto-detects a limit and honours a one-sided point', () => {
    const solution = solveWithSteps('lim x->0+ 1/x');
    expect(solution.problemType).toBe(ProblemType.Limit);
    expect(solution.answer).toBe(Number.POSITIVE_INFINITY);
  });

  it('throws for a limit without an approach point', () => {
    expect(() => solveWithSteps('sin(x)/x', ProblemType.Limit)).toThrow(/approach point/);
  });
});

describe('solveWithSteps — LaTeX output', () => {
  it('renders unary minus instead of ?', () => {
    const solution = solveWithSteps('-x + 0', ProblemType.Simplification);
    for (const step of solution.steps) {
      expect(step.latex ?? '').not.toContain('?');
    }
    expect(solution.steps[0]?.latex).toContain('-x');
  });

  it('parenthesises the right operand of a subtraction', () => {
    const solution = solveWithSteps('a - (b + c)', ProblemType.Simplification);
    expect(solution.steps[0]?.latex).toBe('a - \\left(b + c\\right)');
  });

  it('shows complex roots from the numerical path with their imaginary parts', () => {
    // log(e) = 1 sends x^2 + 1 = 0 down the Newton path; its roots are ±i
    const solution = solveWithSteps('x^2 + log(e) = 0');
    const values = (
      solution.answer as ReadonlyArray<{ value: { real: number; imag: number } }>
    ).map((s) => s.value);
    expect(values.map((v) => Math.abs(v.real))).toEqual([0, 0]);
    expect(values.map((v) => v.imag)).toEqual([1, -1]);
    const converged = solution.steps.find((s) => s.ruleId === 'numeric.converged');
    expect(converged?.latex).toBe('x = i, \\quad x = -i');
    expect(converged?.explanation).toContain('x = i, x = -i');
  });
});

describe('solveWithSteps — scale-invariant degree detection', () => {
  const sortedRealRoots = (solution: StepSolution): number[] =>
    (solution.answer as ReadonlyArray<{ value: unknown }>)
      .map((s) => s.value as number)
      .sort((a, b) => a - b);

  it('solves 1e-9*x^2 - 1e-9 = 0 as the quadratic it is (roots ±1)', () => {
    // Same roots as x^2 - 1 = 0; every finite difference is below 1e-8
    const solution = solveWithSteps('1e-9*x^2 - 1e-9 = 0', ProblemType.Equation, {
      variable: 'x',
    });
    expect(solution.steps.some((s) => s.ruleId === 'quadratic.coefficients')).toBe(true);
    const roots = sortedRealRoots(solution);
    expect(roots).toHaveLength(2);
    expect(roots[0]).toBeCloseTo(-1, 9);
    expect(roots[1]).toBeCloseTo(1, 9);
  });

  it('solves 1e9*x^2 + 0.1*x - 3 = 0 as a quadratic with the closed-form roots', () => {
    const solution = solveWithSteps('1e9*x^2 + 0.1*x - 3 = 0', ProblemType.Equation, {
      variable: 'x',
    });
    expect(solution.steps.some((s) => s.ruleId === 'quadratic.coefficients')).toBe(true);
    // x = (-b ± sqrt(b^2 - 4ac)) / 2a with a = 1e9, b = 0.1, c = -3
    const a = 1e9;
    const b = 0.1;
    const c = -3;
    const sqrtD = Math.sqrt(b * b - 4 * a * c);
    const expected = [(-b - sqrtD) / (2 * a), (-b + sqrtD) / (2 * a)];
    const roots = sortedRealRoots(solution);
    expect(roots).toHaveLength(2);
    expect(roots[0]! / expected[0]!).toBeCloseTo(1, 6);
    expect(roots[1]! / expected[1]!).toBeCloseTo(1, 6);
  });

  it('solves x^2 - 10000000000 = 0 as a quadratic (roots ±1e5), not as linear', () => {
    // A large constant term must not hide the x^2 term: closed form x = ±sqrt(1e10)
    const solution = solveWithSteps('x^2 - 10000000000 = 0', ProblemType.Equation, {
      variable: 'x',
    });
    expect(solution.steps.some((s) => s.ruleId === 'quadratic.coefficients')).toBe(true);
    const roots = sortedRealRoots(solution);
    expect(roots).toHaveLength(2);
    expect(roots[0]! / -Math.sqrt(1e10)).toBeCloseTo(1, 9);
    expect(roots[1]! / Math.sqrt(1e10)).toBeCloseTo(1, 9);
  });

  it('classifies x^3 - 1000000000000 = 0 as a cubic, not as linear', () => {
    const solution = solveWithSteps('x^3 - 1000000000000 = 0', ProblemType.Equation, {
      variable: 'x',
    });
    expect(solution.steps.some((s) => s.description === 'Linear equation (degree 1)')).toBe(false);
    expect(solution.steps.some((s) => s.ruleId === 'equation.classify.cubic')).toBe(true);
  });
});

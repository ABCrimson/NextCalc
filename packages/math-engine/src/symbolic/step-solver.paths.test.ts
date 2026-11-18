/**
 * Tests for the step solver's variable handling, its per-type routing
 * (Integral, Limit, Factorization) and its LaTeX output.
 */

import { describe, expect, it } from 'vitest';
import type { ExpressionNode } from '../parser/ast';
import { evaluate } from '../parser/evaluator';
import { parse } from '../parser/parser';
import type { Solution } from '../solver/solve';
import { differentiate } from './differentiate';
import { astToString } from './integrate';
import { ProblemType, StepCategory, type StepSolution, solveWithSteps } from './step-solver';

function answerNode(solution: StepSolution): ExpressionNode {
  if (solution.problemType === ProblemType.Equation || solution.problemType === ProblemType.Limit) {
    throw new Error(`expected an expression answer, got a ${solution.problemType} result`);
  }
  return solution.answer;
}

/** The roots of an equation whose answer is a root set. */
function equationRoots(solution: StepSolution): readonly Solution[] {
  if (solution.problemType !== ProblemType.Equation) {
    throw new Error(`expected an equation, got ${solution.problemType}`);
  }
  if (solution.answer.kind !== 'set') {
    throw new Error(`expected a root set, got ${solution.answer.kind}`);
  }
  return solution.answer.roots;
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
    const roots = equationRoots(solution)
      .map((s) => s.value as number)
      .sort((a, b) => a - b);
    expect(roots).toEqual([-2, 2]);
  });

  it("infers t for '2*t + 1 = 7'", () => {
    const solution = solveWithSteps('2*t + 1 = 7');
    expect(equationRoots(solution).map((s) => s.value)).toEqual([3]);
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
    expect(solution.answer).toMatchObject({ kind: 'finite', value: 1 });
    expect(solution.steps.every((s) => s.category !== StepCategory.Simplification)).toBe(true);
  });

  it('auto-detects a limit and honours a one-sided point', () => {
    const solution = solveWithSteps('lim x->0+ 1/x');
    expect(solution.problemType).toBe(ProblemType.Limit);
    expect(solution.answer).toMatchObject({ kind: 'infinite', sign: 1 });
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

  it('shows complex roots with their imaginary parts', () => {
    // log(e) = 1 is a constant evaluated in floating point: x^2 + 1 = 0 is a quadratic whose
    // inexact coefficient leaves the set incomplete; its roots are ±i
    const solution = solveWithSteps('x^2 + log(e) = 0');
    expect(solution.answer).toMatchObject({ kind: 'set', complete: false });
    const values = equationRoots(solution).map((s) => s.value);
    expect(values.map((v) => (typeof v === 'number' ? v : Math.abs(v.real)))).toEqual([0, 0]);
    expect(values.map((v) => (typeof v === 'number' ? 0 : v.imag))).toEqual([1, -1]);
    const final = solution.steps.at(-1);
    expect(final?.latex).toBe('x = i \\;,\\quad x = -i');
    expect(final?.explanation).toContain('x = i \\;,\\quad x = -i');
  });
});

describe('solveWithSteps — scale-invariant degree detection', () => {
  const sortedRealRoots = (solution: StepSolution): number[] =>
    equationRoots(solution)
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

describe('solveWithSteps — equations are parsed as one relation (me-symbolic-38)', () => {
  it('rejects an inequality and a chained equation with a RangeError instead of splitting on =', () => {
    expect(() => solveWithSteps('x <= 2')).toThrow(RangeError);
    expect(() => solveWithSteps('x >= 2', ProblemType.Equation)).toThrow(/equations only/);
    expect(() => solveWithSteps('x = 2 = 3')).toThrow(RangeError);
  });

  it('accepts == as equality, as solve() does', () => {
    expect(equationRoots(solveWithSteps('2*x == 6')).map((s) => s.value)).toEqual([3]);
  });

  it('takes an equation without a relation as expr = 0', () => {
    const roots = equationRoots(solveWithSteps('x^2 - 9', ProblemType.Equation))
      .map((s) => s.value as number)
      .sort((a, b) => a - b);
    expect(roots).toEqual([-3, 3]);
  });

  it('reports 0*x = 0 as all reals and 0*x = 1 as no solution, never as a root', () => {
    const identity = solveWithSteps('0*x = 0', ProblemType.Equation, { variable: 'x' });
    expect(identity.answer).toEqual({ kind: 'allReals' });
    expect(identity.steps.at(-1)?.ruleId).toBe('linear.allReals');
    expect(identity.steps.some((s) => s.ruleId === 'answer.single')).toBe(false);

    const contradiction = solveWithSteps('0*x = 1', ProblemType.Equation, { variable: 'x' });
    expect(contradiction.answer).toEqual({ kind: 'none' });
    expect(contradiction.steps.map((s) => s.ruleId)).toContain('linear.noSolution');
    expect(contradiction.steps.at(-1)?.ruleId).toBe('answer.none');
  });

  it('marks numerical roots incomplete and reports an empty search as numeric.failed', () => {
    // A quartic has no closed form here; (x-1)(x-2)(x-3)(x-4)
    const quartic = solveWithSteps('x^4 - 10*x^3 + 35*x^2 - 50*x + 24 = 0');
    expect(quartic.answer).toMatchObject({ kind: 'set', complete: false });
    const roots = equationRoots(quartic)
      .map((s) => s.value as number)
      .sort((a, b) => a - b);
    expect(roots).toHaveLength(4);
    [1, 2, 3, 4].forEach((r, i) => {
      expect(roots[i]).toBeCloseTo(r, 8);
    });

    const noRoot = solveWithSteps('exp(x) = -1');
    expect(noRoot.answer).toEqual({ kind: 'set', roots: [], complete: false });
    expect(noRoot.steps.map((s) => s.ruleId)).toContain('numeric.failed');
    expect(noRoot.steps.at(-1)?.category).toBe(StepCategory.FinalAnswer);
  });

  it('never claims completeness when the variable sits inside a function', () => {
    const absOne = solveWithSteps('abs(x) = 1');
    expect(absOne.answer).toMatchObject({ kind: 'set', complete: false });
    const floorHalf = solveWithSteps('floor(x) = 0.5');
    expect(floorHalf.answer).toMatchObject({ kind: 'set', complete: false });
    const absSelf = solveWithSteps('abs(x) = x');
    expect(absSelf.answer).not.toEqual({ kind: 'allReals' });
  });

  it('x/(x-1) = 1/(x-1): the cleared numerator x - 1 has only the excluded root 1, so no solution', () => {
    // (x - 1)/(x - 1) = 0 has no solution: the numerator vanishes only at the pole
    const solution = solveWithSteps('x/(x-1) = 1/(x-1)');
    expect(solution.answer).toEqual({ kind: 'none' });
    expect(solution.steps.find((s) => s.ruleId === 'rational.extraneousExcluded')?.params).toEqual({
      root: '1',
      variable: 'x',
    });
    expect(solution.steps.at(-1)?.ruleId).toBe('answer.none');
  });

  it('abs(x) = -1 has no root: abs is not classified as linear by sampling', () => {
    const solution = solveWithSteps('abs(x) = -1');
    expect(solution.answer).toEqual({ kind: 'set', roots: [], complete: false });
    expect(solution.steps.some((s) => s.ruleId?.startsWith('linear.') === true)).toBe(false);
  });

  it('abs(x) = 1 finds both roots, -1 and 1', () => {
    const roots = equationRoots(solveWithSteps('abs(x) = 1'))
      .map((root) => (typeof root.value === 'number' ? root.value : Number.NaN))
      .toSorted((a, b) => a - b);
    expect(roots).toHaveLength(2);
    expect(roots[0]).toBeCloseTo(-1, 9);
    expect(roots[1]).toBeCloseTo(1, 9);
  });

  it('(x^2-1)/(x-1) = 2 excludes the near-pole candidate at x = 1', () => {
    // (x^2-1)/(x-1) = x + 1 for x != 1, so x + 1 = 2 gives only x = 1,
    // which the domain x != 1 excludes: the equation has no solution.
    const solution = solveWithSteps('(x^2-1)/(x-1) = 2');
    expect(solution.answer).toEqual({ kind: 'none' });
    expect(solution.steps.map((s) => s.ruleId)).toContain('rational.extraneousExcluded');
  });

  it('detects the trigonometric family from the tree: tan(x) = 1 names tan', () => {
    const solution = solveWithSteps('tan(x) = 1');
    expect(solution.steps.some((s) => s.ruleId === 'equation.classify.trigonometric')).toBe(true);
    expect(solution.steps.find((s) => s.ruleId === 'trig.identify')?.params?.['fn']).toBe('tan');
  });
});

describe('solveWithSteps — classification is structural, candidates are checked in the original equation', () => {
  const classifyRule = (solution: StepSolution): string | undefined =>
    solution.steps.find((s) => s.ruleId?.startsWith('equation.classify.') === true)?.ruleId;
  const realRoots = (solution: StepSolution): number[] =>
    equationRoots(solution)
      .map((root) => (typeof root.value === 'number' ? root.value : Number.NaN))
      .toSorted((a, b) => a - b);

  it('classifies a variable exponent as exponential, not as a sampled polynomial degree', () => {
    const solution = solveWithSteps('2^x = 8');
    expect(classifyRule(solution)).toBe('equation.classify.exponential');
    // 2^3 = 8
    const roots = realRoots(solution);
    expect(roots).toHaveLength(1);
    expect(roots[0]).toBeCloseTo(3, 9);
  });

  it('classifies a non-integer power of x as non-polynomial and a negative one as rational', () => {
    const half = solveWithSteps('x^0.5 = 2');
    expect(classifyRule(half)).toBe('equation.classify.transcendental');
    // 4^0.5 = 2
    expect(realRoots(half)[0]).toBeCloseTo(4, 9);

    // x^(-1) - 2 is the rational function (1 - 2x)/x
    const reciprocal = solveWithSteps('x^(-1) = 2');
    expect(classifyRule(reciprocal)).toBe('equation.classify.rational');
    // 0.5^(-1) = 2
    expect(realRoots(reciprocal)[0]).toBeCloseTo(0.5, 9);

    // Control: an integer power stays on the closed-form quadratic path
    const square = solveWithSteps('x^2 = 4');
    expect(classifyRule(square)).toBe('equation.classify.quadratic');
    expect(square.answer).toEqual({
      kind: 'set',
      roots: expect.any(Array),
      complete: true,
    });
    expect(realRoots(square)).toEqual([-2, 2]);
  });

  it('a pole test that does not depend on the scale of the denominator keeps valid roots', () => {
    // d = x - 3000.001 is 0.001 away from the root 3000 and its pole is 0.001 from it.
    expect(realRoots(solveWithSteps('(x - 3000)/(x - 3000.001) = 0'))[0]).toBeCloseTo(3000, 9);
    // d = 1e-7 * x has |d(2)| = 2e-7 but a zero 2 away.
    expect(realRoots(solveWithSteps('(x-2)/(0.0000001*x) = 0'))[0]).toBeCloseTo(2, 9);
    // d = x - 5e-7 has its zero 5e-7 from the root 0.
    expect(realRoots(solveWithSteps('x/(x - 0.0000005) = 0'))[0]).toBeCloseTo(0, 9);
  });

  it('x^2/x = 0: the cleared numerator x^2 has only the root 0, which the denominator x excludes (0/0)', () => {
    const solution = solveWithSteps('x^2/x = 0');
    expect(solution.answer).toEqual({ kind: 'none' });
    const excluded = solution.steps.find((s) => s.ruleId === 'rational.extraneousExcluded');
    expect(excluded?.params).toEqual({ root: '0', variable: 'x' });
    expect(solution.steps.at(-1)?.ruleId).toBe('answer.none');
  });

  it('x^(1/2)*x^(1/2) = -1: simplify gives x = -1, where the real square root is undefined', () => {
    const solution = solveWithSteps('x^(1/2)*x^(1/2) = -1');
    // The equation as written is no polynomial or rational function, so no answer is definitive
    expect(solution.answer).toEqual({ kind: 'set', roots: [], complete: false });
    expect(solution.steps.find((s) => s.ruleId === 'equation.rootExcluded')?.params).toEqual({
      root: '-1',
      variable: 'x',
    });
  });

  it('tan(x)*cos(x) = 1 and cot(x)*sin(x) = 1 keep no root at a pole of tan or cot', () => {
    // tan(x)·cos(x) = sin(x) needs cos(x) ≠ 0, and sin(x) = 1 only where cos(x) = 0;
    // cot(x)·sin(x) = cos(x) needs sin(x) ≠ 0, and cos(x) = 1 only where sin(x) = 0.
    for (const equation of ['tan(x)*cos(x) = 1', 'cot(x)*sin(x) = 1']) {
      const solution = solveWithSteps(equation);
      expect(equationRoots(solution), equation).toEqual([]);
      expect(
        solution.steps.some((s) => s.ruleId === 'equation.rootExcluded'),
        equation,
      ).toBe(true);
    }
  });

  it('(x + 10^16)^4 = 10^64: rejects the points where the float evaluation cancels to 0', () => {
    // A quartic goes to Newton, which evaluates (x + 1e16)^4 - 1e64 in doubles: for |x| < 1 the
    // sum x + 1e16 rounds to 1e16 and f is exactly 0, so every start there "converges". The
    // original equation is a polynomial, evaluated exactly at each candidate: f(r) = 4e48·r + ...
    // rejects every r ≠ 0, and x = 0 (a true root) stays. The other real root, -2e16, is beyond
    // the search, so the set is incomplete.
    const solution = solveWithSteps('(x + 10^16)^4 - 10^64 = 0');
    const rejected = solution.steps.filter((s) => s.ruleId === 'equation.rootRejected');
    expect(rejected.length).toBeGreaterThan(10);
    for (const step of rejected) expect(Number(step.params?.['root'])).not.toBe(0);
    expect(solution.answer).toEqual({
      kind: 'set',
      roots: [{ value: 0, multiplicity: 1 }],
      complete: false,
    });
  });

  it('(x + 10^16)^2 - 10^32 + 0*abs(x) = 0: a root the float check cannot decide is unconfirmed', () => {
    // simplify drops 0*abs(x), so the quadratic x^2 + 2e16·x gives {0, -2e16}; the equation as
    // written is not a polynomial and is evaluated in doubles, where at x = 0 the rounding of
    // the 1e32-sized terms swamps any slope: x = 0 is neither kept nor rejected.
    const solution = solveWithSteps('(x + 10^16)^2 - 10^32 + 0*abs(x) = 0');
    const unconfirmed = solution.steps.filter((s) => s.operation === 'Unconfirmed root');
    expect(unconfirmed.map((s) => s.description)).toEqual(['x = 0 cannot be confirmed']);
    // localized like every shown step (ruling 49)
    expect(unconfirmed.map((s) => [s.ruleId, s.params])).toEqual([
      ['equation.rootUnconfirmed', { root: '0', variable: 'x' }],
    ]);
    expect(solution.answer).toEqual({
      kind: 'set',
      roots: [{ value: -2e16, multiplicity: 1 }],
      complete: false,
    });
  });

  it('keeps the roots that satisfy the original equation: sin(x)/x = 0 never returns x = 0', () => {
    const roots = realRoots(solveWithSteps('sin(x)/x = 0'));
    expect(roots.length).toBeGreaterThan(0);
    for (const root of roots) {
      expect(Math.abs(root)).toBeGreaterThan(1);
      // Every kept root is a non-zero multiple of pi
      expect(Math.abs(root / Math.PI - Math.round(root / Math.PI))).toBeLessThan(1e-9);
    }
  });

  it('a rational equation whose numerator is identically zero is no root set: x/x = 1, 1/(x-1) = 1/(x-1)', () => {
    // Each holds everywhere except at a pole (x = 0, x = 1), so allReals would be false
    expect(solveWithSteps('x/x = 1').answer).toEqual({ kind: 'set', roots: [], complete: false });
    expect(solveWithSteps('1/(x-1) = 1/(x-1)').answer).toEqual({
      kind: 'set',
      roots: [],
      complete: false,
    });
  });

  it('never answers all reals when the equation as written is undefined somewhere: (1/x)^0 = 1, 0*x^(-1) = 0', () => {
    // Each residual is 0 wherever it is defined, and undefined at a pole (x = 0, 3, ±2), so
    // allReals would be false; a variable base under a constant natural exponent stays total
    const holes = [
      '(1/x)^0 = 1',
      '(x^(-1))^0 = 1',
      '0*x^(-1) = 0',
      '0/(1/x) = 0',
      '(1/(x-3))^0 = 1',
      '(1/(x^2-4))^0 = 1',
      '(x/x)^0 = 1',
      '(x-x)/(1/x) = 0',
      'x^(-2)*0 + 1 = 1',
    ];
    for (const equation of holes) {
      expect([equation, solveWithSteps(equation, ProblemType.Equation).answer]).toEqual([
        equation,
        { kind: 'set', roots: [], complete: false },
      ]);
    }
    for (const equation of ['0*x = 0', 'x^0 = 1', '(x+1)^2 = x^2 + 2*x + 1']) {
      expect([equation, solveWithSteps(equation, ProblemType.Equation).answer]).toEqual([
        equation,
        { kind: 'allReals' },
      ]);
    }
  });

  it('an inexact equation that is 0 within rounding makes no claim: pi + 10^-15 = pi', () => {
    // pi + 10^-15 - pi is 8.9e-16 in floats and 10^-15 exactly; the coefficients carry pi in
    // floating point, so neither all reals nor a numerical root list is an answer
    const inexact = [
      'pi + 10^-15 = pi',
      'sqrt(2) = 1.4142135623730951',
      'pi = 3.141592653589793',
      'sqrt(2)^2 = 2',
    ];
    for (const equation of inexact) {
      const solution = solveWithSteps(equation, ProblemType.Equation, { variable: 'x' });
      expect([equation, solution.answer]).toEqual([
        equation,
        { kind: 'set', roots: [], complete: false },
      ]);
      expect([equation, solution.steps.some((s) => s.ruleId === 'numeric.newton')]).toEqual([
        equation,
        false,
      ]);
      expect(solution.steps.at(-1)?.category).toBe(StepCategory.FinalAnswer);
      // the undecided step is localized like every shown step (ruling 49)
      const undecided = solution.steps.filter((s) => s.operation === 'Undecided');
      expect([equation, undecided.map((s) => [s.ruleId, s.params])]).toEqual([
        equation,
        [['linear.undecided', { variable: 'x' }]],
      ]);
    }
    for (const equation of ['0*x = 0', 'x^3 - x^3 = 0']) {
      expect([equation, solveWithSteps(equation, ProblemType.Equation).answer]).toEqual([
        equation,
        { kind: 'allReals' },
      ]);
    }
  });

  it('a degree-1 equation whose root overflows is not "undecided": 10^-300*x + 10^300 = 0', () => {
    // a = 1e-300 is not 0, so the variable does not cancel; the root 1e600 is no float, the set
    // stays empty and incomplete, and the steps are the linear isolate path's
    const solution = solveWithSteps('10^-300*x + 10^300 = 0', ProblemType.Equation, {
      variable: 'x',
    });
    expect(solution.steps.some((s) => s.operation === 'Undecided')).toBe(false);
    expect(solution.answer).toEqual({ kind: 'set', roots: [], complete: false });
  });

  it('an equation that is no polynomial or rational function as written gets no definitive answer', () => {
    // (x^4)^(1/2) = x^2 >= 0 never equals -1; simplify's x^2 + 1 = 0 would give the false roots ±i
    const evenRoot = solveWithSteps('(x^4)^(1/2) = -1');
    expect(evenRoot.answer).toMatchObject({ kind: 'set', complete: false });
    expect(equationRoots(evenRoot).every((root) => typeof root.value === 'number')).toBe(true);
    // x = -2 solves (x^3)^(1/3) = -2 over the reals, so 'none' would be false
    expect(solveWithSteps('(x^3)^(1/3) = -2').answer).not.toEqual({ kind: 'none' });
  });

  it('a rational equation whose only candidates are poles still has no solution: x^2/x = 0, (x^2-1)/(x-1) = 2', () => {
    expect(solveWithSteps('x^2/x = 0').answer).toEqual({ kind: 'none' });
    expect(solveWithSteps('(x^2-1)/(x-1) = 2').answer).toEqual({ kind: 'none' });
  });
});

describe('solveWithSteps — degree and coefficients come from the structure, not from samples', () => {
  const classifyRule = (solution: StepSolution): string | undefined =>
    solution.steps.find((s) => s.ruleId?.startsWith('equation.classify.') === true)?.ruleId;
  const realRoots = (solution: StepSolution): number[] =>
    equationRoots(solution)
      .flatMap((root) => (typeof root.value === 'number' ? [root.value] : []))
      .toSorted((p, q) => p - q);
  /** |p(r)| ≤ 16 ε Σ |a_i| |r|^i for ascending float coefficients (Horner, its own error inside the bound). */
  const nearRoot = (coefficients: readonly number[], r: number): boolean => {
    const value = coefficients.reduceRight((acc, a) => acc * r + a, 0);
    const scale = coefficients.reduce((sum, a, i) => sum + Math.abs(a) * Math.abs(r) ** i, 0);
    return Math.abs(value) <= 16 * Number.EPSILON * scale;
  };

  it('x^2 + x = 10^17 is a quadratic with two real roots, not a linear equation with none', () => {
    const solution = solveWithSteps('x^2 + x = 10^17');
    expect(classifyRule(solution)).toBe('equation.classify.quadratic');
    expect(solution.answer).toMatchObject({ kind: 'set', complete: true });
    const roots = realRoots(solution);
    expect(roots).toHaveLength(2);
    // x = (-1 ± sqrt(1 + 4e17)) / 2
    expect(roots[0]! / ((-1 - Math.sqrt(1 + 4e17)) / 2)).toBeCloseTo(1, 12);
    expect(roots[1]! / ((-1 + Math.sqrt(1 + 4e17)) / 2)).toBeCloseTo(1, 12);
    for (const r of roots) expect(nearRoot([-1e17, 1, 1], r)).toBe(true);
  });

  it('x^3 + 3x = 10^17 is a cubic with one real root near 464158.88', () => {
    const solution = solveWithSteps('x^3 + 3*x = 10^17');
    expect(classifyRule(solution)).toBe('equation.classify.cubic');
    expect(solution.answer).toMatchObject({ kind: 'set', complete: true });
    const roots = realRoots(solution);
    expect(roots).toHaveLength(1);
    // cbrt(1e17) = 464158.883361278; the 3x term moves the root by -1/x² · x ≈ -2.2e-6
    expect(roots[0]).toBeCloseTo(464158.883361278 - 1 / 464158.883361278, 6);
    expect(nearRoot([-1e17, 3, 0, 1], roots[0]!)).toBe(true);
    expect(equationRoots(solution)).toHaveLength(3);
  });

  it('x^2 + 3x = 10^15 is a quadratic', () => {
    const solution = solveWithSteps('x^2 + 3*x = 10^15');
    expect(classifyRule(solution)).toBe('equation.classify.quadratic');
    expect(solution.answer).toMatchObject({ kind: 'set', complete: true });
    const roots = realRoots(solution);
    expect(roots).toHaveLength(2);
    for (const r of roots) expect(nearRoot([-1e15, 3, 1], r)).toBe(true);
  });

  it('(x + 10^16)^2 - 10^32 = 0 is the quadratic x^2 + 2e16 x with the roots -2e16 and 0', () => {
    const solution = solveWithSteps('(x + 10^16)^2 - 10^32 = 0');
    expect(classifyRule(solution)).toBe('equation.classify.quadratic');
    expect(solution.answer).toEqual({
      kind: 'set',
      roots: expect.any(Array),
      complete: true,
    });
    expect(realRoots(solution)).toEqual([-2e16, 0]);
  });

  it('x^3 + 3x = 10^11 has its real root near 4641.59 and claims the complete set', () => {
    const solution = solveWithSteps('x^3 + 3*x = 10^11');
    expect(classifyRule(solution)).toBe('equation.classify.cubic');
    expect(solution.answer).toMatchObject({ kind: 'set', complete: true });
    const roots = realRoots(solution);
    expect(roots).toHaveLength(1);
    expect(roots[0]).toBeCloseTo(4641.59, 2);
    expect(nearRoot([-1e11, 3, 0, 1], roots[0]!)).toBe(true);
    expect(solution.steps.some((s) => s.ruleId === 'equation.rootRejected')).toBe(false);
  });

  it('linear and quadratic coefficients are exact: 0.1x = 0.3 gives x = 3 and x^2 = 2 gives ±sqrt(2)', () => {
    expect(realRoots(solveWithSteps('0.1*x = 0.3'))).toEqual([3]);
    expect(realRoots(solveWithSteps('x^2 = 2'))).toEqual([-Math.SQRT2, Math.SQRT2]);
  });

  it('a polynomial with a transcendental constant is solved in closed form but not claimed complete', () => {
    const solution = solveWithSteps('x^2 = pi');
    const roots = realRoots(solution);
    expect(roots).toHaveLength(2);
    expect(roots[1]).toBeCloseTo(Math.sqrt(Math.PI), 14);
    expect(solution.answer).toMatchObject({ kind: 'set', complete: false });
  });
});

describe('limit answers are LimitResult kinds (me-symbolic-42)', () => {
  it('1/x at 0 does not exist two-sided and is +infinity from the right', () => {
    const twoSided = solveWithSteps('lim x->0 1/x');
    expect(twoSided.answer).toMatchObject({ kind: 'dne' });
    expect(twoSided.steps.at(-1)?.ruleId).toBe('limit.dne');
    const right = solveWithSteps('lim x->0+ 1/x');
    expect(right.answer).toMatchObject({ kind: 'infinite', sign: 1 });
    expect(right.steps.at(-1)?.ruleId).toBe('limit.infinite');
  });

  it('an undetermined limit gets no dne step', () => {
    const solution = solveWithSteps('lim x->0 sin(1/x)');
    expect(solution.answer).toMatchObject({ kind: 'unknown' });
    expect(solution.steps.map((s) => s.ruleId)).not.toContain('limit.dne');
    expect(solution.steps.at(-1)?.category).toBe(StepCategory.FinalAnswer);
  });
});

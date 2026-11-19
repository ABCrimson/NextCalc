/**
 * Tests for equation solver
 */

import { assert, describe, expect, it } from 'vitest';
import { NodeType } from '../parser/ast';
import { evaluate } from '../parser/evaluator';
import { parse, parseRelationSystem } from '../parser/parser';
import { createSeededRandom } from '../problems/templates/seeded-rng';
import { TraceCollector } from '../trace/step-trace';
import { extractPolynomial } from './polynomial';
import { Complex, type Solution, type SolveResult, solve, solveInRange } from './solve';

/** The roots of a `set` result, after checking that its completeness flag is `complete`. */
function setRoots(result: SolveResult, complete: boolean): readonly Solution[] {
  assert(result.kind === 'set', `expected a root set, got ${result.kind}`);
  expect(result.complete).toBe(complete);
  return result.roots;
}

describe('solve', () => {
  describe('linear equations', () => {
    it('solves x - 5 = 0', () => {
      const solutions = setRoots(solve('x - 5', 'x'), true);
      expect(solutions).toHaveLength(1);
      expect(solutions[0]?.value).toBeCloseTo(5, 10);
    });

    it('solves 2*x + 4 = 0', () => {
      const solutions = setRoots(solve('2*x + 4', 'x'), true);
      expect(solutions).toHaveLength(1);
      expect(solutions[0]?.value).toBeCloseTo(-2, 10);
    });

    it('solves equation with both sides: x + 3 = 7', () => {
      const solutions = setRoots(solve('x + 3 = 7', 'x'), true);
      expect(solutions).toHaveLength(1);
      expect(solutions[0]?.value).toBeCloseTo(4, 10);
    });
  });

  describe('quadratic equations', () => {
    it('solves x^2 - 4 = 0', () => {
      const solutions = setRoots(solve('x^2 - 4', 'x'), true);
      expect(solutions).toHaveLength(2);

      const values = solutions.map((s) => s.value as number).sort((a, b) => a - b);
      expect(values[0]).toBeCloseTo(-2, 8);
      expect(values[1]).toBeCloseTo(2, 8);
    });

    it('solves x^2 - 4*x + 4 = 0 (repeated root)', () => {
      const solutions = setRoots(solve('x^2 - 4*x + 4', 'x'), true);
      expect(solutions).toHaveLength(1);
      expect(solutions[0]?.value).toBeCloseTo(2, 8);
      expect(solutions[0]?.multiplicity).toBe(2);
    });

    it('solves x^2 + 1 = 0 (complex roots)', () => {
      const solutions = setRoots(solve('x^2 + 1', 'x'), true);
      expect(solutions).toHaveLength(2);

      const [s1, s2] = solutions.map((solution) => solution.value);

      expect(s1).toBeInstanceOf(Complex);
      expect(s2).toBeInstanceOf(Complex);
      assert(s1 instanceof Complex);

      expect(s1.real).toBeCloseTo(0, 10);
      expect(Math.abs(s1.imag)).toBeCloseTo(1, 10);
    });

    it('solves 2*x^2 - 8 = 0', () => {
      const solutions = setRoots(solve('2*x^2 - 8', 'x'), true);
      expect(solutions).toHaveLength(2);

      const values = solutions.map((s) => s.value as number).sort((a, b) => a - b);
      expect(values[0]).toBeCloseTo(-2, 8);
      expect(values[1]).toBeCloseTo(2, 8);
    });
  });

  describe('transcendental equations', () => {
    it('solves exp(x) - 2 = 0 numerically', () => {
      const solutions = setRoots(solve('exp(x) - 2', 'x', { method: 'numerical' }), false);
      expect(solutions).toHaveLength(1);
      expect(solutions[0]?.value).toBeCloseTo(Math.log(2), 8);
    });

    it('solves sin(x) = 0 with initial guess near pi', () => {
      const solutions = setRoots(
        solve('sin(x)', 'x', {
          method: 'numerical',
          initialGuess: 3,
        }),
        false,
      );
      expect(solutions).toHaveLength(1);
      expect(solutions[0]?.value).toBeCloseTo(Math.PI, 6);
    });
  });

  describe('classification by structural degree (me-core-01)', () => {
    const realRoots = (solutions: readonly Solution[]) =>
      solutions.map((s) => s.value as number).sort((a, b) => a - b);

    it('solves the cubic x^3 - 3x^2 + 2x, which agrees with the zero line at 0, 1, 2', () => {
      const roots = realRoots(setRoots(solve('x^3 - 3*x^2 + 2*x', 'x'), true));
      expect(roots).toHaveLength(3);
      expect(roots[0]).toBeCloseTo(0, 8);
      expect(roots[1]).toBeCloseTo(1, 8);
      expect(roots[2]).toBeCloseTo(2, 8);
    });

    it('solves the quartic x(x-1)(x-2)(x-3), which agrees with the zero parabola at 0..3', () => {
      const roots = realRoots(setRoots(solve('x*(x-1)*(x-2)*(x-3)', 'x'), false));
      expect(roots).toHaveLength(4);
      [0, 1, 2, 3].forEach((r, i) => {
        expect(roots[i]).toBeCloseTo(r, 8);
      });
    });

    it('does not report sin(pi*x) as an identity; every root returned is an integer', () => {
      const solutions = setRoots(solve('sin(pi*x)', 'x'), false);
      expect(solutions.length).toBeGreaterThan(0);
      for (const s of solutions) {
        expect(Number.isFinite(s.value as number)).toBe(true);
        expect(s.value as number).toBeCloseTo(Math.round(s.value as number), 8);
      }
    });

    it('still reports a true identity (x - x) as all reals and a contradiction as no solution', () => {
      expect(solve('x - x', 'x')).toEqual({ kind: 'allReals' });
      expect(solve('x - x + 3', 'x')).toEqual({ kind: 'none' });
    });

    it('solves a degree-2 polynomial written as a product, (x-1)*(x+3)', () => {
      expect(realRoots(setRoots(solve('(x-1)*(x+3)', 'x'), true))).toEqual([-3, 1]);
    });

    it('returns the triple root of (x-1)^3 = x^3 - 3x^2 + 3x - 1 once', () => {
      const solutions = setRoots(solve('x^3-3*x^2+3*x-1', 'x'), true);
      expect(solutions).toHaveLength(1);
      expect(Math.abs((solutions[0]?.value as number) - 1)).toBeLessThanOrEqual(1e-4);
    });

    it('solves (x+1)^3 - x^3 = 3x^2 + 3x + 1, whose cubic terms cancel, in closed form', () => {
      const solutions = setRoots(solve('(x+1)^3 - x^3', 'x'), true);
      expect(solutions).toHaveLength(2);
      const imags: number[] = [];
      for (const s of solutions) {
        expect(s.value).toBeInstanceOf(Complex);
        const z = s.value as Complex;
        expect(z.real).toBeCloseTo(-0.5, 6);
        imags.push(z.imag);
      }
      imags.sort((a, b) => a - b);
      expect(imags[0]).toBeCloseTo(-Math.sqrt(3) / 6, 6);
      expect(imags[1]).toBeCloseTo(Math.sqrt(3) / 6, 6);
    });

    it('reports x^3 - x^3, whose terms cancel, as all reals', () => {
      expect(solve('x^3 - x^3', 'x')).toEqual({ kind: 'allReals' });
    });

    it('makes no claim for an inexact polynomial that is 0 within rounding: pi + 10^-15 = pi', () => {
      // Each side differs from the other (by 10^-15, or by the rounding of pi, sqrt(2)) below
      // float64 resolution: neither all reals nor a numerical list of roots is an answer
      for (const equation of [
        'pi + 10^-15 = pi',
        'sqrt(2) = 1.4142135623730951',
        'pi = 3.141592653589793',
      ]) {
        expect([equation, solve(equation, 'x')]).toEqual([
          equation,
          { kind: 'set', roots: [], complete: false },
        ]);
      }
      expect(solve('0*x = 0', 'x')).toEqual({ kind: 'allReals' });
    });

    it('reads exact as null whenever an inexact constant took part, also when it trims to 0', () => {
      expect(extractPolynomial(parse('pi + 10^-15 - pi'), 'x')).toEqual({
        coefficients: [],
        exact: null,
      });
    });
  });

  describe('seeded root properties (me-core-33)', () => {
    const residual = (expression: string, x: number): number => {
      const result = evaluate(expression, { variables: { x } });
      if (!result.success) throw new Error(`evaluation failed at x = ${x}`);
      return Math.abs(Number(result.value));
    };

    it('returns exactly the planted real roots of random cubics, each with a tiny residual', () => {
      const rng = createSeededRandom('me-core-33-solve-cubic');
      for (let trial = 0; trial < 20; trial++) {
        const roots = new Set<number>();
        while (roots.size < 3) roots.add(Math.floor(rng() * 13) - 6);
        const planted = [...roots].sort((a, b) => a - b);
        const equation = planted.map((r) => `(x - (${r}))`).join('*');

        const found = setRoots(solve(equation, 'x'), true)
          .map((s) => s.value as number)
          .sort((a, b) => a - b);

        expect(found).toHaveLength(3);
        found.forEach((r, i) => {
          expect(r).toBeCloseTo(planted[i] as number, 6);
          expect(residual(equation, r)).toBeLessThan(1e-6);
        });
      }
    });

    it.each([
      ['cos(x) - x', 0.7390851332151607, false],
      ['x*exp(x) - 1', 0.5671432904097838, false],
      // A cubic has a closed form: its set is complete (one real root, a complex pair)
      ['x^3 + x - 1', 0.6823278038280193, true],
    ])(
      'solves %s in auto mode: the root satisfies |f(r)| < 1e-9',
      (equation, reference, complete) => {
        const solutions = setRoots(solve(equation, 'x'), complete);
        expect(solutions.length).toBeGreaterThan(0);
        const real = solutions.flatMap((s) => (typeof s.value === 'number' ? [s.value] : []));
        expect(real.some((r) => Math.abs(r - reference) < 1e-8)).toBe(true);
        for (const r of real) {
          expect(residual(equation, r)).toBeLessThan(1e-9);
        }
      },
    );

    it('solves 1/x - 2 = 0, which is singular at the default guess 0', () => {
      const [only, ...rest] = setRoots(solve('1/x - 2', 'x'), false);
      expect(rest).toHaveLength(0);
      expect(only?.value as number).toBeCloseTo(0.5, 9);
    });
  });

  describe('non-finite probes (me-core-02)', () => {
    it('solves ln(x) = 0 to x = 1 instead of returning NaN', () => {
      const solutions = setRoots(solve('ln(x)', 'x'), false);
      expect(solutions.length).toBeGreaterThan(0);
      for (const s of solutions) {
        expect(Number.isFinite(s.value as number)).toBe(true);
      }
      expect(solutions.some((s) => Math.abs((s.value as number) - 1) < 1e-8)).toBe(true);
    });
  });

  describe('fallback outside the domain of the initial guess (me-core-03)', () => {
    it('solves 1/x - 2 = 0 although f is undefined at the default guess 0', () => {
      const solutions = setRoots(solve('1/x - 2', 'x'), false);
      expect(solutions).toHaveLength(1);
      expect(solutions[0]?.value).toBeCloseTo(0.5, 10);
    });

    it('solves 1/x - 2 = 0 by the forced numerical method from guess 0', () => {
      const solutions = setRoots(solve('1/x - 2', 'x', { method: 'numerical' }), false);
      expect(solutions).toHaveLength(1);
      expect(solutions[0]?.value).toBeCloseTo(0.5, 10);
    });
  });

  describe('equation syntax (me-core-05)', () => {
    it('accepts a double-equals equation', () => {
      const solutions = setRoots(solve('x == 2', 'x'), true);
      expect(solutions).toHaveLength(1);
      expect(solutions[0]?.value).toBeCloseTo(2, 10);
    });

    it('keeps the full right-hand side of a single equation', () => {
      const solutions = setRoots(solve('2*x = 3 + 1', 'x'), true);
      expect(solutions).toHaveLength(1);
      expect(solutions[0]?.value).toBeCloseTo(2, 10);
    });

    it('solves an equation passed as a relational AST node', () => {
      const roots = setRoots(solve(parseRelationSystem('x^2 = 9')[0]!, 'x'), true)
        .map((s) => s.value as number)
        .sort((a, b) => a - b);
      expect(roots).toHaveLength(2);
      expect(roots[0]).toBeCloseTo(-3, 10);
      expect(roots[1]).toBeCloseTo(3, 10);
    });

    it('rejects inequalities with a RangeError', () => {
      expect(() => solve('x <= 2', 'x')).toThrow(RangeError);
      expect(() => solve('x > 2', 'x')).toThrow(RangeError);
    });

    it('rejects chained equalities instead of dropping the tail', () => {
      expect(() => solve('x = 2 = 3', 'x')).toThrow(RangeError);
    });
  });

  describe('result shape (me-core-04)', () => {
    it('reports 0*x = 0 as all reals and 0*x = 1 as no solution, with no sentinel root', () => {
      expect(solve('0*x = 0', 'x')).toEqual({ kind: 'allReals' });
      expect(solve('0*x = 1', 'x')).toEqual({ kind: 'none' });
    });

    it('marks closed-form roots complete: x^2 - 1 = 0 is exactly {-1, 1}', () => {
      const roots = setRoots(solve('x^2 - 1 = 0', 'x'), true);
      expect(roots.map((s) => s.value).sort()).toEqual([-1, 1]);
    });

    it('marks numerically found roots incomplete: x^4 - 10x^3 + 35x^2 - 50x + 24 = (x-1)(x-2)(x-3)(x-4)', () => {
      const roots = setRoots(solve('x^4 - 10*x^3 + 35*x^2 - 50*x + 24 = 0', 'x'), false)
        .map((s) => s.value as number)
        .sort((a, b) => a - b);
      expect(roots).toHaveLength(4);
      [1, 2, 3, 4].forEach((r, i) => {
        expect(roots[i]).toBeCloseTo(r, 8);
      });
    });

    it('returns an empty incomplete set for exp(x) = -1 instead of throwing, and traces the failure', () => {
      const trace = new TraceCollector();
      expect(solve('exp(x) = -1', 'x', { trace })).toEqual({
        kind: 'set',
        roots: [],
        complete: false,
      });
      expect(trace.steps.map((s) => s.ruleId)).toContain('numeric.failed');
      expect(solve('exp(x) = -1', 'x', { method: 'numerical' })).toEqual({
        kind: 'set',
        roots: [],
        complete: false,
      });
    });

    it('returns an empty incomplete set when the equation has no derivative rule (x! = 6)', () => {
      expect(solve('x! = 6', 'x')).toEqual({ kind: 'set', roots: [], complete: false });
    });
  });

  describe('an F that vanishes wherever it is defined (S1 register, ruling 96)', () => {
    // Each is 0 at every start of the scan where it is defined and undefined at a hole: the search used to
    // answer its defined start points as roots (42 of them; 43 for (x^(-1))^0 = 1, which the evaluator
    // reads as 1 at the hole x = 0).
    const VANISHING = ['(1/x)^0 = 1', '(x^(-1))^0 = 1', '0/(1/x) = 0'];
    const FAMILY = ['x/x = 1', '(x-1)/(x-1) = 1', 'tan(x)*cos(x) = sin(x)'];

    it('answers the register item and its siblings with the empty incomplete set', () => {
      for (const equation of VANISHING) {
        expect(solve(equation, 'x'), equation).toEqual({ kind: 'set', roots: [], complete: false });
      }
    });

    it('answers x/x = 1, (x-1)/(x-1) = 1 and tan(x)*cos(x) = sin(x) the same way, from any initial guess', () => {
      for (const equation of FAMILY) {
        for (const initialGuess of [0, 3, -7.25]) {
          expect(
            solve(equation, 'x', { initialGuess }),
            `${equation} from ${initialGuess}`,
          ).toEqual({
            kind: 'set',
            roots: [],
            complete: false,
          });
        }
      }
    });

    it('runs no Newton search for them, so the trace holds no converged step', () => {
      const trace = new TraceCollector();
      solve('(1/x)^0 = 1', 'x', { trace });
      expect(trace.steps.map((s) => s.ruleId)).toEqual([]);
    });

    it('keeps 0*x = 0 and x^0 = 1 as all reals: their F is a polynomial, defined everywhere', () => {
      expect(solve('0*x = 0', 'x')).toEqual({ kind: 'allReals' });
      expect(solve('x^0 = 1', 'x')).toEqual({ kind: 'allReals' });
    });

    it('keeps the roots of an F that is 0 only on the rational scan grid, and of its family', () => {
      const cases = [
        ['sin(10*pi*x) = 0', 43],
        ['sin(20*pi*x) = 0', 43],
        ['sin(4*pi*x) = 0', 41],
        ['cos(pi*x) = 0', 20],
      ] as const;
      for (const [equation, count] of cases) {
        const result = solve(equation, 'x');
        expect(result.kind === 'set' ? result.roots.length : -1, equation).toBe(count);
      }
    });

    it('keeps the root of an F defined only at it', () => {
      expect(setRoots(solve('sqrt(-x^2) = 0', 'x'), false)).toEqual([
        { value: 0, multiplicity: 1 },
      ]);
    });

    it('leaves the forced numerical method alone: one Newton run, whose point is a true member', () => {
      const roots = setRoots(solve('(1/x)^0 = 1', 'x', { method: 'numerical' }), false);
      expect(roots).toEqual([{ value: 1, multiplicity: 1 }]);
    });
  });

  describe('solveInRange', () => {
    it('returns no roots instead of throwing when the equation has no derivative rule', () => {
      expect(solveInRange('floor(x) - 0.5', 'x', 0, 3, 3)).toEqual([]);
    });

    it('finds multiple solutions for sin(x) in [0, 2π]', () => {
      const solutions = solveInRange('sin(x)', 'x', 0, 2 * Math.PI, 20);

      // Should find x=0, x=π, x=2π (approximately)
      expect(solutions.length).toBeGreaterThanOrEqual(2);

      // Check we found solutions near 0, π
      const values = solutions.map((s) => s.value as number);
      const hasZero = values.some((v) => Math.abs(v) < 0.1);
      const hasPi = values.some((v) => Math.abs(v - Math.PI) < 0.1);

      expect(hasZero || hasPi).toBe(true);
    });

    it('returns no solutions for exp(x) + 1, where no start converges', () => {
      expect(solveInRange('exp(x) + 1', 'x', -2, 2, 4)).toEqual([]);
    });
  });

  describe('step tracing (opt-in)', () => {
    it('emits quadratic trace events with before/after ASTs', () => {
      const trace = new TraceCollector();
      const solutions = setRoots(solve('x^2 - 4', 'x', { trace }), true);

      const ids = trace.steps.map((s) => s.ruleId);
      expect(ids).toContain('quadratic.coefficients');
      expect(ids).toContain('quadratic.formula');
      expect(ids).toContain('quadratic.evaluateRoots');

      const nodeKinds: readonly string[] = Object.values(NodeType);
      for (const step of trace.steps) {
        expect(nodeKinds).toContain(step.before.type);
        expect(nodeKinds).toContain(step.after.type);
      }

      // The traced call solves identically
      const values = solutions.map((s) => s.value as number).sort((a, b) => a - b);
      expect(values[0]).toBeCloseTo(-2, 8);
      expect(values[1]).toBeCloseTo(2, 8);
    });

    it('emits linear trace events including the division step', () => {
      const trace = new TraceCollector();
      solve('2*x + 4', 'x', { trace });

      const ids = trace.steps.map((s) => s.ruleId);
      expect(ids).toContain('linear.coefficients');
      expect(ids).toContain('linear.divide');

      const divide = trace.steps.find((s) => s.ruleId === 'linear.divide');
      expect(divide?.params['solution']).toBe('-2');
    });

    it('emits the converged iteration count for numerical solving', () => {
      const trace = new TraceCollector();
      solve('exp(x) - 2', 'x', { method: 'numerical', trace });

      const ids = trace.steps.map((s) => s.ruleId);
      expect(ids).toContain('numeric.newton');
      expect(ids).toContain('numeric.converged');

      const converged = trace.steps.find((s) => s.ruleId === 'numeric.converged');
      expect(typeof converged?.params['iterations']).toBe('number');
      expect(Number(converged?.params['iterations'])).toBeGreaterThan(0);
    });

    it('returns identical solutions with tracing off (behavioral parity)', () => {
      const equations = ['x - 5', '2*x + 4', 'x + 3 = 7', 'x^2 - 4', 'x^2 - 4*x + 4', 'x^2 + 1'];
      for (const equation of equations) {
        const trace = new TraceCollector();
        expect(solve(equation, 'x', { trace })).toEqual(solve(equation, 'x'));
      }
    });
  });

  describe('Complex number', () => {
    it('creates complex number', () => {
      const c = new Complex(3, 4);
      expect(c.real).toBe(3);
      expect(c.imag).toBe(4);
    });

    it('converts to string', () => {
      expect(new Complex(3, 4).toString()).toBe('3+4i');
      expect(new Complex(3, -4).toString()).toBe('3-4i');
      expect(new Complex(0, 4).toString()).toBe('4i');
      expect(new Complex(3, 0).toString()).toBe('3');
    });

    it('checks equality', () => {
      const c1 = new Complex(1, 2);
      const c2 = new Complex(1, 2);
      const c3 = new Complex(1, 3);

      expect(c1.equals(c2)).toBe(true);
      expect(c1.equals(c3)).toBe(false);
    });
  });
});

import fc from 'fast-check';
import { all, create } from 'mathjs';
import { describe, expect, it } from 'vitest';
import {
  createConstantNode,
  createFunctionNode,
  createOperatorNode,
  createSymbolNode,
  createUnaryOperatorNode,
  type ExpressionNode,
  type MathFunction,
  type Operator,
} from '../parser/ast';
import { evaluate as engineEvaluate } from '../parser/evaluator';
import { parse } from '../parser/parser';
import { formatAst } from './format';
import { compileReal, containsFunction, evalDual, evalReal, type InterpContext } from './interp';

// mathjs 15.2.0 types its factory map as `Record<string, FactoryFunctionMap>` members, so under
// noUncheckedIndexedAccess `all` reads as possibly undefined; the guard narrows it without a `!`.
if (all === undefined) throw new Error('mathjs exports no `all` factory map');
/** predictable: true makes mathjs return NaN instead of a Complex (sqrt(-1), acos(2)), so abs() of a complex intermediate is NaN, as in evalReal. */
const mathjs = create(all, { predictable: true });

const rad = (vars: InterpContext['vars'] = {}): InterpContext => ({ vars, angleUnit: 'rad' });
const deg = (vars: InterpContext['vars'] = {}): InterpContext => ({ vars, angleUnit: 'deg' });
const at = (s: string, x?: number, ctx: (v: InterpContext['vars']) => InterpContext = rad) =>
  evalReal(parse(s), ctx(x === undefined ? {} : { x }));
const relClose = (a: number, b: number, tol: number) =>
  Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));

/** True when some proper subtree of `ast` is non-finite at `x` in both evalReal and mathjs. */
function sharedNonFiniteProperSubtree(ast: ExpressionNode, x: number): boolean {
  return (ast.args ?? []).some((child) => {
    const theirs: unknown = mathjs.evaluate(formatAst(child), { x });
    const theirsNonFinite = typeof theirs !== 'number' || !Number.isFinite(theirs);
    return (
      (!Number.isFinite(evalReal(child, rad({ x }))) && theirsNonFinite) ||
      sharedNonFiniteProperSubtree(child, x)
    );
  });
}

/** Random ASTs of depth <= maxDepth over x (spec 3.8 property tests). */
function astArbitrary(
  functions: readonly MathFunction[],
  ops: readonly Operator[],
  maxDepth: number,
) {
  const leaf = fc.oneof(
    fc.constant(createSymbolNode('x')),
    fc.integer({ min: 1, max: 5 }).map((n) => createConstantNode(n)),
    fc.integer({ min: 1, max: 49 }).map((n) => createConstantNode(n / 10)),
  );
  const tree = fc.letrec<{ node: ExpressionNode }>((tie) => ({
    node: fc.oneof(
      { depthSize: 'small', maxDepth },
      leaf,
      fc
        .tuple(fc.constantFrom(...ops), tie('node'), tie('node'), fc.integer({ min: 1, max: 3 }))
        .map(([op, l, r, e]) =>
          createOperatorNode(op, op, [l, op === '^' ? createConstantNode(e) : r]),
        ),
      tie('node').map((a) => createUnaryOperatorNode('-', 'unaryMinus', [a])),
      fc
        .tuple(fc.constantFrom(...functions), tie('node'))
        .map(([fn, a]) => createFunctionNode(fn, [a])),
    ),
  }));
  return tree.node;
}

describe('evalReal conventions (3.8)', () => {
  it('pins the engine conventions', () => {
    expect(at('acot(-1)')).toBeCloseTo((3 * Math.PI) / 4, 15);
    expect(at('round(-2.5)')).toBe(-2);
    expect(at('(-7) % 3')).toBe(2);
    expect(at('7 % (-3)')).toBe(-2);
    expect(at('5 % 0')).toBeNaN();
    expect(
      evalReal(createFunctionNode('log', [createConstantNode(8), createConstantNode(2)]), rad()),
    ).toBeCloseTo(3, 15);
    expect(at('log(8, 2)')).toBeCloseTo(3, 15);
    expect(at('factorial(5)')).toBe(120);
    expect(at('factorial(171)')).toBeNaN();
    expect(at('factorial(2.5)')).toBeNaN();
    expect(at('factorial(-1)')).toBeNaN();
    expect(evalReal(createFunctionNode('Si', [createConstantNode(1)]), rad())).toBeNaN();
    expect(evalReal(createFunctionNode('Ci', [createConstantNode(1)]), rad())).toBeNaN();
    expect(evalReal(createFunctionNode('li', [createConstantNode(2)]), rad())).toBeNaN();
  });

  it('computes nCr and nPr exactly on 0 <= r <= n', () => {
    expect(at('nCr(5, 2)')).toBe(10);
    expect(at('nPr(5, 2)')).toBe(20);
    expect(at('nCr(52, 5)')).toBe(2598960);
    expect(at('nCr(5, 0)')).toBe(1);
    expect(at('nCr(2, 3)')).toBeNaN();
    expect(at('nCr(2.5, 1)')).toBeNaN();
    expect(at('nPr(2000, 1000)')).toBe(Number.POSITIVE_INFINITY);
    expect(evalDual(parse('nCr(5, 2) * x'), rad({ x: 1 }), 'x')).toEqual({ v: 10, d: 10 });
    expect(evalDual(parse('nCr(x, 2)'), rad({ x: 5 }), 'x').d).toBeNaN();
  });

  it('computes erf to 2e-15 relative at 0.5, -1 and 2', () => {
    expect(relClose(at('erf(0.5)'), 0.5204998778130465, 2e-15)).toBe(true);
    expect(relClose(at('erf(-1)'), -0.8427007929497149, 2e-15)).toBe(true);
    expect(relClose(at('erf(2)'), 0.9953222650189527, 2e-15)).toBe(true);
    expect(at('erf(10)')).toBe(1);
  });

  it('converts angles in DEG and leaves hyperbolics alone', () => {
    expect(Math.abs(at('sin(30)', undefined, deg) - 0.5)).toBeLessThan(1e-15);
    expect(at('asin(1)', undefined, deg)).toBeCloseTo(90, 12);
    expect(at('sinh(1)', undefined, deg)).toBe(Math.sinh(1));
  });

  it('keeps the real domain and the variable rules', () => {
    expect(at('x^0.5', -4)).toBeNaN();
    expect(at('(-8)^(1/3)')).toBeNaN();
    expect(at('(-2)^3')).toBe(-8);
    expect(at('sqrt(x)', -1)).toBeNaN();
    expect(at('y + 1')).toBeNaN();
    expect(at('constructor')).toBeNaN();
    expect(evalReal(parse('e'), rad({ e: 2 }))).toBe(2);
    expect(evalReal(parse('x'), rad({ x: { lo: 0, hi: 1 } }))).toBeNaN();
  });

  it('never resolves an inherited member as a variable (controller ruling 9)', () => {
    for (const name of ['toString', 'constructor', '__proto__', 'hasOwnProperty']) {
      const ast = createOperatorNode('+', '+', [createSymbolNode(name), createConstantNode(1)]);
      expect(evalReal(ast, rad())).toBeNaN();
      expect(evalDual(ast, rad(), 'x').v).toBeNaN();
      expect(evalReal(createSymbolNode(name), rad({ x: 1 }))).toBeNaN();
    }
    expect(evalReal(parse('toString + 1'), rad())).toBeNaN();
  });

  it('never returns a finite value from a non-finite intermediate (ruling 10)', () => {
    for (const s of ['1/(1+1/x)', 'exp(-1/x^2)', 'atan(1/x) - pi/2', 'ln(2)/ln(x)']) {
      expect(Number.isNaN(at(s, 0))).toBe(true);
    }
    expect(evalDual(parse('1/(1+1/x)'), rad({ x: 0 }), 'x').v).toBeNaN();
    expect(evalDual(parse('exp(-1/x^2)'), rad({ x: 0 }), 'x').v).toBeNaN();
    // A non-finite result still propagates, so Task 6 can classify it.
    expect(at('1/x', 0)).toBe(Number.POSITIVE_INFINITY);
  });

  it('reduces degree angles exactly and gives NaN at poles (ruling 10)', () => {
    for (const s of ['tan(90)', 'sec(90)', 'csc(180)', 'cot(180)']) {
      expect(at(s, undefined, deg)).toBeNaN();
    }
    expect(Math.abs(at('sin(30)', undefined, deg) - 0.5)).toBeLessThan(1e-15);
    expect(at('sin(180)', undefined, deg)).toBe(0);
    expect(at('cos(90)', undefined, deg)).toBe(0);
    expect(
      Math.abs(at('cos(1e17)', undefined, deg) - Math.cos((280 * Math.PI) / 180)),
    ).toBeLessThan(1e-12);
    expect(at('tan(x)*cos(x) - 1', 90, deg)).toBeNaN();
    expect(evalDual(parse('tan(x)'), deg({ x: 90 }), 'x').d).toBeNaN();
  });

  it('reduces small and near-quadrant degree angles without rounding (ruling 13)', () => {
    const slope = Math.PI / 180;
    for (const x of [1e-15, -1e-15]) {
      expect(relClose(at('sin(x)/x', x, deg), slope, 1e-12)).toBe(true);
    }
    expect(relClose(at('cos(x)/(x+90)', -90 - 1.4210854715202004e-14, deg), slope, 1e-12)).toBe(
      true,
    );
    const small = at('sin(x)', -1e-10, deg);
    const truth = Math.sin((-1e-10 * Math.PI) / 180);
    expect(Math.abs(small - truth)).toBeLessThanOrEqual(1e-15 * Math.abs(truth));
  });

  it('agrees with the engine on log (a semantics change must break the build)', () => {
    for (const s of ['log(e)', 'log(100)', 'log(8, 2)']) {
      const r = engineEvaluate(parse(s), { variables: {} });
      expect(r.success).toBe(true);
      if (r.success) expect(evalReal(parse(s), rad())).toBe(Number(r.value));
    }
  });

  it('cross-checks mathjs 15.2.0 over 2000 random ASTs of depth <= 4', () => {
    const functions: readonly MathFunction[] = [
      'sin',
      'cos',
      'tan',
      'sec',
      'csc',
      'cot',
      'asin',
      'acos',
      'atan',
      'asec',
      'acsc',
      'sinh',
      'cosh',
      'tanh',
      'sqrt',
      'cbrt',
      'exp',
      'log',
      'log10',
      'log2',
      'abs',
    ];
    fc.assert(
      fc.property(
        astArbitrary(functions, ['+', '-', '*', '/', '^'], 4),
        fc.double({ min: -5, max: 5, noNaN: true }),
        (ast, x) => {
          const mine = evalReal(ast, rad({ x }));
          const theirs: unknown = mathjs.evaluate(formatAst(ast), { x });
          // Convention exclusion (rulings 10 and 13): evalReal never turns a non-finite operand into a
          // finite value, while mathjs lets 1/Infinity be 0 and goes on from there (even to
          // +-Infinity). A NaN here is the documented difference only when a proper subtree is
          // non-finite in both evaluators; one-sided non-finiteness stays a real disagreement.
          if (
            Number.isNaN(mine) &&
            typeof theirs === 'number' &&
            !Number.isNaN(theirs) &&
            sharedNonFiniteProperSubtree(ast, x)
          ) {
            return;
          }
          if (typeof theirs !== 'number' || Number.isNaN(theirs)) {
            expect(Number.isFinite(mine)).toBe(false);
          } else if (!Number.isFinite(theirs)) {
            expect(mine).toBe(theirs);
          } else {
            expect(relClose(mine, theirs, 1e-9)).toBe(true);
          }
        },
      ),
      { numRuns: 2000 },
    );
  }, 60_000);
});

describe('evalDual (3.8)', () => {
  it('pins the two kernel values', () => {
    expect(evalDual(parse('sin(x)^2'), rad({ x: -1 }), 'x').d).toBe(
      2 * Math.sin(-1) * Math.cos(-1),
    );
    expect(evalDual(parse('x^3'), rad({ x: -2 }), 'x').d).toBe(12);
  });

  it('applies the power rules', () => {
    expect(evalDual(parse('x^0'), rad({ x: 0 }), 'x')).toEqual({ v: 1, d: 0 });
    expect(evalDual(parse('x^2'), rad({ x: 0 }), 'x').d).toBe(0);
    expect(evalDual(parse('x^0.5'), rad({ x: -1 }), 'x').d).toBeNaN();
    expect(evalDual(parse('2^x'), rad({ x: 3 }), 'x').d).toBeCloseTo(8 * Math.log(2), 14);
    expect(evalDual(parse('x^x'), rad({ x: -1 }), 'x').d).toBeNaN();
  });

  it('keeps a NaN derivative through a zero inner derivative (ruling 11, fail-safe)', () => {
    // sqrt(x^2) = abs(x) is not differentiable at 0: a derivative of 0 there would be a wrong value.
    expect(Number.isNaN(evalDual(parse('sqrt(x^2)'), rad({ x: 0 }), 'x').d)).toBe(true);
    expect(Number.isNaN(evalDual(parse('sqrt(0) + x'), rad({ x: 2 }), 'x').d)).toBe(true);
  });

  it('gives NaN derivatives at the jumps of abs, floor, ceil and round (ruling 13)', () => {
    const d = (s: string, x: number) => evalDual(parse(s), rad({ x }), 'x').d;
    expect(d('abs(x)', 0)).toBeNaN();
    expect(d('abs(x)', -2)).toBe(-1);
    expect(d('floor(x)', 2)).toBeNaN();
    expect(d('floor(x)', 2.5)).toBe(0);
    expect(d('ceil(x)', 2)).toBeNaN();
    expect(d('ceil(x)', 2.5)).toBe(0);
    expect(d('round(x)', 2.5)).toBeNaN();
    expect(d('round(x)', -0.5)).toBeNaN();
    expect(d('round(x)', 2.4)).toBe(0);
  });

  it('matches the centred difference on every differentiable row', () => {
    const h = 1e-6;
    const check = (ast: ExpressionNode, x: number) => {
      const f = compileReal(ast, 'x', { angleUnit: 'rad' });
      const central = (f(x + h) - f(x - h)) / (2 * h);
      expect(relClose(evalDual(ast, rad({ x }), 'x').d, central, 1e-6)).toBe(true);
    };
    const rows = ['sec', 'csc', 'cot', 'asin', 'acos', 'acot', 'cosh', 'sqrt', 'cbrt', 'ln'];
    for (const fn of [...rows, 'log10', 'log2', 'erf']) check(parse(`${fn}(x)`), 0.6);
    for (const fn of ['asec', 'acsc']) check(parse(`${fn}(x)`), 1.7);
    check(parse('abs(x)'), -0.6);
    check(parse('x % 0.25'), 0.6);
    check(createFunctionNode('log', [createSymbolNode('x'), createConstantNode(3)]), 0.6);
  });

  it('matches centred differences at h = 1e-6 within 1e-5 relative', () => {
    const smooth: readonly MathFunction[] = ['sin', 'cos', 'exp', 'atan', 'sinh', 'tanh'];
    fc.assert(
      fc.property(
        astArbitrary(smooth, ['+', '-', '*', '^'], 3),
        fc.double({ min: -2, max: 2, noNaN: true }),
        (ast, x) => {
          const f = compileReal(ast, 'x', { angleUnit: 'rad' });
          const fx = f(x);
          if (!Number.isFinite(fx) || Math.abs(fx) > 1e6) return;
          const h = 1e-6;
          const central = (f(x + h) - f(x - h)) / (2 * h);
          const { d } = evalDual(ast, rad({ x }), 'x');
          expect(relClose(d, central, 1e-5)).toBe(true);
        },
      ),
      { numRuns: 500 },
    );
  });
});

describe('compileReal', () => {
  it('binds the variable and the extra values', () => {
    const f = compileReal(parse('x^2 + a'), 'x', { angleUnit: 'rad' }, { a: 1 });
    expect(f(3)).toBe(10);
    expect(f(-1)).toBe(2);
  });
});

describe('containsFunction', () => {
  it('finds a call at any depth', () => {
    const names: ReadonlySet<string> = new Set(['floor', 'round']);
    expect(containsFunction(parse('x + 2*floor(x/2)'), names)).toBe(true);
    expect(containsFunction(parse('sin(x)^2 + 1'), names)).toBe(false);
  });
});

import * as fc from 'fast-check';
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
import {
  compileReal,
  containsFunction,
  evalDual,
  evalInterval,
  evalIntervalNodes,
  evalReal,
  excludesZero,
  type InterpContext,
  nextDown,
  nextUp,
  nonFiniteCause,
  piMultiplesIn,
  underflowsAnywhere,
} from './interp';

// mathjs 15.3.0 types its factory map as `Record<string, FactoryFunctionMap>` members, so under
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

/**
 * A work count, not a clock (the ruling 40 case of roots.test.ts, commits de9450c and f7788dd): a copy
 * of `ast` whose every operand list (`args`) is a counting getter, so `reads()` counts each read of an
 * operand list by any walk of the copy. A read past `limit` throws, so a walk that re-evaluates
 * subtrees exponentially fails at once instead of running for minutes.
 */
function countedCopy(
  ast: ExpressionNode,
  limit: number,
): { readonly ast: ExpressionNode; readonly reads: () => number } {
  let reads = 0;
  const counted = <T extends ExpressionNode>(node: T): T => {
    const copy = { ...node };
    const args = node.args?.map(counted);
    if (args !== undefined) {
      Object.defineProperty(copy, 'args', {
        enumerable: true,
        get: () => {
          reads += 1;
          if (reads > limit) throw new Error(`more than ${limit} operand-list reads`);
          return args;
        },
      });
    }
    return copy;
  };
  return { ast: counted(ast), reads: () => reads };
}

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

/** Every property run is seeded, so interp.ts branch coverage does not change from run to run. */
const SEED = 20261116;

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

  it('computes acot without the pi/2 - atan(x) cancellation (A3)', () => {
    // acot(x) = atan(1/x) for x > 0: about 1/x, never the 0 that pi/2 - atan(x) rounds to.
    for (const x of [1e16, 1e300]) {
      const v = at('acot(x)', x);
      expect(v).toBeGreaterThan(0);
      expect(relClose(v / (1 / x), 1, 1e-15)).toBe(true);
      expect(evalDual(parse('acot(x)'), rad({ x }), 'x').v).toBe(v);
      const r = evalInterval(parse('acot(x)'), rad({ x }));
      expect(r.lo <= v && v <= r.hi).toBe(true);
    }
    expect(at('acot(x)', -1e16)).toBe(Math.PI);
    const r = evalInterval(parse('acot(x)'), rad({ x: -1e16 }));
    expect(r.lo <= Math.PI && Math.PI <= r.hi).toBe(true);
    expect(at('acot(-1)')).toBeCloseTo((3 * Math.PI) / 4, 15);
    expect(at('acot(0)')).toBe(Math.PI / 2);
    expect(at('acot(1)', undefined, deg)).toBeCloseTo(45, 13);
    expect(underflowsAnywhere(parse('acot(x)'), rad({ x: 1e16 }))).toBe(false);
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

  it('cross-checks mathjs 15.3.0 over 2000 random ASTs of depth <= 4', async () => {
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
    await fc.assert(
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
      { seed: SEED, numRuns: 2000 },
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

  it('matches centred differences at h = 1e-6 within 1e-5 relative', async () => {
    const smooth: readonly MathFunction[] = ['sin', 'cos', 'exp', 'atan', 'sinh', 'tanh'];
    await fc.assert(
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
      { seed: SEED, numRuns: 500 },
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

describe('nextUp and nextDown', () => {
  it('step by one float', () => {
    expect(nextUp(1)).toBe(1 + Number.EPSILON);
    expect(nextDown(1)).toBe(1 - Number.EPSILON / 2);
    expect(nextUp(0)).toBe(Number.MIN_VALUE);
    expect(nextUp(-Number.MIN_VALUE) === 0).toBe(true);
    expect(nextUp(Number.MAX_VALUE)).toBe(Number.POSITIVE_INFINITY);
    expect(nextDown(-Number.MAX_VALUE)).toBe(Number.NEGATIVE_INFINITY);
    expect(nextUp(Number.POSITIVE_INFINITY)).toBe(Number.POSITIVE_INFINITY);
  });
});

describe('piMultiplesIn (exact pole and extremum test)', () => {
  it('does not treat the float nearest pi/2 as a pole', () => {
    expect(piMultiplesIn(Math.PI / 2, Math.PI / 2, 0.5).ks).toEqual([]);
  });
  it('finds pi inside the enclosure of the typed pi', () => {
    expect(piMultiplesIn(Math.PI, nextUp(Math.PI), 0).ks).toEqual([1]);
  });
  it('finds 0 exactly and reports huge ranges as unbounded', () => {
    expect(piMultiplesIn(-1, 1, 0).ks).toEqual([0]);
    expect(piMultiplesIn(0, 2 ** 21, 0).unbounded).toBe(true);
    expect(piMultiplesIn(0, 7.5, 0).ks).toEqual([0, 1, 2]);
    expect(piMultiplesIn(0, 8, 0).unbounded).toBe(true);
    expect(piMultiplesIn(1e20, 1e20, 0.5).unbounded).toBe(true);
  });
});

describe('evalInterval (3.8)', () => {
  const iv = (s: string, vars: InterpContext['vars'] = {}) => evalInterval(parse(s), rad(vars));
  const all: readonly MathFunction[] = [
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
    'acot',
    'sinh',
    'cosh',
    'tanh',
    'sqrt',
    'cbrt',
    'exp',
    'log',
    'ln',
    'log10',
    'log2',
    'abs',
    'ceil',
    'floor',
    'round',
    'factorial',
    'erf',
  ];

  it('encloses point constants so sin(pi) contains 0', () => {
    const s = iv('sin(pi)');
    expect(s.lo <= 0 && 0 <= s.hi).toBe(true);
  });

  it('keeps tan at the float nearest pi/2 finite and away from 0', () => {
    const t = iv('tan(x)', { x: Math.PI / 2 });
    expect(excludesZero(t)).toBe(true);
    expect(t.lo <= 16331239353195370 && 16331239353195370 <= t.hi).toBe(true);
  });

  it('meets the poles of the typed pi', () => {
    for (const s of ['csc(pi)', 'cot(pi)', '1/sin(pi)', 'tan(pi/2)']) {
      expect(iv(s)).toEqual({ lo: Number.NEGATIVE_INFINITY, hi: Number.POSITIVE_INFINITY });
    }
  });

  it('gives a half-infinite enclosure for 1/x^2 over a panel touching 0', () => {
    const r = iv('1/x^2', { x: { lo: 0, hi: 2.5e-4 } });
    expect(r.hi).toBe(Number.POSITIVE_INFINITY);
    expect(r.lo).toBeLessThanOrEqual(1.6e7);
    expect(r.lo).toBeGreaterThan(1.6e7 * (1 - 1e-12));
  });

  it('encloses 0 over a divisor touching 0 to the whole line: 0/0 can occur (ruling 44)', () => {
    const cell = { x: { lo: -1e-9, hi: 1e-9 } };
    for (const s of ['0/abs(x)', '0/x^2']) {
      expect([s, iv(s, cell)]).toEqual([
        s,
        { lo: Number.NEGATIVE_INFINITY, hi: Number.POSITIVE_INFINITY },
      ]);
    }
    const r = iv('1/abs(x)', cell);
    expect(r.hi).toBe(Number.POSITIVE_INFINITY);
    expect(r.lo).toBeGreaterThan(1e9 * (1 - 1e-12));
    expect(r.lo).toBeLessThanOrEqual(1e9);
  });

  it('marks domain errors empty and straddles whole', () => {
    expect(Number.isNaN(iv('sqrt(x)', { x: -2 }).lo)).toBe(true);
    expect(iv('sqrt(x)', { x: { lo: -1, hi: 1 } })).toEqual({
      lo: Number.NEGATIVE_INFINITY,
      hi: Number.POSITIVE_INFINITY,
    });
    expect(excludesZero({ lo: Number.NaN, hi: Number.NaN })).toBe(false);
    const p = iv('x^(4/2)', { x: -3 });
    expect(p.lo <= 9 && 9 <= p.hi).toBe(true);
    expect(Number.isNaN(iv('nCr(x, 2)', { x: 2.5 }).lo)).toBe(true);
    const c = iv('nCr(52, 5)');
    expect(c.lo <= 2598960 && 2598960 <= c.hi).toBe(true);
  });

  it('encloses acot(x) = pi/2 - atan(x) past the cancellation near 0', () => {
    const r = iv('acot(x)', { x: 1e20 });
    expect(r.lo <= 1e-20 && 1e-20 <= r.hi).toBe(true);
  });

  it('keeps the rounding of sin((x + 10^11) - 10^11) - sin(x) inside an enclosure of 0 (2.1 row 40)', () => {
    for (const x of [-4.2, -1.234, 0.5, 3.3]) {
      const r = iv('sin((x + 10^11) - 10^11) - sin(x)', { x });
      expect(r.lo <= 0 && 0 <= r.hi).toBe(true);
    }
  });

  it('contains the evalReal value at 2000 random ASTs', async () => {
    await fc.assert(
      fc.property(
        astArbitrary(all, ['+', '-', '*', '/', '^', '%'], 4),
        fc.double({ min: -5, max: 5, noNaN: true }),
        (ast, x) => {
          const v = evalReal(ast, rad({ x }));
          if (!Number.isFinite(v)) return;
          const r = evalInterval(ast, rad({ x }));
          expect(r.lo <= v && v <= r.hi).toBe(true);
        },
      ),
      { seed: SEED, numRuns: 2000 },
    );
  }, 60_000);

  it('contains the evalReal value at 2000 random ASTs in DEG', async () => {
    await fc.assert(
      fc.property(
        astArbitrary(all, ['+', '-', '*', '/', '^', '%'], 4),
        fc.oneof(
          fc.double({ min: -720, max: 720, noNaN: true }),
          fc.integer({ min: -720, max: 720 }),
        ),
        (ast, x) => {
          const v = evalReal(ast, deg({ x }));
          if (!Number.isFinite(v)) return;
          const r = evalInterval(ast, deg({ x }));
          expect(r.lo <= v && v <= r.hi).toBe(true);
        },
      ),
      { seed: SEED, numRuns: 2000 },
    );
  }, 60_000);

  it('evalIntervalNodes gives every node the enclosure evalInterval gives its subtree (controller ruling 40)', async () => {
    await fc.assert(
      fc.property(
        astArbitrary(all, ['+', '-', '*', '/', '^', '%'], 5),
        fc.double({ min: -5, max: 5, noNaN: true }),
        fc.oneof(fc.constant(0), fc.double({ min: 0, max: 2, noNaN: true })),
        fc.constantFrom(rad, deg),
        (ast, lo, width, unit) => {
          const ctx = unit({ x: width === 0 ? lo : { lo, hi: lo + width } });
          const nodes = evalIntervalNodes(ast, ctx);
          const stack: ExpressionNode[] = [ast];
          for (let node = stack.pop(); node !== undefined; node = stack.pop()) {
            expect(nodes.get(node)).toEqual(evalInterval(node, ctx));
            stack.push(...(node.args ?? []));
          }
        },
      ),
      { seed: SEED, numRuns: 2000 },
    );
  }, 60_000);
});

describe('nonFiniteCause (3.8)', () => {
  const cause = (s: string, x: number) => nonFiniteCause(parse(s), rad({ x }));

  it('classifies the three reference cases', () => {
    expect(cause('sqrt(x)^2 - x', -2)).toBe('domain');
    // At the float 0.005 the true divisor is the float's binary value minus 1/200, about 1e-19, not 0:
    // the float 0 is a rounding artifact (revision ruling 31, controller ruling 28).
    expect(cause('1/(x - 0.005)', 0.005)).toBe('unresolved');
    expect(cause('exp(x)*(x - 1000)', 1000)).toBe('overflow');
  });

  it('classifies the other structural causes and is null when finite', () => {
    expect(cause('x^2', 3)).toBeNull();
    expect(cause('tan(x)', Math.PI / 2)).toBeNull();
    expect(cause('ln(x)', 0)).toBe('pole');
    expect(cause('asin(x)', 2)).toBe('domain');
    expect(cause('x^0.5', -1)).toBe('domain');
    expect(cause('y + x', 1)).toBe('overflow');
    expect(cause('x^(0.3/0.1)', -2)).toBe('overflow');
    expect(cause('nCr(x, 2)', 2.5)).toBe('domain');
    // An operand that underflowed is no zero of the true expression, so no pole.
    expect(cause('ln(exp(x)) - x', -800)).toBe('overflow');
    expect(cause('ln(x^2)', 1e-170)).toBe('overflow');
    expect(cause('1/(2*exp(x)^2)', -400)).toBe('overflow');
    expect(cause('cot(exp(x))', -800)).toBe('overflow');
    expect(cause('x^(-2)', 0)).toBe('pole');
    expect(cause('1/(0*x)', 1)).toBe('pole');
  });

  it('reads a pole only through a finite, non-underflowed operand and a float divisor of 0 (ruling 14)', () => {
    expect(cause('ln(1/exp(x)) + x', 710)).toBe('overflow');
    expect(cause('1/(1/exp(x))', 800)).toBe('overflow');
    expect(cause('ln(1/(x^2+1)^300) + 300*ln(x^2+1)', 5)).toBe('overflow');
    expect(cause('ln(exp(x) + exp(x)) - x', -800)).toBe('overflow');
    expect(cause('ln(exp(x) % 1) - x', -800)).toBe('overflow');
    expect(cause('exp(1000)/(x - 0.1)', nextUp(0.1))).toBe('overflow');
    // The genuine poles stay poles.
    expect(cause('exp(-1/x^2)', 0)).toBe('pole');
    expect(nonFiniteCause(parse('tan(x)'), deg({ x: 90 }))).toBe('pole');
    expect(nonFiniteCause(parse('csc(x)'), deg({ x: 180 }))).toBe('pole');
  });

  it('tests a long sum of underflowed terms for underflow in polynomial time (ruling 16)', () => {
    // Revision ruling 8 forbids real-clock tests that hang on a time budget; this one counts the
    // operand lists our own call reads: an underflow test that recurses twice per operand reads
    // exponentially many on this 30-term chain; the memoised one reads 304, and the bound is 4 times
    // that, rounded up.
    const n = 30;
    const terms = [
      ...Array.from({ length: n / 2 }, () => '+ exp(-745)'),
      ...Array.from({ length: n / 2 }, () => '- exp(-745)'),
    ];
    const counted = countedCopy(parse(`ln(0 ${terms.join(' ')})`), 1_300);
    const c = nonFiniteCause(counted.ast, rad({ x: 0 }));
    expect(counted.reads()).toBeGreaterThan(0); // the counted copy is the AST the call walks
    expect(counted.reads()).toBeLessThanOrEqual(1_300);
    expect(c).not.toBe('pole');
    expect(c).not.toBe('domain');
  });

  it('reads factorial above 170 as overflow, not domain (A3; spec 3.7)', () => {
    // 171! is about 1.24e309: finite in truth, past the double range, so evalReal's NaN is overflow.
    expect(cause('factorial(x)/factorial(x) - 1', 171)).toBe('overflow');
    expect(cause('factorial(x)', 1000)).toBe('overflow');
    expect(cause('factorial(x)', -1)).toBe('domain');
    expect(cause('factorial(x)', 2.5)).toBe('domain');
    // Its enclosure is past the double range, not empty (empty means outside the domain).
    const big = evalInterval(parse('factorial(x)'), rad({ x: 171 }));
    expect(big.lo).toBe(Number.MAX_VALUE);
    expect(big.hi).toBe(Number.POSITIVE_INFINITY);
  });
});

/** Rational-evaluable ASTs over x: + - * of leaves, small integer powers and unary minus. */
const rationalAst = fc.letrec<{ node: ExpressionNode }>((tie) => ({
  node: fc.oneof(
    { depthSize: 'small', maxDepth: 3 },
    fc.oneof(
      fc.constant(createSymbolNode('x')),
      fc.integer({ min: 1, max: 5 }).map((n) => createConstantNode(n)),
      fc.integer({ min: 1, max: 49 }).map((n) => createConstantNode(n / 10)),
    ),
    fc
      .tuple(fc.constantFrom<Operator>('+', '-', '*'), tie('node'), tie('node'))
      .map(([op, l, r]) => createOperatorNode(op, op, [l, r])),
    fc
      .tuple(tie('node'), fc.integer({ min: 2, max: 3 }))
      .map(([b, e]) => createOperatorNode('^', '^', [b, createConstantNode(e)])),
    tie('node').map((a) => createUnaryOperatorNode('-', 'unaryMinus', [a])),
  ),
})).node;

/** One wrap per prover route (ruling 31): the divisor's shape around the float-zero operand d. */
const WRAPS = [
  'none',
  'neg',
  'square',
  'cube',
  'sin',
  'tan',
  'asin',
  'atan',
  'sinh',
  'tanh',
  'sqrt',
  'cbrt',
  'abs',
  'timesExp',
  'cosTimes',
  'ln',
  'log10',
  'log2',
  'degSin',
  'degTan',
  'degCos',
  'degCot',
] as const;
type Wrap = (typeof WRAPS)[number];
const DEG_WRAPS: ReadonlySet<Wrap> = new Set(['degSin', 'degTan', 'degCos', 'degCot']);
const DEG_FN = { degSin: 'sin', degTan: 'tan', degCos: 'cos', degCot: 'cot' } as const;
const ZERO_FNS = ['sin', 'tan', 'asin', 'atan', 'sinh', 'tanh', 'sqrt', 'cbrt', 'abs'] as const;
const LOG_FNS = ['ln', 'log10', 'log2'] as const;
const xNode = createSymbolNode('x');

function wrapped(wrap: Wrap, d: ExpressionNode): ExpressionNode {
  switch (wrap) {
    case 'none':
      return d;
    case 'neg':
      return createUnaryOperatorNode('-', 'unaryMinus', [d]);
    case 'square':
      return createOperatorNode('^', '^', [d, createConstantNode(2)]);
    case 'cube':
      return createOperatorNode('^', '^', [d, createConstantNode(3)]);
    case 'timesExp':
      return createOperatorNode('*', '*', [d, createFunctionNode('exp', [xNode])]);
    case 'cosTimes':
      return createOperatorNode('*', '*', [createFunctionNode('cos', [xNode]), d]);
    case 'ln':
    case 'log10':
    case 'log2':
      return createFunctionNode(wrap, [createOperatorNode('+', '+', [createConstantNode(1), d])]);
    case 'degSin':
    case 'degTan':
    case 'degCos':
    case 'degCot':
      // x + d is x in floats (d is 0 there) and x + (exact d) in truth.
      return createFunctionNode(DEG_FN[wrap], [createOperatorNode('+', '+', [xNode, d])]);
    default:
      return createFunctionNode(wrap, [d]);
  }
}

/** An exact rational n/d with d > 0, not necessarily reduced. */
type Q = readonly [bigint, bigint];

/** The float's exact binary value: doubling a non-integer double is exact until it is an integer. */
function floatQ(x: number): Q {
  let v = x;
  let den = 1n;
  while (!Number.isInteger(v)) {
    v *= 2;
    den *= 2n;
  }
  return [BigInt(v), den];
}

/** A literal's shortest decimal (the reading Task 2 gives literals), parsed from String(v). */
function literalQ(v: number): Q {
  const [mantissa = '0', exponent = '0'] = String(v).split('e');
  const [whole = '0', fraction = ''] = mantissa.split('.');
  const n = BigInt(`${whole}${fraction}`);
  const scale = fraction.length - Number(exponent);
  return scale >= 0 ? [n, 10n ** BigInt(scale)] : [n * 10n ** BigInt(-scale), 1n];
}

/** Exact value of + - * ^(positive integer literal) and unary minus over x and number literals. */
function oracleQ(node: ExpressionNode, x: Q): Q | null {
  if (node.type === 'ConstantNode')
    return typeof node.value === 'number' ? literalQ(node.value) : null;
  if (node.type === 'SymbolNode') return node.name === 'x' ? x : null;
  if (node.type === 'UnaryOperatorNode') {
    const a = oracleQ(node.args[0], x);
    return a === null ? null : node.op === '-' ? [-a[0], a[1]] : a;
  }
  if (node.type !== 'OperatorNode') return null;
  const a = oracleQ(node.args[0], x);
  if (a === null) return null;
  const [, right] = node.args;
  if (node.op === '^') {
    const e = right.type === 'ConstantNode' ? right.value : undefined;
    if (typeof e !== 'number' || !Number.isInteger(e) || e < 1) return null;
    return [a[0] ** BigInt(e), a[1] ** BigInt(e)];
  }
  const b = oracleQ(right, x);
  if (b === null) return null;
  if (node.op === '+') return [a[0] * b[1] + b[0] * a[1], a[1] * b[1]];
  if (node.op === '-') return [a[0] * b[1] - b[0] * a[1], a[1] * b[1]];
  if (node.op === '*') return [a[0] * b[0], a[1] * b[1]];
  return null;
}

/** True when q - offset is an integer multiple of m (q an exact rational, m and offset integers). */
const multipleOf = (q: Q, m: bigint, offset: bigint): boolean =>
  (q[0] - offset * q[1]) % (m * q[1]) === 0n;

/**
 * Whether node's true value at x is exactly 0 (true), certainly not 0 (false) or unknown, from
 * mathematical facts alone: a non-zero rational is no multiple of pi; f(u) = 0 iff u = 0 for the
 * ZERO_FNS; ln u = 0 iff u = 1; sin and tan of r degrees are 0 iff r is a multiple of 180, cos and
 * cot iff r is an odd multiple of 90.
 */
function oracleZero(node: ExpressionNode, x: Q, unit: 'rad' | 'deg'): boolean | undefined {
  const q = oracleQ(node, x);
  if (q !== null) return q[0] === 0n;
  if (node.type === 'UnaryOperatorNode') return oracleZero(node.args[0], x, unit);
  if (node.type === 'OperatorNode') {
    const [l, r] = node.args;
    if (node.op === '^') {
      const e = r.type === 'ConstantNode' ? r.value : undefined;
      return typeof e === 'number' && Number.isInteger(e) && e >= 1
        ? oracleZero(l, x, unit)
        : undefined;
    }
    if (node.op !== '*') return undefined;
    const a = oracleZero(l, x, unit);
    const b = oracleZero(r, x, unit);
    if (a === true || b === true) return true;
    return a === false && b === false ? false : undefined;
  }
  if (node.type !== 'FunctionNode' || node.args.length !== 1) return undefined;
  const [arg] = node.args;
  if (arg === undefined) return undefined;
  const a = oracleQ(arg, x);
  const fn: string = node.fn;
  if (unit === 'deg' && (fn === 'sin' || fn === 'tan' || fn === 'cos' || fn === 'cot')) {
    if (a === null) return undefined;
    return fn === 'sin' || fn === 'tan' ? multipleOf(a, 180n, 0n) : multipleOf(a, 180n, 90n);
  }
  if ((ZERO_FNS as readonly string[]).includes(fn)) {
    if (oracleZero(arg, x, unit) === true) return true;
    return a === null ? undefined : a[0] === 0n;
  }
  if ((LOG_FNS as readonly string[]).includes(fn) || fn === 'log') {
    return a === null ? undefined : a[0] === a[1];
  }
  return undefined;
}

/** Some node of `node` is truly singular at x: a zero divisor, base or log argument, or a trig pole. */
function hasTrueSingularity(node: ExpressionNode, x: Q, unit: 'rad' | 'deg'): boolean {
  if ((node.args ?? []).some((c) => hasTrueSingularity(c, x, unit))) return true;
  if (node.type === 'OperatorNode') {
    const [l, r] = node.args;
    if (node.op === '/' || node.op === '%') return oracleZero(r, x, unit) === true;
    const e = oracleQ(r, x);
    return node.op === '^' && e !== null && e[0] < 0n && oracleZero(l, x, unit) === true;
  }
  if (node.type !== 'FunctionNode') return false;
  const [arg] = node.args;
  if (arg === undefined) return false;
  if ((LOG_FNS as readonly string[]).includes(node.fn) || node.fn === 'log') {
    return oracleZero(arg, x, unit) === true;
  }
  const a = oracleQ(arg, x);
  if (unit === 'deg' && a !== null) {
    if (node.fn === 'tan' || node.fn === 'sec') return multipleOf(a, 180n, 90n);
    if (node.fn === 'csc' || node.fn === 'cot') return multipleOf(a, 180n, 0n);
  }
  return (node.fn === 'csc' || node.fn === 'cot') && oracleZero(arg, x, unit) === true;
}

describe('nonFiniteCause and underflowsAnywhere (Step A2, revision rulings 30 and 31)', () => {
  const cause = (s: string, x: number) => nonFiniteCause(parse(s), rad({ x }));

  it('gives unresolved, never pole, for a float divisor of 0 whose true divisor is not 0 (ruling 31)', () => {
    expect(cause('1/((x + 10^-17) - x)', 1)).toBe('unresolved');
    expect(cause('1/(sqrt(x^2+1) - 1)', 1e-9)).toBe('unresolved');
    expect(cause('1/ln(1 + exp(-1/x^2))', 0.1)).toBe('unresolved');
  });

  it('proves the poles 1/(x-1) at 1, (x^2-1)/(x-1) at 1 and 1/sin(x) at 0 (ruling 31)', () => {
    expect(cause('1/(x-1)', 1)).toBe('pole');
    expect(cause('(x^2-1)/(x-1)', 1)).toBe('pole');
    expect(cause('1/sin(x)', 0)).toBe('pole');
    // Controller ruling 28: the point is the float's exact binary value, so a non-dyadic decimal point
    // is no pole of x minus the same decimal literal, while a dyadic one is.
    expect(cause('1/(x - 0.1)', 0.1)).toBe('unresolved');
    expect(cause('1/(x - 0.5)', 0.5)).toBe('pole');
    expect(cause('1/(x - 0.375)', 0.375)).toBe('pole');
    // Degree mode: sin at an exact multiple of 180 degrees is exactly 0 (exact quadrant reduction).
    expect(nonFiniteCause(parse('1/sin(x)'), deg({ x: 180 }))).toBe('pole');
  });

  it('whenever it says pole, exact re-evaluation of the singular operand agrees (ruling 31 property)', async () => {
    // A divisor g - c, with c the float value of g at x, is 0 in floats; its exact value at the
    // float x is 0 only when g's float evaluation was exact. Each wrap reaches one prover route;
    // the re-check is the test's own BigInt oracle (hasTrueSingularity), never the prover's code.
    const poles = new Map<Wrap, number>();
    let unresolved = 0;
    await fc.assert(
      fc.property(
        rationalAst,
        fc.boolean(),
        fc.constantFrom(...WRAPS),
        fc.oneof(
          fc.integer({ min: -50, max: 50 }).map((n) => n / 10),
          fc.integer({ min: -40, max: 40 }).map((n) => n / 8),
          fc.double({ min: -5, max: 5, noNaN: true }),
        ),
        fc.integer({ min: -4, max: 4 }),
        (g, shifted, wrap, xRad, k) => {
          const degree = DEG_WRAPS.has(wrap);
          // Degree wraps sit at a multiple of 90 where the function is 0 in floats: sin and tan at
          // even multiples, cos and cot at odd ones.
          const odd = wrap === 'degCos' || wrap === 'degCot';
          const x = degree ? 90 * (2 * k + (odd ? 1 : 0)) : xRad;
          const ctx = degree ? deg({ x }) : rad({ x });
          const c = evalReal(g, ctx);
          if (!Number.isFinite(c)) return;
          const d = shifted ? createOperatorNode('-', '-', [g, createConstantNode(c)]) : g;
          const f = createOperatorNode('/', '/', [createConstantNode(1), wrapped(wrap, d)]);
          const verdict = nonFiniteCause(f, ctx);
          if (verdict === 'unresolved') unresolved++;
          if (verdict !== 'pole') return;
          poles.set(wrap, (poles.get(wrap) ?? 0) + 1);
          expect(hasTrueSingularity(f, floatQ(x), ctx.angleUnit)).toBe(true);
        },
      ),
      { seed: SEED, numRuns: 3000 },
    );
    // The property is not vacuous: every route proved some pole, and some candidates stayed open.
    for (const wrap of WRAPS) expect([wrap, poles.get(wrap) ?? 0]).not.toEqual([wrap, 0]);
    expect(unresolved).toBeGreaterThan(0);
  }, 60_000);

  it('underflowsAnywhere flags exp underflow and not exact cancellation (ruling 30)', () => {
    const under = (s: string, x: number) => underflowsAnywhere(parse(s), rad({ x }));
    expect(under('exp(-x)', 1000)).toBe(true);
    expect(under('exp(-1000*x^2) + 1 - 1', 1)).toBe(true);
    expect(under('exp(-1000*x)', 1)).toBe(true);
    expect(under('1 + exp(-x) - 1', 1000)).toBe(true);
    expect(under('x*x', 1e-200)).toBe(true);
    expect(under('2*x - 2*x', 3)).toBe(false);
    expect(under('exp(-x)', 30)).toBe(false);
    expect(under('x - x', 1)).toBe(false);
    expect(under('sin(x)', 0)).toBe(false);
    // Math.SQRT2 is the float 1.4142135623730951: x^2 - 2 is 4.4e-16 there, far above 2^-1022.
    expect(under('x^2 - 2', Math.SQRT2)).toBe(false);
    // Bounded (ruling 16's pattern, counting the operand lists our own call reads): one evaluation
    // per node, so the 30-term chain of underflowed terms reads 182 lists; the bound is 4 times that,
    // rounded up.
    const n = 30;
    const terms = [
      ...Array.from({ length: n / 2 }, () => '+ exp(-745)'),
      ...Array.from({ length: n / 2 }, () => '- exp(-745)'),
    ];
    const counted = countedCopy(parse(`ln(0 ${terms.join(' ')})`), 730);
    const flagged = underflowsAnywhere(counted.ast, rad({ x: 0 }));
    expect(counted.reads()).toBeGreaterThan(0); // the counted copy is the AST the call walks
    expect(counted.reads()).toBeLessThanOrEqual(730);
    expect(flagged).toBe(true);
  });

  it('underflowsAnywhere counts subnormal literals and degree-mode sin and tan (A3)', () => {
    const underDeg = (s: string, x: number) => underflowsAnywhere(parse(s), deg({ x }));
    // x·pi/180 underflows to 0 while sin(x degrees) is not 0.
    expect(underDeg('sin(x)', 5e-324)).toBe(true);
    expect(underDeg('sin(x)', 1e-322)).toBe(true);
    expect(underDeg('tan(x)', 5e-324)).toBe(true);
    // Exact zeros of the quadrant reduction are no underflow.
    expect(underDeg('sin(x)', 0)).toBe(false);
    expect(underDeg('sin(x)', 180)).toBe(false);
    expect(underDeg('tan(x)', 360)).toBe(false);
    // A subnormal literal carries fewer than 53 bits.
    expect(underflowsAnywhere(parse('x*0 + 1e-320'), rad({ x: 2 }))).toBe(true);
    expect(underflowsAnywhere(parse('(1e-320/1e-17) - 9.99988867182683e-304'), rad({ x: 2 }))).toBe(
      true,
    );
    expect(underflowsAnywhere(parse('x*0 + 1e-300'), rad({ x: 2 }))).toBe(false);
  });
});

describe('evalDual in degree mode (review q-code F8)', () => {
  it.each(['sin', 'cos', 'tan', 'sec', 'csc', 'cot'])(
    '%s(x) at 30 degrees has the derivative of its own degree values',
    (fn) => {
      const ast = parse(`${fn}(x)`);
      const dual = evalDual(ast, deg({ x: 30 }), 'x');
      const h = 1e-4;
      const central =
        (evalReal(ast, deg({ x: 30 + h })) - evalReal(ast, deg({ x: 30 - h }))) / (2 * h);
      expect(dual.v).toBe(evalReal(ast, deg({ x: 30 })));
      expect(relClose(dual.d, central, 1e-7)).toBe(true);
    },
  );
});

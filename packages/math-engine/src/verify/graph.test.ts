import { describe, expect, it } from 'vitest';
import { parse, parseRelationSystem } from '../parser/parser';
import { compileRelationField } from '../parser/relation';
import { verifyGraphSamples, verifyRelationSamples } from './graph';
import { evalInterval } from './interp';
import type { CheckOutcome, Receipt, VerifyOptions } from './types';

const OPTS: VerifyOptions = { now: () => 0 };
const W: readonly [number, number] = [-10, 10];

const only = (r: Receipt): CheckOutcome => {
  expect(r.checks).toHaveLength(1);
  const [c] = r.checks;
  if (c === undefined) throw new Error('no check');
  return c;
};
const reason = (r: Receipt) => {
  const c = only(r);
  return c.status === 'skipped' ? c.reason : c.status;
};

/** C2: a graph.samples fail is re-evaluated by evalInterval at its witness abscissa. */
function expectSamplesFail(expression: string, variable: string, f: (x: number) => number) {
  const r = verifyGraphSamples(expression, variable, W, f, OPTS);
  expect(r.verdict).toBe('refuted');
  const c = only(r);
  if (c.status !== 'fail' || c.witness.kind !== 'point') throw new Error('expected a point fail');
  const x = c.witness.at[variable] ?? Number.NaN;
  const enclosure = evalInterval(parse(expression), { vars: { [variable]: x }, angleUnit: 'rad' });
  const drawn = f(x);
  expect(drawn < enclosure.lo || drawn > enclosure.hi).toBe(true);
  expect(Object.keys(c.params).toSorted()).toEqual([
    'actual',
    'claimed',
    'hi',
    'lo',
    'samples',
    'x',
  ]);
  return c;
}

describe('verifyGraphSamples (spec:646)', () => {
  it('checks a faithful plot: 64 samples in evidence, every point clean', () => {
    const r = verifyGraphSamples('sin(x) + x^2', 'x', W, (x) => Math.sin(x) + x ** 2, OPTS);
    expect(r).toMatchObject({ operation: 'graph', verdict: 'checked', claim: '[-10, 10]' });
    const c = only(r);
    expect(c).toMatchObject({ checkId: 'graph.samples', status: 'pass', params: { samples: 64 } });
    expect(Object.keys(c.params).toSorted()).toEqual(['hi', 'lo', 'samples']);
    expect(c.evidence).toHaveLength(64);
    const xs = (c.evidence ?? []).map(([x]) => x);
    expect(xs).toEqual(xs.toSorted((a, b) => a - b));
    expect(xs[0]).toBe(-10);
    expect(xs.at(-1)).toBe(10);
  });

  it('refutes a plot of the wrong function, and the enclosure at the witness excludes it', () => {
    const c = expectSamplesFail('x^2', 'x', (x) => x * x + 1);
    expect(c).toMatchObject({ witness: { kind: 'point' } });
  });

  it('refutes a sign error in one term (t is the variable)', () => {
    expectSamplesFail('t^3 - 2*t', 't', (t) => t ** 3 + 2 * t);
  });

  it('is inconclusive between the pass tolerance and 1e3 times it', () => {
    const r = verifyGraphSamples('x^2', 'x', [1, 2], (x) => x * x * (1 + 1e-7), OPTS);
    expect(reason(r)).toBe('inconclusive');
    expect(r.verdict).toBe('unverified');
  });

  it('a mismatch past 1e3 times the tolerance whose enclosure holds the drawn value is inconclusive (C1)', () => {
    // The interpreter rounds x + 10^20 - 10^20 to 0; a correct plot draws sin(x); the enclosure is [-1, 1].
    const r = verifyGraphSamples('sin(x + 10^20 - 10^20)', 'x', W, Math.sin, OPTS);
    expect(reason(r)).toBe('inconclusive');
    expect(r.verdict).toBe('unverified');
  });

  it('an absorbed term is never checked: the engine plots of sin and exp of x + 10^20 - 10^20 draw 0 and 1', () => {
    // Exact literals (ruling 112), but the interpreter and the plot both round x + 10^20 - 10^20 to 0:
    // they agree on a wrong number, and only the enclosure ([-1, 1] for sin, unbounded above for exp)
    // shows the value is not localized (rulings 116 and 120 G1; an infinite enclosure never localizes).
    const flat = (x: number) => Math.sin(x + 10 ** 20 - 10 ** 20);
    const r = verifyGraphSamples('sin(x + 10^20 - 10^20)', 'x', W, flat, OPTS);
    expect(reason(r)).toBe('inconclusive');
    expect(r.verdict).toBe('unverified');
    const one = (x: number) => Math.exp(x + 10 ** 20 - 10 ** 20);
    const e = verifyGraphSamples('exp(x + 10^20 - 10^20)', 'x', W, one, OPTS);
    expect(reason(e)).toBe('inconclusive');
    expect(e.verdict).toBe('unverified');
  });

  it('drops non-finite points (P3): log(x) on [-1, 1] passes on its clean half', () => {
    const c = only(verifyGraphSamples('log(x)', 'x', [-1, 1], Math.log, OPTS));
    expect(c.status).toBe('pass');
    expect(c.params['samples']).toBeGreaterThanOrEqual(8);
    expect(c.params['samples']).toBeLessThan(64);
    expect(c.evidence).toHaveLength(64);
  });

  it('needs 8 clean points: sqrt on negatives, or a closure that throws', () => {
    expect(reason(verifyGraphSamples('sqrt(x)', 'x', [-10, -1], Math.sqrt, OPTS))).toBe(
      'insufficient-samples',
    );
    const throws = () => {
      throw new Error('plot closure failed');
    };
    expect(reason(verifyGraphSamples('x', 'x', W, throws, OPTS))).toBe('insufficient-samples');
  });

  it('skips erf as unsupported (spec 3.8)', () => {
    expect(reason(verifyGraphSamples('erf(x)', 'x', W, () => 0, OPTS))).toBe('unsupported');
  });

  it.each([
    ['2 +', 'x', W],
    ['x > 1', 'x', W],
    ['x * a', 'x', W],
    ['x + 1', 'x + 1', W],
    ['x', 'x', [1, 1]],
    ['x', 'x', [0, Number.POSITIVE_INFINITY]],
  ] as const)('%s in %s over %j is skipped unsupported', (expression, variable, window) => {
    const r = verifyGraphSamples(expression, variable, window, (x) => x, OPTS);
    expect(reason(r)).toBe('unsupported');
    expect(only(r).params).toMatchObject({ samples: 0 });
  });

  it('a spent budget skips the check as budget (P6)', () => {
    const r = verifyGraphSamples('x', 'x', W, (x) => x, { now: () => 0, budgetMs: 0 });
    expect(reason(r)).toBe('budget');
  });

  it('is deterministic for a given seed and draws inside the window', () => {
    const run = () => verifyGraphSamples('x^3', 'x', [2, 3], (x) => x ** 3, OPTS);
    const a = run();
    expect(a).toStrictEqual(run());
    for (const [x] of only(a).evidence ?? []) expect(x >= 2 && x <= 3).toBe(true);
  });

  it('a literal the float cannot hold is unverified, whole: the plot of 0 for (10000000000000001 - 10000000000000000)*x (ruling 111)', () => {
    // Both literals read as 10^16, so the interpreter and the plot both read 0*x; the curve is x.
    const expression = '(10000000000000001 - 10000000000000000)*x';
    const r = verifyGraphSamples(expression, 'x', W, () => 0, { now: () => 0 });
    expect(r).toMatchObject({
      verdict: 'unverified',
      readAs: expression,
      seed: `graph|${expression}|[-10, 10]`,
      assumptions: [{ id: 'domain.real', params: {} }],
    });
    expect(only(r)).toStrictEqual({
      checkId: 'graph.samples',
      obligations: ['graph.samples'],
      strength: 'numeric',
      params: {},
      status: 'skipped',
      reason: 'unsupported',
    });
  });

  it('a name ending in 0e does not hide the next literal: x0e+10000000000000001 is unverified (ruling 115)', () => {
    // The name x0e is read whole (mathjs isAlpha), so 10000000000000001 is a literal of its own, and the
    // float cannot hold it: the interpreter and the plot would both read x0e + 10^16 - 10^16.
    const expression = 'x0e+10000000000000001-10000000000000000';
    const r = verifyGraphSamples(expression, 'x0e', W, (x) => x + 1, OPTS);
    expect(r).toMatchObject({ verdict: 'unverified', readAs: expression });
    expect(only(r)).toStrictEqual({
      checkId: 'graph.samples',
      obligations: ['graph.samples'],
      strength: 'numeric',
      params: {},
      status: 'skipped',
      reason: 'unsupported',
    });
  });

  it('a drawn value outside the band of a tight enclosure is never checked: 10^7*x - 10^7*x drawn as 0.01x, sin(x) + 10^8 - 10^8 drawn as sin(x) + 0.1 (ruling 122)', () => {
    // The term scale T sums the cancelling terms (2*10^7*|x|, 2*10^8), so tol * T admits a drawn value
    // 0.02*|x| or 0.2 away, while the enclosure of each expression is within 1e-7 of the true value at
    // every sample: only the band test keeps the plotted 0.1 out. The faithful plots still read checked.
    const r = verifyGraphSamples('10^7*x - 10^7*x', 'x', W, (x) => 0.01 * x, OPTS);
    expect(reason(r)).toBe('inconclusive');
    expect(r.verdict).toBe('unverified');
    const s = verifyGraphSamples('sin(x) + 10^8 - 10^8', 'x', W, (x) => Math.sin(x) + 0.1, OPTS);
    expect(reason(s)).toBe('inconclusive');
    expect(s.verdict).toBe('unverified');
    expect(verifyGraphSamples('10^7*x - 10^7*x', 'x', W, () => 0, OPTS).verdict).toBe('checked');
    expect(verifyGraphSamples('sin(x) + 10^8 - 10^8', 'x', W, Math.sin, OPTS).verdict).toBe(
      'checked',
    );
  });
});

describe('verifyRelationSamples (spec:647, ruling 94)', () => {
  const field = (relation: string) => {
    const [rel] = parseRelationSystem(relation);
    if (rel === undefined) throw new Error('no relation');
    return compileRelationField(rel);
  };

  it.each(['y > x^2', 'x^2 + y^2 <= 25', 'y = sin(x)'])(
    'checks the engine field of %s',
    (relation) => {
      const r = verifyRelationSamples(relation, W, W, field(relation), OPTS);
      expect(r.verdict).toBe('checked');
      const c = only(r);
      expect(c).toMatchObject({ checkId: 'graph.relationSigns', status: 'pass' });
      expect(Object.keys(c.params).toSorted()).toEqual(['hi', 'lo', 'samples', 'yhi', 'ylo']);
    },
  );

  it('U22: a flipped-sign field is refuted, and the side enclosures at the witness exclude 0', () => {
    const f = field('y > x^2');
    const r = verifyRelationSamples('y > x^2', W, W, (x, y) => -f(x, y), OPTS);
    expect(r.verdict).toBe('refuted');
    const c = only(r);
    if (c.status !== 'fail' || c.witness.kind !== 'point') throw new Error('expected a point fail');
    expect(Object.keys(c.params).toSorted()).toEqual([
      'hi',
      'lo',
      'samples',
      'x',
      'y',
      'yhi',
      'ylo',
    ]);
    const { x = Number.NaN, y = Number.NaN } = c.witness.at;
    const ctx = { vars: { x, y }, angleUnit: 'rad' as const };
    const L = evalInterval(parse('y'), ctx);
    const R = evalInterval(parse('x^2'), ctx);
    const drawn = -f(x, y);
    expect(drawn <= 0 ? L.lo > R.hi : L.hi < R.lo).toBe(true);
  });

  it('a sign flipped only inside the 1e-6 fail band is inconclusive, never a fail', () => {
    const f = field('y > x^2');
    const inner = (x: number, y: number) => {
      const d = f(x, y);
      return Math.abs(d) < 1e-6 ? -d : d;
    };
    const r = verifyRelationSamples('y > x^2', [-1e-3, 1e-3], [-1e-12, 1e-12], inner, OPTS);
    expect(reason(r)).toBe('inconclusive');
  });

  it('points inside the 1e-9 boundary band are dropped, so a flipped field there is never refuted', () => {
    const f = field('y > 10^-10*x');
    const r = verifyRelationSamples(
      'y > 10^-10*x',
      [-1, 1],
      [-1e-12, 1e-12],
      (x, y) => -f(x, y),
      OPTS,
    );
    expect(reason(r)).toBe('insufficient-samples');
    expect(only(r).params['samples']).toBe(0);
  });

  it('a sign disagreement past the 1e-6 band whose side enclosures overlap is inconclusive (C1)', () => {
    // The interpreter reads the right side as sin(0) = 0; the correct field is y - sin(x).
    const r = verifyRelationSamples(
      'y > sin(x + 10^20 - 10^20)',
      W,
      [-1, 1],
      (x, y) => y - Math.sin(x),
      OPTS,
    );
    expect(reason(r)).toBe('inconclusive');
  });

  it('an absorbed term is never checked: the engine field of y > sin(x + 10^20 - 10^20) shades y > 0', () => {
    const relation = 'y > sin(x + 10^20 - 10^20)';
    const r = verifyRelationSamples(relation, W, W, field(relation), OPTS);
    expect(reason(r)).toBe('inconclusive');
    expect(r.verdict).toBe('unverified');
  });

  it.each([['y > x + z'], ['y >'], ['erf(x) < y']])('%s is skipped unsupported', (relation) => {
    expect(reason(verifyRelationSamples(relation, W, W, () => 1, OPTS))).toBe('unsupported');
  });

  it('a bad y window is unsupported; a spent budget is budget', () => {
    expect(reason(verifyRelationSamples('y > x', W, [2, 1], () => 1, OPTS))).toBe('unsupported');
    expect(
      reason(verifyRelationSamples('y > x', W, W, () => 1, { now: () => 0, budgetMs: 0 })),
    ).toBe('budget');
  });

  it('a literal the float cannot hold is unverified, whole: y > (10000000000000001 - 10000000000000000)*x shaded as y > 0 (ruling 111)', () => {
    // The engine field reads 0*x on the right, so it shades y > 0; the relation is y > x.
    const relation = 'y > (10000000000000001 - 10000000000000000)*x';
    const r = verifyRelationSamples(relation, W, W, field(relation), OPTS);
    expect(r).toMatchObject({ verdict: 'unverified', readAs: relation });
    expect(only(r)).toMatchObject({
      checkId: 'graph.relationSigns',
      params: {},
      status: 'skipped',
      reason: 'unsupported',
    });
  });
});

describe('S3 graph verifiers request every obligation their checks cover (d-truth 3)', () => {
  it.each([
    verifyGraphSamples('x^2', 'x', W, (x) => x * x, OPTS),
    verifyRelationSamples('y > x', W, W, (x, y) => y - x, OPTS),
  ])('receipt %#', (r) => {
    const requested = new Set(r.obligations.map((o) => o.id));
    for (const c of r.checks) for (const id of c.obligations) expect(requested.has(id)).toBe(true);
  });
});

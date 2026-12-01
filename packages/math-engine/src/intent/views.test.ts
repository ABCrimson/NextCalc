import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  createConstantNode,
  createFunctionNode,
  createOperatorNode,
  createSymbolNode,
  createUnaryOperatorNode,
  type ExpressionNode,
} from '../parser/ast';
import { parse } from '../parser/parser';
import { astToLatex, astToLatexExact, astToString } from '../symbolic/print';
import { formatAst, verifyDerivative, verifyGraphSamples } from '../verify';
import { verifyEvaluation } from '../verify/evaluation';
import { MUST_REFUTE } from '../verify/fixtures/audit-2026-11-16';
import { evalInterval } from '../verify/interp';
import type { AngleUnit, CheckOutcome } from '../verify/types';
import { classifyInput, type Intent } from './classify';
import { compileFunction1D } from './compile';
import * as barrel from './index';
import {
  DERIVATIVE_VIEW,
  GRAPH_VIEW,
  LINE_WINDOW,
  ROOTS_VIEW,
  VALUE_VIEW,
  VIEW_IDS,
  VIEW_RANKS,
  VIEW_SPECS,
  type ViewContext,
  type ViewId,
  type ViewResult,
  type ViewSpec,
  viewsFor,
} from './views';

const FUNCTION: Intent = { kind: 'function', text: 'x^2', variable: 'x', params: [] };
const NUMBER: Intent = { kind: 'number', text: '2+3' };

/** A spec that applies to the intent kinds given and never runs (viewsFor only reads id, rank and applies). */
function fake(
  id: ViewId,
  kinds: readonly Intent['kind'][],
  rank: number = VIEW_RANKS[id],
): ViewSpec {
  return {
    id,
    rank,
    applies: (intent) => kinds.includes(intent.kind),
    run: () => {
      throw new Error(`fake ${id} must not run`);
    },
  };
}

describe('viewsFor (3.9.3, 6.3 row U3)', () => {
  it('ranks check 5, value 10, exact 15, graph 20, roots 30, derivative 40', () => {
    expect(VIEW_IDS).toEqual(['value', 'exact', 'graph', 'roots', 'derivative', 'check']);
    expect(VIEW_RANKS).toEqual({
      check: 5,
      value: 10,
      exact: 15,
      graph: 20,
      roots: 30,
      derivative: 40,
    });
    expect(LINE_WINDOW).toEqual([-10, 10]);
  });

  it('returns the applicable specs in rank order, whatever order they are listed in', () => {
    const all = (['derivative', 'check', 'roots', 'value', 'graph', 'exact'] as const).map((id) =>
      fake(id, ['function', 'number']),
    );
    expect(viewsFor(FUNCTION, all).map((s) => s.id)).toEqual([
      'check',
      'value',
      'exact',
      'graph',
      'roots',
      'derivative',
    ]);
  });

  it('keeps only the specs that apply', () => {
    const specs = [
      fake('graph', ['function']),
      fake('value', ['number']),
      fake('roots', ['function', 'equation']),
      fake('derivative', ['function']),
    ];
    expect(viewsFor(FUNCTION, specs).map((s) => s.id)).toEqual(['graph', 'roots', 'derivative']);
    expect(viewsFor(NUMBER, specs).map((s) => s.id)).toEqual(['value']);
    expect(viewsFor({ kind: 'empty' }, specs)).toEqual([]);
  });

  it('breaks a rank tie by VIEW_IDS order', () => {
    const tied = (['check', 'derivative', 'roots', 'graph', 'exact', 'value'] as const).map((id) =>
      fake(id, ['function'], 7),
    );
    expect(viewsFor(FUNCTION, tied).map((s) => s.id)).toEqual([...VIEW_IDS]);
  });

  it('defaults to VIEW_SPECS, which is listed in rank order', () => {
    expect(viewsFor(FUNCTION)).toEqual(viewsFor(FUNCTION, VIEW_SPECS));
    const order = (s: ViewSpec) => [s.rank, VIEW_IDS.indexOf(s.id)] as const;
    expect(VIEW_SPECS.map(order)).toEqual(
      VIEW_SPECS.map(order).toSorted((a, b) => a[0] - b[0] || a[1] - b[1]),
    );
  });
});

describe('the ./intent barrel (E9)', () => {
  it('exports the runtime names of spec 3.9 (later tasks add their view constants)', () => {
    expect(Object.keys(barrel)).toEqual(
      expect.arrayContaining([
        'KNOWN_FUNCTIONS',
        'LINE_ERROR_CODES',
        'LINE_WINDOW',
        'REWRITE_REASONS',
        'UNSUPPORTED_REASONS',
        'VIEW_IDS',
        'VIEW_RANKS',
        'VIEW_SPECS',
        'classifyInput',
        'compileFunction1D',
        'normalizeLineInput',
        'viewsFor',
      ]),
    );
  });
});

// Task 14: the value view (spec 3.9.3 value row, spec:1163, spec:1172, spec:1174; 6.3 rows U4-U10).
describe('the value view (Task 14)', () => {
  const valueCtx = (angleUnit: AngleUnit): ViewContext => ({
    angleUnit,
    softDeadlineAt: Number.POSITIVE_INFINITY,
    now: () => 0,
  });
  const numberIntent = (text: string): Intent => ({ kind: 'number', text });

  /** The value view on a number intent; it must return a result whose verdict is its receipt's (E8). */
  function runValue(text: string, angleUnit: AngleUnit): ViewResult {
    const result = VALUE_VIEW.run(numberIntent(text), valueCtx(angleUnit));
    if (result === null) throw new Error(`the value view returned null for ${text}`);
    expect(result.verdict).toBe(result.receipt.verdict);
    expect(result.id).toBe('value');
    return result;
  }
  const display = (result: ViewResult) => {
    if (result.display.id !== 'value') throw new Error('expected a value display');
    return result.display;
  };
  /** C2: a value fail whose claim lies outside the evalInterval enclosure of the expression. */
  const excludedByEnclosure = (expression: string, angleUnit: AngleUnit, claimed: number) => {
    const enclosure = evalInterval(parse(expression), { vars: {}, angleUnit });
    return claimed < enclosure.lo || claimed > enclosure.hi;
  };
  const failOf = (checks: readonly CheckOutcome[], id: CheckOutcome['checkId']) =>
    checks.find((c) => c.checkId === id && c.status === 'fail');

  it('is registered at rank 10 for number intents only', () => {
    expect(VIEW_SPECS).toContain(VALUE_VIEW);
    expect(VALUE_VIEW.rank).toBe(10);
    expect(viewsFor(numberIntent('1 + 1'))).toContain(VALUE_VIEW);
    const fn: Intent = { kind: 'function', text: 'x^2', variable: 'x', params: [] };
    expect(VALUE_VIEW.applies(fn)).toBe(false);
    expect(VALUE_VIEW.run(fn, valueCtx('rad'))).toBeNull();
  });

  it('U4, U6: sqrt(10^16+1) - 10^8 is reported unverified by run, never checked', () => {
    const result = runValue('sqrt(10^16+1) - 10^8', 'rad');
    expect(result.verdict).toBe('unverified');
    expect(['checked', 'proved']).not.toContain(result.verdict);
  });

  it('U5: the MUST_REFUTE rows web-components-calculator-01 and -02 are refuted by the value verifier', () => {
    const rows = MUST_REFUTE.filter((row) => row.operation === 'evaluate');
    expect(rows.map((row) => `${row.id}:${row.decidingCheck}`)).toEqual([
      'web-components-calculator-01:value.specialAngle',
      'web-components-calculator-02:value.dualEvaluation',
    ]);
    for (const row of rows) {
      const expression = String(row.args['expression']);
      const angleUnit: AngleUnit = row.args['angleUnit'] === 'deg' ? 'deg' : 'rad';
      const claimed = Number(row.claim);
      const receipt = verifyEvaluation(expression, claimed, { now: () => 0, angleUnit });
      expect(receipt.verdict).toBe('refuted');
      expect(failOf(receipt.checks, row.decidingCheck)).toBeDefined();
      expect(excludedByEnclosure(expression, angleUnit, claimed)).toBe(true);
    }
  });

  it.each([
    ['sin(180)', 'deg'],
    ['cos(90)', 'deg'],
    ['sin(pi)', 'rad'],
  ] as const)('U7: %s in %s is proved and displays 0', (text, angleUnit) => {
    const result = runValue(text, angleUnit);
    expect(result.verdict).toBe('proved');
    expect(display(result)).toMatchObject({ plain: '0', latex: '0', exact: '0' });
  });

  it.each([16331239353195370, Number.POSITIVE_INFINITY])(
    'U8: tan(90) in DEG claimed %s is refuted by value.specialAngle',
    (claimed) => {
      const receipt = verifyEvaluation('tan(90)', claimed, { now: () => 0, angleUnit: 'deg' });
      expect(receipt.verdict).toBe('refuted');
      expect(failOf(receipt.checks, 'value.specialAngle')).toMatchObject({
        witness: { kind: 'value', expected: 'undefined' },
      });
    },
  );

  it('U8 (ruling 96): the value view on tan(90) in DEG, at the engine value, is refuted', () => {
    const result = runValue('tan(90)', 'deg');
    expect(result.receipt.claim).toBe('Infinity');
    expect(result.verdict).toBe('refuted');
    expect(display(result)).toMatchObject({ plain: 'Infinity', latex: '\\infty' });
  });

  it.each(['csc(pi)', 'cot(pi)', '1/sin(pi)'])(
    'U9: %s in RAD at the engine value is never checked',
    (text) => {
      const result = runValue(text, 'rad');
      expect(['checked', 'proved']).not.toContain(result.verdict);
    },
  );

  it('U10: sin(10^-10) claimed 0 is refuted by value.dualEvaluation; the engine value is checked', () => {
    const receipt = verifyEvaluation('sin(10^-10)', 0, { now: () => 0 });
    expect(receipt.verdict).toBe('refuted');
    expect(failOf(receipt.checks, 'value.dualEvaluation')).toBeDefined();
    expect(excludedByEnclosure('sin(10^-10)', 'rad', 0)).toBe(true);
    expect(runValue('sin(10^-10)', 'rad').verdict).toBe('checked');
  });

  it('display: 0.1 + 0.2 shows 0.3 with the exact 3/10; the receipt keeps the binary float', () => {
    const result = runValue('0.1 + 0.2', 'rad');
    expect(result.verdict).toBe('proved');
    expect(display(result)).toStrictEqual({
      id: 'value',
      plain: '0.3',
      latex: '0.3',
      exact: '3/10',
    });
    expect(result.receipt.claim).toBe('0.30000000000000004');
  });

  it('display: a special angle shows the table value with its closed form', () => {
    expect(display(runValue('sin(30)', 'deg'))).toStrictEqual({
      id: 'value',
      plain: '0.5',
      latex: '0.5',
      exact: '1/2',
    });
    expect(display(runValue('sin(60)', 'deg'))).toStrictEqual({
      id: 'value',
      plain: String(Math.sqrt(3) / 2),
      latex: String(Math.sqrt(3) / 2),
      exact: '√3/2',
      rounded: true,
    });
  });

  it('display: a checked value shows the verified claim, a small one in powers of ten, never 0', () => {
    expect(display(runValue('sqrt(2)', 'rad'))).toStrictEqual({
      id: 'value',
      plain: String(Math.SQRT2),
      latex: String(Math.SQRT2),
    });
    const small = runValue('sin(10^-10)', 'rad');
    expect(small.verdict).toBe('checked');
    expect(display(small)).toStrictEqual({
      id: 'value',
      plain: '1e-10',
      latex: '1\\times 10^{-10}',
    });
  });

  it('display: a proved small value shows its exact decimal, never 0 (ruling 117)', () => {
    const small = runValue('10^-10', 'rad');
    expect(small.verdict).toBe('proved');
    expect(display(small)).toStrictEqual({
      id: 'value',
      plain: '0.0000000001',
      latex: '0.0000000001',
      exact: '1/10000000000',
    });
  });

  it('display: an exact integer past 2^53 shows q, never its float (spec:1163)', () => {
    const result = runValue('9007199254740992 + 1', 'rad');
    expect(result.verdict).toBe('proved');
    expect(result.receipt.claim).toBe('9007199254740992');
    expect(display(result)).toStrictEqual({
      id: 'value',
      plain: '9007199254740993',
      latex: '9007199254740993',
      exact: '9007199254740993',
    });
  });

  it('display: a decimal that does not terminate is marked rounded; one that does is exact (ruling 117)', () => {
    expect(display(runValue('1/3', 'rad'))).toStrictEqual({
      id: 'value',
      plain: '0.3333333333333333',
      latex: '0.3333333333333333',
      exact: '1/3',
      rounded: true,
    });
    expect(display(runValue('2^53 + 0.5', 'rad'))).toStrictEqual({
      id: 'value',
      plain: '9007199254740992.5',
      latex: '9007199254740992.5',
      exact: '18014398509481985/2',
    });
  });

  it('ruling 103: the angle unit is the context unit, for evaluate and the verifier alike', () => {
    const deg = runValue('sin(30)', 'deg');
    const rad = runValue('sin(30)', 'rad');
    expect(deg.receipt.claim).toBe('0.49999999999999994');
    expect(rad.receipt.claim).toBe('-0.9880316240928618');
    expect(deg.receipt.assumptions.map((a) => a.id)).toContain('angle.degrees');
    expect(rad.receipt.assumptions.map((a) => a.id)).toContain('angle.radians');
    expect(rad.verdict).toBe('checked');
  });

  it('spec:1174: past the soft deadline every check is skipped budget and the result is unverified', () => {
    const late = VALUE_VIEW.run(numberIntent('0.1 + 0.2'), {
      angleUnit: 'rad',
      softDeadlineAt: -1,
      now: () => 0,
    });
    expect(late?.verdict).toBe('unverified');
    expect(late?.receipt.checks.every((c) => c.status === 'skipped' && c.reason === 'budget')).toBe(
      true,
    );
  });

  it('returns null when the producer gives no number', () => {
    expect(VALUE_VIEW.run(numberIntent('1/0'), valueCtx('rad'))).toBeNull();
  });

  it('ruling 111: a literal the float cannot hold is unverified, so the Line shows no value (P7)', () => {
    // evaluate() reads both literals as 10^16 too: the engine value 0 is not the value 1.
    const result = runValue('10000000000000001 - 10000000000000000', 'rad');
    expect(result.receipt.claim).toBe('0');
    expect(result.verdict).toBe('unverified');
    expect(
      result.receipt.checks.every((c) => c.status === 'skipped' && c.reason === 'unsupported'),
    ).toBe(true);
    expect(display(result)).not.toHaveProperty('exact');
    expect(display(result)).not.toHaveProperty('rounded');
  });
});

/** A distant deadline and a frozen clock: the same verdict on any machine (spec:1174). DEG on purpose: the
 *  graph view runs in radians whatever the store says (spec:1164). */
const GRAPH_CTX: ViewContext = {
  angleUnit: 'deg',
  softDeadlineAt: Number.POSITIVE_INFINITY,
  now: () => 0,
};
const fnIntent = (text: string, variable = 'x', params: readonly string[] = []): Intent => ({
  kind: 'function',
  text,
  variable,
  params,
});
const relationIntent = (text: string, variables: readonly string[] = ['x', 'y']): Intent => ({
  kind: 'relation',
  text,
  variables,
});

describe('GRAPH_VIEW (spec 3.9.3 graph row, spec:1164)', () => {
  it('U13: row 9 `2x+3=7` graphs and verifies F = (2x+3) - (7)', () => {
    const { intent } = classifyInput('2x+3=7');
    if (intent.kind !== 'equation') throw new Error(`row 9 is an equation, got ${intent.kind}`);
    expect(GRAPH_VIEW.applies(intent)).toBe(true);
    const result = GRAPH_VIEW.run(intent, GRAPH_CTX);
    if (result === null) throw new Error('row 9 has a graph view');
    expect(result.verdict).toBe('checked');
    expect(result.verdict).toBe(result.receipt.verdict);
    expect(result.display).toEqual({
      id: 'graph',
      spec: {
        kind: 'equation',
        lhs: intent.lhs,
        rhs: intent.rhs,
        variable: 'x',
        window: [-10, 10],
        angleUnit: 'rad',
      },
    });
    // What was sampled is F = 2x - 4, not the left side 2x + 3: every evidence pair lies on F.
    const check = result.receipt.checks.find((c) => c.checkId === 'graph.samples');
    expect(check?.status).toBe('pass');
    const evidence = check?.evidence ?? [];
    expect(evidence.length).toBeGreaterThan(0);
    for (const [x, y] of evidence) {
      const f = 2 * x - 4;
      expect(Math.abs(y - f)).toBeLessThanOrEqual(1e-9 * Math.max(1, Math.abs(f)));
    }
    // The main thread compiles the same string (spec 4.2): F vanishes at the root 2.
    expect(
      compileFunction1D(`(${intent.lhs}) - (${intent.rhs})`, 'x', { angleMode: 'rad' })(2),
    ).toBe(0);
  });

  it('U21: a claimed closure off by 1e-7 relative is skipped inconclusive, never failed', () => {
    const exact = compileFunction1D('x^2 + 1', 'x', { angleMode: 'rad' });
    const receipt = verifyGraphSamples('x^2 + 1', 'x', LINE_WINDOW, (x) => exact(x) * (1 + 1e-7), {
      now: () => 0,
    });
    const check = receipt.checks.find((c) => c.checkId === 'graph.samples');
    expect(check).toMatchObject({ status: 'skipped', reason: 'inconclusive' });
    expect(receipt.checks.some((c) => c.status === 'fail')).toBe(false);
    expect(receipt.verdict).toBe('unverified');
  });

  it('an absorbed term is never checked: the graphs of sin and exp of x + 10^20 - 10^20 read unverified (rulings 116, 120)', () => {
    // The closure Task 8 compiles absorbs x (x + 10^20 rounds to 10^20) and draws the constants 0 and 1;
    // the interpreter's float reading agrees with it, and only the enclosure ([-1, 1] for sin, unbounded
    // above for exp) shows that no sample is localized (ruling 120 G1: two finite ends and the width rule).
    for (const [text, drawn] of [
      ['sin(x + 10^20 - 10^20)', 0],
      ['exp(x + 10^20 - 10^20)', 1],
    ] as const) {
      const closure = compileFunction1D(text, 'x', { angleMode: 'rad' });
      expect([text, closure(-7), closure(3)]).toEqual([text, drawn, drawn]);
      const result = GRAPH_VIEW.run(fnIntent(text), GRAPH_CTX);
      if (result === null) throw new Error(`${text} has a graph view`);
      expect([text, result.verdict]).toEqual([text, 'unverified']);
      expect(result.verdict).toBe(result.receipt.verdict);
      expect(result.receipt.checks.find((c) => c.checkId === 'graph.samples')).toMatchObject({
        status: 'skipped',
        reason: 'inconclusive',
      });
      expect(result.receipt.checks.some((c) => c.status === 'fail')).toBe(false);
    }
  });

  it('builds a function GraphSpec on LINE_WINDOW in radians whatever ctx.angleUnit says', () => {
    // Rows 10, 12 (`y = x^2` reads as the function x^2), 13, 18, 19, 21 of spec:1068-1089, and a trig curve.
    for (const [text, variable] of [
      ['x^3 - 3x^2 + 2x', 'x'],
      ['x^2', 'x'],
      ['x^2 - 4', 'x'],
      ['sin(x)/x', 'x'],
      ['e^x', 'x'],
      ['2pi r', 'r'],
      ['sin(x)', 'x'],
    ] as const) {
      const result = GRAPH_VIEW.run(fnIntent(text, variable), GRAPH_CTX);
      expect([text, result?.verdict]).toEqual([text, 'checked']);
      expect(result?.verdict).toBe(result?.receipt.verdict);
      expect(result?.display).toEqual({
        id: 'graph',
        spec: { kind: 'function', text, variable, window: [-10, 10], angleUnit: 'rad' },
      });
    }
  });

  it('builds a relation GraphSpec with yWindow [-10, 10] for relations in exactly x and y', () => {
    // Rows 14 (implicit curve) and 15 (region).
    for (const text of ['x^2 + y^2 = 25', 'y < 2x + 1']) {
      const intent = relationIntent(text);
      expect(GRAPH_VIEW.applies(intent)).toBe(true);
      const result = GRAPH_VIEW.run(intent, GRAPH_CTX);
      expect([text, result?.verdict]).toEqual([text, 'checked']);
      expect(result?.verdict).toBe(result?.receipt.verdict);
      expect(result?.receipt.checks.map((c) => c.checkId)).toContain('graph.relationSigns');
      expect(result?.display).toEqual({
        id: 'graph',
        spec: { kind: 'relation', text, angleUnit: 'rad', window: [-10, 10], yWindow: [-10, 10] },
      });
    }
  });

  it('returns null for a relation chain (one relation per Graph view in S3)', () => {
    expect(GRAPH_VIEW.run(relationIntent('0 < y < x'), GRAPH_CTX)).toBeNull();
  });

  it('applies only to function and one-variable equation intents with no params and to {x, y} relations', () => {
    expect(GRAPH_VIEW.applies(fnIntent('a e^(-b t) cos(w t)', 't', ['a', 'b', 'w']))).toBe(false); // row 22
    expect(
      GRAPH_VIEW.applies({
        kind: 'equation',
        text: 'x + y + z = 1',
        lhs: 'x + y + z',
        rhs: '1',
        variable: 'x',
        params: ['y', 'z'],
      }),
    ).toBe(false); // row 29
    expect(GRAPH_VIEW.applies(relationIntent('x < t', ['t', 'x']))).toBe(false);
    for (const intent of [
      { kind: 'empty' },
      { kind: 'number', text: '2+3*4' },
      { kind: 'check', left: 'x(x-1)', right: 'x^2 - x', variables: ['x'] },
      { kind: 'error', code: 'unexpected-end', at: 2 },
      { kind: 'unsupported', reason: 'units' },
    ] satisfies Intent[]) {
      expect([intent.kind, GRAPH_VIEW.applies(intent)]).toEqual([intent.kind, false]);
    }
  });

  it('past the soft deadline every check is skipped budget, so the view is unverified (spec:1174)', () => {
    const result = GRAPH_VIEW.run(fnIntent('x^2'), {
      angleUnit: 'rad',
      softDeadlineAt: -1,
      now: () => 0,
    });
    expect(result?.receipt.checks.length).toBeGreaterThan(0);
    for (const c of result?.receipt.checks ?? []) {
      expect(c).toMatchObject({ status: 'skipped', reason: 'budget' });
    }
    expect(result?.verdict).toBe('unverified');
  });

  it('returns null when the producer cannot read the text', () => {
    expect(GRAPH_VIEW.run(fnIntent('2+'), GRAPH_CTX)).toBeNull();
    expect(GRAPH_VIEW.run(relationIntent('y < ('), GRAPH_CTX)).toBeNull();
  });

  it('is registered after the value view, reached through viewsFor and the barrel', () => {
    expect(VIEW_SPECS.indexOf(GRAPH_VIEW)).toBeGreaterThan(VIEW_SPECS.indexOf(VALUE_VIEW));
    expect(GRAPH_VIEW.rank).toBe(20);
    expect(viewsFor(fnIntent('x^2')).map((s) => s.id)).toContain('graph');
    expect(viewsFor({ kind: 'number', text: '2' }).map((s) => s.id)).not.toContain('graph');
    expect(barrel.GRAPH_VIEW).toBe(GRAPH_VIEW);
  });
});

describe('ROOTS_VIEW (spec 3.9.3 roots row, 3.6.1 certifiedRoots, acceptance 7 data)', () => {
  const CTX: ViewContext = {
    angleUnit: 'rad',
    softDeadlineAt: Number.POSITIVE_INFINITY,
    now: () => 0,
  };
  const fn = (text: string, variable = 'x', params: readonly string[] = []): Intent => ({
    kind: 'function',
    text,
    variable,
    params,
  });
  const eq = (
    lhs: string,
    rhs: string,
    variable = 'x',
    params: readonly string[] = [],
  ): Intent => ({
    kind: 'equation',
    text: `${lhs} = ${rhs}`,
    lhs,
    rhs,
    variable,
    params,
  });
  const rootsOf = (view: ViewResult | null) => {
    if (view === null || view.display.id !== 'roots') throw new Error('expected a roots view');
    return view.display;
  };

  it('applies to a function or an equation in one variable with no params, and to nothing else', () => {
    expect(ROOTS_VIEW.applies(fn('x^2 - 4'))).toBe(true);
    expect(ROOTS_VIEW.applies(eq('2x+3', '7'))).toBe(true);
    expect(ROOTS_VIEW.applies(fn('a e^(-b t) cos(w t)', 't', ['a', 'b', 'w']))).toBe(false);
    expect(ROOTS_VIEW.applies(eq('x + y + z', '1', 'x', ['y', 'z']))).toBe(false);
    expect(ROOTS_VIEW.applies({ kind: 'number', text: '2+3*4' })).toBe(false);
    expect(
      ROOTS_VIEW.applies({ kind: 'relation', text: 'y < 2x + 1', variables: ['x', 'y'] }),
    ).toBe(false);
    expect(ROOTS_VIEW.applies({ kind: 'empty' })).toBe(false);
  });

  it('is in VIEW_SPECS at rank 30, after the graph view', () => {
    expect(ROOTS_VIEW.id).toBe('roots');
    expect(ROOTS_VIEW.rank).toBe(30);
    expect(VIEW_SPECS).toContain(ROOTS_VIEW);
    const ids = viewsFor(fn('x^2 - 4')).map((spec) => spec.id);
    expect(ids.indexOf('roots')).toBeGreaterThan(ids.indexOf('graph'));
  });

  it('lists the certified decimals of the example in ascending order (row 10)', () => {
    const view = ROOTS_VIEW.run(fn('x^3 - 3x^2 + 2x'), CTX);
    expect(view?.verdict).toBe('proved');
    expect(view?.verdict).toBe(view?.receipt.verdict);
    expect(view?.receipt.operation).toBe('solve');
    expect(rootsOf(view)).toEqual({
      id: 'roots',
      complete: true,
      roots: [
        { plain: '0.00000000', latex: '0.00000000', multiplicity: 1 },
        { plain: '1.0000000', latex: '1.0000000', multiplicity: 1 },
        { plain: '2.00000000', latex: '2.00000000', multiplicity: 1 },
      ],
    });
    // Steps come from curateTrace, as LaTeX of the step's before and after (spec:1138).
    expect(view?.steps?.length).toBeGreaterThan(0);
    for (const step of view?.steps ?? []) {
      expect(typeof step.beforeLatex).toBe('string');
      expect(typeof step.afterLatex).toBe('string');
    }
  });

  it('shows a multiplicity only when certified', () => {
    expect(rootsOf(ROOTS_VIEW.run(fn('x^2'), CTX)).roots).toEqual([
      { plain: '0.00000000', latex: '0.00000000', multiplicity: 2 },
    ]);
    const some = ROOTS_VIEW.run(fn('sin(x)/x'), CTX);
    expect(some?.verdict).toBe('checked');
    const display = rootsOf(some);
    expect(display.complete).toBe(false);
    expect(display.roots.some((root) => root.plain === '3.141592653589793')).toBe(true);
    for (const root of display.roots) expect(root).not.toHaveProperty('multiplicity');
    // Roots outside [-10, 10] are listed here only (spec:1174); the graph markers drop them.
    expect(display.roots.some((root) => Math.abs(Number(root.plain)) > 10)).toBe(true);
  });

  it('solves an equation as F = (lhs) - (rhs), in radians whatever ctx.angleUnit (spec:1165)', () => {
    const nine = ROOTS_VIEW.run(eq('2x+3', '7'), CTX);
    expect(nine?.verdict).toBe('proved');
    expect(nine?.receipt.input).toEqual({ equation: '(2x+3) - (7)', variable: 'x' });
    expect(rootsOf(nine).roots).toEqual([
      { plain: '2.00000000', latex: '2.00000000', multiplicity: 1 },
    ]);
    const thirty = ROOTS_VIEW.run(eq('sin(x)', '1/2'), { ...CTX, angleUnit: 'deg' });
    expect(thirty?.verdict).toBe('checked');
    const ids = thirty?.receipt.assumptions.map((a) => a.id) ?? [];
    expect(ids).toContain('angle.radians');
    expect(ids).not.toContain('angle.degrees');
    expect(rootsOf(thirty).roots.some((root) => root.plain === '0.5235987755982989')).toBe(true);
  });

  it('lists non-real roots after the real ones, without a multiplicity', () => {
    const view = ROOTS_VIEW.run(eq('x^2', '-1'), CTX);
    expect(view?.verdict).toBe('checked');
    expect(rootsOf(view)).toEqual({
      id: 'roots',
      complete: true,
      roots: [
        { plain: '1i', latex: '1i' },
        { plain: '-1i', latex: '-1i' },
      ],
    });
  });

  it('returns null when solve claims every x or finds nothing (spec:1153)', () => {
    expect(ROOTS_VIEW.run(eq('x', 'x'), CTX)).toBeNull();
    expect(ROOTS_VIEW.run(fn('e^x'), CTX)).toBeNull();
    expect(ROOTS_VIEW.run({ kind: 'number', text: '2' }, CTX)).toBeNull();
  });

  it('past the soft deadline every check is skipped budget, so the view is unverified (spec:1174)', () => {
    const view = ROOTS_VIEW.run(fn('x^2 - 4'), {
      angleUnit: 'rad',
      softDeadlineAt: 0,
      now: () => 1,
    });
    expect(view?.verdict).toBe('unverified');
    expect(view?.receipt.checks.length).toBeGreaterThan(0);
    for (const check of view?.receipt.checks ?? []) {
      expect(check).toMatchObject({ status: 'skipped', reason: 'budget' });
    }
  });
});

describe('DERIVATIVE_VIEW (spec 3.9.3 derivative row, 1170 display rule)', () => {
  const CTX: ViewContext = {
    angleUnit: 'rad',
    softDeadlineAt: Number.POSITIVE_INFINITY,
    now: () => 0,
  };
  const fn = (text: string, variable = 'x', params: readonly string[] = []): Intent => ({
    kind: 'function',
    text,
    variable,
    params,
  });
  const derivativeOf = (view: ViewResult | null) => {
    if (view === null || view.display.id !== 'derivative')
      throw new Error('expected a derivative view');
    return view.display;
  };

  it('applies to every function intent, params allowed, and to nothing else', () => {
    expect(DERIVATIVE_VIEW.applies(fn('x^2'))).toBe(true);
    expect(DERIVATIVE_VIEW.applies(fn('a e^(-b t) cos(w t)', 't', ['a', 'b', 'w']))).toBe(true);
    expect(
      DERIVATIVE_VIEW.applies({
        kind: 'equation',
        text: '2x+3=7',
        lhs: '2x+3',
        rhs: '7',
        variable: 'x',
        params: [],
      }),
    ).toBe(false);
    expect(DERIVATIVE_VIEW.applies({ kind: 'number', text: '2+3*4' })).toBe(false);
    expect(
      DERIVATIVE_VIEW.applies({ kind: 'relation', text: 'y < 2x + 1', variables: ['x', 'y'] }),
    ).toBe(false);
  });

  it('is the last entry of VIEW_SPECS, at rank 40', () => {
    expect(DERIVATIVE_VIEW.id).toBe('derivative');
    expect(DERIVATIVE_VIEW.rank).toBe(40);
    expect(VIEW_SPECS.at(-1)).toBe(DERIVATIVE_VIEW);
    expect(viewsFor(fn('x^2')).map((spec) => spec.id)).toEqual(['graph', 'roots', 'derivative']);
  });

  it('displays exactly the claim string it verified (spec:1170)', () => {
    for (const text of ['x^3 - 3x^2 + 2x', 'x*(x-1)(x-2)', 'sin(x)/x', 'e^x']) {
      const view = DERIVATIVE_VIEW.run(fn(text), CTX);
      const display = derivativeOf(view);
      expect(view?.verdict).toBe(view?.receipt.verdict);
      expect(view?.receipt.operation).toBe('differentiate');
      expect(view?.receipt.input).toEqual({ f: text, variable: 'x' });
      // The receipt's claim is formatAst of the very string displayed; the LaTeX is printed from that
      // string with every constant in its own digits.
      expect(view?.receipt.claim).toBe(formatAst(parse(display.plain)));
      expect(display.latex).toBe(astToLatexExact(parse(display.plain)));
      expect(display.variable).toBe('x');
    }
    expect(derivativeOf(DERIVATIVE_VIEW.run(fn('x^3 - 3x^2 + 2x'), CTX))).toEqual({
      id: 'derivative',
      variable: 'x',
      plain: '(((3 * (x)^(2)) - (6 * x)) + 2)',
      latex: '3x^{2} - 6x + 2',
    });
  });

  // Final review A-1, G-1 (ruling 153): the LaTeX beside the seal carries each constant of the verified
  // claim as the shortest decimal of its float, never rounded, zeroed, folded to a fraction or e-notated.
  it.each([
    ['0.0000000001x', 'proved', '1e-10', '1\\times 10^{-10}'],
    ['0.0000000001*x^2', 'proved', '(2e-10 * x)', '2\\times 10^{-10}x'],
    ['2.5e-7*x^3', 'proved', '(7.5e-7 * (x)^(2))', '7.5\\times 10^{-7}x^{2}'],
    ['123456789.123*x^2', 'proved', '(246913578.246 * x)', '246913578.246x'],
    ['12345678901234*x', 'proved', '12345678901234', '12345678901234'],
    ['1.0000000001x', 'proved', '1.0000000001', '1.0000000001'],
    ['0.3333333333x', 'proved', '0.3333333333', '0.3333333333'],
    ['1.23456789x^2', 'proved', '(2.46913578 * x)', '2.46913578x'],
    ['-0.75*x^2', 'proved', '(-1.5 * x)', '-1.5 \\cdot x'],
    ['0.1*x^3 + 0.2*x^3', 'checked', '(0.9000000000000001 * (x)^(2))', '0.9000000000000001x^{2}'],
    ['x^2 + 0.0000000001x', 'proved', '((2 * x) + 1e-10)', '2x + 1\\times 10^{-10}'],
    ['x/0.0003', 'checked', '3333.3333333333335', '3333.3333333333335'],
    ['1e21*x^2', 'proved', '(2e+21 * x)', '2\\times 10^{21}x'],
  ] as const)('d/dx %s is %s, plain %s, latex %s (spec:1170)', (raw, verdict, plain, latex) => {
    const view = DERIVATIVE_VIEW.run(classifyInput(raw).intent, CTX);
    expect(view?.verdict).toBe(verdict);
    expect(derivativeOf(view).plain).toBe(plain);
    expect(derivativeOf(view).latex).toBe(latex);
  });

  it('shows the 1e-10 summand of d/dx x^2 + 0.0000000001x, never "+ 0"', () => {
    const { latex } = derivativeOf(
      DERIVATIVE_VIEW.run(classifyInput('x^2 + 0.0000000001x').intent, CTX),
    );
    expect(latex).toContain('10^{-10}');
    expect(latex.endsWith('+ 0')).toBe(false);
  });

  it('proves the example and checks d/dx sin(x)^2 = 2*sin(x)*cos(x) (U14, fixture row 18)', () => {
    expect(DERIVATIVE_VIEW.run(fn('x^3 - 3x^2 + 2x'), CTX)?.verdict).toBe('proved');
    const view = DERIVATIVE_VIEW.run(fn('sin(x)^2'), CTX);
    expect(view?.verdict).toBe('checked');
    expect(view?.receipt.claim).toBe('2*sin(x)*cos(x)');
  });

  it('checks d/dx 0.1*x^3 + 0.2*x^3 through differentiate then simplify (U17, fixture row 16)', () => {
    const view = DERIVATIVE_VIEW.run(fn('0.1*x^3 + 0.2*x^3'), CTX);
    // The claim is 0.9000000000000001*x^2: 16 significant digits that are its float's shortest decimal, so
    // the literal is exact (ruling 112), the float-literal rule makes the exact route inconclusive and the
    // dual check passes.
    expect(derivativeOf(view).plain).toBe('(0.9000000000000001 * (x)^(2))');
    expect(view?.verdict).toBe('checked');
    const exact = view?.receipt.checks.find((c) => c.checkId === 'derivative.polynomialIdentity');
    expect(exact).toMatchObject({ status: 'skipped', reason: 'inconclusive' });
    const dual = view?.receipt.checks.find((c) => c.checkId === 'derivative.dualNumber');
    expect(dual).toMatchObject({ status: 'pass' });
  });

  it('refutes d/dx 10^-10*x^2 claimed 0 exactly (U18, fixture row 17)', () => {
    const receipt = verifyDerivative('10^-10*x^2', '0', 'x', { now: () => 0 });
    expect(receipt.verdict).toBe('refuted');
    expect(receipt.checks.find((c) => c.status === 'fail')).toMatchObject({
      checkId: 'derivative.polynomialIdentity',
      witness: { kind: 'point', at: { x: 5001 } },
    });
  });

  it('checks d/dx ln(x) = 1/x (U19)', () => {
    const view = DERIVATIVE_VIEW.run(fn('ln(x)'), CTX);
    expect(derivativeOf(view).plain).toBe('(1 / x)');
    expect(view?.verdict).toBe('checked');
  });

  it('leaves d/dx sin(x) claimed -cos(x) unverified, never refuted (U20, 3.7)', () => {
    const receipt = verifyDerivative('sin(x)', '-cos(x)', 'x', { now: () => 0 });
    expect(receipt.verdict).toBe('unverified');
    expect(receipt.checks.some((c) => c.status === 'fail')).toBe(false);
  });

  it('never refutes the derivative of a random polynomial with coefficients k/10 (U16)', async () => {
    const coefficient = fc.integer({ min: -20, max: 20 }).map((k) => k / 10);
    await fc.assert(
      fc.property(fc.array(coefficient, { minLength: 1, maxLength: 6 }), (cs) => {
        const text = cs.map((c, i) => (i === 0 ? `(${c})` : `(${c})*x^${i}`)).join(' + ');
        const view = DERIVATIVE_VIEW.run(fn(text), CTX);
        return view !== null && view.verdict !== 'refuted';
      }),
      { seed: 20261118, numRuns: 200 },
    );
  });

  it('returns null when the producer throws (floor, %, factorial: engine-api hazards)', () => {
    for (const text of ['floor(x)', 'x % 2', 'factorial(x)']) {
      expect(DERIVATIVE_VIEW.run(fn(text), CTX)).toBeNull();
    }
    expect(DERIVATIVE_VIEW.run({ kind: 'number', text: '2' }, CTX)).toBeNull();
  });

  it('runs in radians whatever ctx.angleUnit, and skips every check past the soft deadline', () => {
    const deg = DERIVATIVE_VIEW.run(fn('sin(x)'), { ...CTX, angleUnit: 'deg' });
    expect(deg?.verdict).toBe('checked');
    expect(deg?.receipt.assumptions.map((a) => a.id)).toContain('angle.radians');
    const late = DERIVATIVE_VIEW.run(fn('x^2'), {
      angleUnit: 'rad',
      softDeadlineAt: 0,
      now: () => 1,
    });
    expect(late?.verdict).toBe('unverified');
    for (const check of late?.receipt.checks ?? []) {
      expect(check).toMatchObject({ status: 'skipped', reason: 'budget' });
    }
  });
});

describe('fixture rows 11-19 of spec 2.1 (U15, C4; rows 11-15 also pinned by Task 14 as U6-U10)', () => {
  const at = (angleUnit: 'rad' | 'deg'): ViewContext => ({
    angleUnit,
    softDeadlineAt: Number.POSITIVE_INFINITY,
    now: () => 0,
  });
  const NEVER_CHECKED = ['unverified', 'refuted'];
  const value = (text: string, angleUnit: 'rad' | 'deg') =>
    VALUE_VIEW.run({ kind: 'number', text }, at(angleUnit));

  it('row 11: sqrt(10^16+1) - 10^8 claimed the engine value 0 is never checked', () => {
    expect(NEVER_CHECKED).toContain(value('sqrt(10^16+1) - 10^8', 'rad')?.verdict ?? 'unverified');
  });

  it('row 12: sin(10^-10) claimed 0 is refuted by value.dualEvaluation (interval)', () => {
    const receipt = verifyEvaluation('sin(10^-10)', 0, { now: () => 0 });
    expect(receipt.verdict).toBe('refuted');
    expect(receipt.checks.find((c) => c.status === 'fail')?.checkId).toBe('value.dualEvaluation');
  });

  it('row 13: tan(90) in DEG claimed 16331239353195370 and Infinity is refuted by value.specialAngle', () => {
    for (const claimed of [16331239353195370, Number.POSITIVE_INFINITY]) {
      const receipt = verifyEvaluation('tan(90)', claimed, { angleUnit: 'deg', now: () => 0 });
      expect(receipt.verdict).toBe('refuted');
      expect(receipt.checks.find((c) => c.status === 'fail')?.checkId).toBe('value.specialAngle');
    }
  });

  it('row 14: csc(pi), cot(pi), 1/sin(pi) in RAD claimed the engine value are never checked', () => {
    for (const text of ['csc(pi)', 'cot(pi)', '1/sin(pi)']) {
      expect(NEVER_CHECKED).toContain(value(text, 'rad')?.verdict ?? 'unverified');
    }
  });

  it('row 15: sin(180) and cos(90) in DEG and sin(pi) in RAD are proved and display 0', () => {
    for (const [text, unit] of [
      ['sin(180)', 'deg'],
      ['cos(90)', 'deg'],
      ['sin(pi)', 'rad'],
    ] as const) {
      const view = value(text, unit);
      expect(view?.verdict).toBe('proved');
      expect(view?.display).toMatchObject({ id: 'value', plain: '0' });
    }
  });

  it('row 16: d/dx 0.1*x^3 + 0.2*x^3 through differentiate then simplify is checked', () => {
    expect(
      DERIVATIVE_VIEW.run(
        { kind: 'function', text: '0.1*x^3 + 0.2*x^3', variable: 'x', params: [] },
        at('rad'),
      )?.verdict,
    ).toBe('checked');
  });

  it('row 17: d/dx 10^-10*x^2 claimed 0 is refuted by derivative.polynomialIdentity at x = 5001', () => {
    const receipt = verifyDerivative('10^-10*x^2', '0', 'x', { now: () => 0 });
    expect(receipt.checks.find((c) => c.status === 'fail')).toMatchObject({
      checkId: 'derivative.polynomialIdentity',
      witness: { at: { x: 5001 } },
    });
  });

  it('row 18: d/dx sin(x)^2 claimed 2*sin(x)*cos(x) is checked', () => {
    expect(verifyDerivative('sin(x)^2', '2*sin(x)*cos(x)', 'x', { now: () => 0 }).verdict).toBe(
      'checked',
    );
  });

  describe('row 19: printer precedence (U11)', () => {
    const FUNCTIONS = ['sin', 'cos', 'tan', 'exp', 'sqrt', 'abs', 'log', 'atan'] as const;
    const OPS = ['+', '-', '*', '/', '^'] as const;
    const randomAst = fc.letrec<{ node: ExpressionNode }>((tie) => ({
      node: fc.oneof(
        { depthSize: 'small', maxDepth: 4 },
        fc.oneof(
          fc.constant(createSymbolNode('x')),
          fc.integer({ min: 1, max: 5 }).map((n) => createConstantNode(n)),
          fc.integer({ min: 1, max: 49 }).map((n) => createConstantNode(n / 10)),
        ),
        fc
          .tuple(fc.constantFrom(...OPS), tie('node'), tie('node'), fc.integer({ min: 1, max: 3 }))
          .map(([op, l, r, e]) =>
            createOperatorNode(op, op, [l, op === '^' ? createConstantNode(e) : r]),
          ),
        tie('node').map((a) => createUnaryOperatorNode('-', 'unaryMinus', [a])),
        fc
          .tuple(fc.constantFrom(...FUNCTIONS), tie('node'))
          .map(([name, a]) => createFunctionNode(name, [a])),
      ),
    })).node;

    // Judgment call I1 (ruling 107): S3 has no verifyIdentity, so the two printers are compared through the
    // graph check, which can refute only by a disjoint evalInterval enclosure; S4 adds the literal
    // verifyIdentity(formatAst(a), astToString(a), { equal: true }) form of spec:1170.
    it('200 random ASTs: formatAst against the engine reading of astToString is never refuted', async () => {
      await fc.assert(
        fc.property(randomAst, (a) => {
          const claimed = compileFunction1D(astToString(a), 'x', { angleMode: 'rad' });
          const receipt = verifyGraphSamples(formatAst(a), 'x', LINE_WINDOW, claimed, {
            now: () => 0,
          });
          return receipt.verdict !== 'refuted';
        }),
        { seed: 20261118, numRuns: 200 },
      );
    });

    it.each([
      ['-x^2', '-x^{2}'],
      ['(-x)^2', '\\left(-x\\right)^{2}'],
      ['a/(b*c)', '\\frac{a}{b \\cdot c}'],
      ['2^(3^x)', '2^{3^{x}}'],
      ['sin(x)^2', '\\sin\\left(x\\right)^{2}'],
    ])('astToLatex(parse(%s)) is %s', (input, latex) => {
      expect(astToLatex(parse(input))).toBe(latex);
    });
  });
});

describe('U12: the Views column of spec 3.9.2, S3 views only (acceptance 5)', () => {
  // Rows 11, 23 and 24 drop their S4 views (exact, check); rows 1, 16, 17 and 25-29 render none.
  const ROWS: ReadonlyArray<readonly [number, string, 'rad' | 'deg', readonly string[]]> = [
    [1, '', 'rad', []],
    [2, '2+3*4', 'rad', ['value']],
    [3, '1/3 + 1/6', 'rad', ['value']],
    [4, 'sin(30)', 'deg', ['value']],
    [5, 'sin 30', 'rad', ['value']],
    [6, 'log(100)', 'rad', ['value']],
    [7, '0.1 + 0.2', 'rad', ['value']],
    [8, '5!', 'rad', ['value']],
    [9, '2x+3=7', 'rad', ['graph', 'roots']],
    [10, 'x^3 - 3x^2 + 2x', 'rad', ['graph', 'roots', 'derivative']],
    [11, 'x(x-1)(x-2)', 'rad', ['graph', 'roots', 'derivative']],
    [12, 'y = x^2', 'rad', ['graph', 'roots', 'derivative']],
    [13, 'f(x) = x^2 - 4', 'rad', ['graph', 'roots', 'derivative']],
    [14, 'x^2 + y^2 = 25', 'rad', ['graph']],
    [15, 'y < 2x + 1', 'rad', ['graph']],
    [16, '2+', 'rad', []],
    [17, '1,5', 'rad', []],
    [18, 'sin(x)/x', 'rad', ['graph', 'roots', 'derivative']],
    [19, 'e^x', 'rad', ['graph', 'derivative']],
    [20, 'x²−1', 'rad', ['graph', 'roots', 'derivative']],
    [21, '2π r', 'rad', ['graph', 'roots', 'derivative']],
    [22, 'a e^(-b t) cos(w t)', 'rad', ['derivative']],
    [23, 'x(x-1) ?= x^2 - x', 'rad', []],
    [24, 'x(x-1) ?= x^2 + x', 'rad', []],
    [25, '3 km to m', 'rad', []],
    [26, '[[1,2],[3,4]]', 'rad', []],
    [27, 'i^2', 'rad', []],
    [28, 'x + 1\ny + 2', 'rad', []],
    [29, 'x + y + z = 1', 'rad', []],
    [30, 'sin(x) = 1/2', 'deg', ['graph', 'roots']],
  ];

  it.each(ROWS)('row %i (%j, %s) renders %j', (_row, raw, angleUnit, expected) => {
    const ctx: ViewContext = { angleUnit, softDeadlineAt: Number.POSITIVE_INFINITY, now: () => 0 };
    const { intent } = classifyInput(raw);
    const rendered = viewsFor(intent)
      .map((spec) => spec.run(intent, ctx))
      .filter((view) => view !== null && (view.verdict === 'proved' || view.verdict === 'checked'))
      .map((view) => view?.id);
    expect(rendered).toEqual(expected);
  });

  it('labels the claims the column names: row 18 and row 30 are `some`, row 10 complete', () => {
    const ctx: ViewContext = {
      angleUnit: 'rad',
      softDeadlineAt: Number.POSITIVE_INFINITY,
      now: () => 0,
    };
    for (const [raw, complete] of [
      ['sin(x)/x', false],
      ['sin(x) = 1/2', false],
      ['x^3 - 3x^2 + 2x', true],
    ] as const) {
      const view = ROOTS_VIEW.run(classifyInput(raw).intent, ctx);
      expect(view?.display).toMatchObject({ id: 'roots', complete });
    }
  });
});

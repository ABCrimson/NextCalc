import { describe, expect, it } from 'vitest';
import { parse } from '../parser/parser';
import { verifyEvaluation } from '../verify/evaluation';
import { MUST_REFUTE } from '../verify/fixtures/audit-2026-11-16';
import { evalInterval } from '../verify/interp';
import type { AngleUnit, CheckOutcome } from '../verify/types';
import type { Intent } from './classify';
import * as barrel from './index';
import {
  LINE_WINDOW,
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

// Task 14: the value view (spec 3.9.3 value row, spec:1162, spec:1164, spec:1166; 6.3 rows U4-U10).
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

  it('display: an exact integer past 2^53 shows q, never its float (spec:643)', () => {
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

  it('spec:1166: past the soft deadline every check is skipped budget and the result is unverified', () => {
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

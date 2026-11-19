import { describe, expect, it } from 'vitest';
import { parse } from '../parser/parser';
import { formatAst } from './format';
import { type CheckSpec, passed, skipped } from './outcome';
import {
  baseAssumptions,
  chainTerms,
  LOG_FUNCTIONS,
  NON_ANALYTIC_FUNCTIONS,
  TRIG_FUNCTIONS,
  toAssumptions,
} from './scope';
import { ASSUMPTION_IDS, type AssumptionId, type CheckOutcome } from './types';

const NUMERIC: CheckSpec = {
  id: 'roots.signScan',
  obligations: ['roots.complete'],
  strength: 'numeric',
};
const EXACT: CheckSpec = {
  id: 'roots.sturmCount',
  obligations: ['roots.complete'],
  strength: 'exact',
};

const ids = (ast: string, unit: 'rad' | 'deg', checks: readonly CheckOutcome[] = []) => [
  ...baseAssumptions(parse(ast), unit, checks).keys(),
];

/** The terms of `text`, printed; `printed` prints each expected term the same way. */
const terms = (text: string) => chainTerms(parse(text)).map(formatAst);
const printed = (...texts: string[]) => texts.map((t) => formatAst(parse(t)));

describe('chainTerms', () => {
  it('splits the top-level + and binary - chain without expanding', () => {
    expect(terms('x^2 + 3x - 5')).toEqual(printed('5', '3x', 'x^2'));
    expect(terms('(x + 1) * (x - 1)')).toEqual(printed('(x + 1) * (x - 1)'));
  });

  it('keeps a unary minus as one term', () => {
    expect(terms('-x + 2')).toEqual(printed('2', '-x'));
  });

  it('a lone node is one term', () => {
    expect(terms('sin(x)')).toEqual(printed('sin(x)'));
  });
});

describe('function classes', () => {
  it('TRIG_FUNCTIONS holds the twelve trig names', () => {
    expect([...TRIG_FUNCTIONS].sort()).toEqual([
      'acos',
      'acot',
      'acsc',
      'asec',
      'asin',
      'atan',
      'cos',
      'cot',
      'csc',
      'sec',
      'sin',
      'tan',
    ]);
  });

  it('LOG_FUNCTIONS is log, NON_ANALYTIC_FUNCTIONS is floor, ceil, round', () => {
    expect([...LOG_FUNCTIONS]).toEqual(['log']);
    expect([...NON_ANALYTIC_FUNCTIONS].sort()).toEqual(['ceil', 'floor', 'round']);
  });
});

describe('baseAssumptions (contract 7)', () => {
  it('records domain.real always, and nothing else for a plain polynomial with no checks', () => {
    expect(ids('x^2 - 2', 'rad')).toEqual(['domain.real']);
  });

  it('records the angle unit of a trig function, nested or not', () => {
    expect(ids('sin(x)', 'deg')).toContain('angle.degrees');
    expect(ids('sin(x)', 'deg')).not.toContain('angle.radians');
    expect(ids('2 * atan(x^2) + 1', 'rad')).toContain('angle.radians');
    expect(ids('x + 1', 'deg')).not.toContain('angle.degrees');
  });

  it('records log.natural for log', () => {
    expect(ids('log(x) + 1', 'rad')).toContain('log.natural');
    expect(ids('exp(x)', 'rad')).not.toContain('log.natural');
  });

  it('records precision.float64 only when a numeric check computed', () => {
    expect(ids('x', 'rad', [passed(NUMERIC, {})])).toContain('precision.float64');
    expect(ids('x', 'rad', [skipped(NUMERIC, {}, 'inconclusive')])).toContain('precision.float64');
    expect(ids('x', 'rad', [skipped(NUMERIC, {}, 'budget')])).not.toContain('precision.float64');
    expect(ids('x', 'rad', [passed(EXACT, {})])).not.toContain('precision.float64');
  });

  it('returns a map the caller extends', () => {
    const present = baseAssumptions(parse('x'), 'rad', []);
    present.set('domain.window', { lo: '-10', hi: '10' });
    expect(present.get('domain.window')).toEqual({ lo: '-10', hi: '10' });
  });
});

describe('toAssumptions', () => {
  it('lists the present assumptions in ASSUMPTION_IDS order with their params', () => {
    const present = new Map<AssumptionId, Readonly<Record<string, string>>>([
      ['claim.some', {}],
      ['precision.float64', {}],
      ['domain.window', { lo: '-5', hi: '5' }],
      ['domain.real', {}],
      ['angle.degrees', {}],
    ]);
    const listed = toAssumptions(present);
    expect(listed.map((a) => a.id)).toEqual([
      'angle.degrees',
      'domain.real',
      'domain.window',
      'precision.float64',
      'claim.some',
    ]);
    expect(listed.find((a) => a.id === 'domain.window')?.params).toEqual({ lo: '-5', hi: '5' });
    const order = listed.map((a) => ASSUMPTION_IDS.indexOf(a.id));
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it('lists nothing for an empty map', () => {
    expect(toAssumptions(new Map())).toEqual([]);
  });
});

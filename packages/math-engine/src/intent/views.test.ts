import { describe, expect, it } from 'vitest';
import type { Intent } from './classify';
import * as barrel from './index';
import {
  LINE_WINDOW,
  VIEW_IDS,
  VIEW_RANKS,
  VIEW_SPECS,
  type ViewId,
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

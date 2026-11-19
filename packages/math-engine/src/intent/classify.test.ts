import { describe, expect, it } from 'vitest';
import {
  classifyInput,
  type Intent,
  LINE_ERROR_CODES,
  MAX_LINE_LENGTH,
  UNSUPPORTED_REASONS,
} from './classify';
import type { RewriteReason } from './normalize';

/** The table's rule names to the Rewrite reasons (spec 3.9.1). */
const RULE: Readonly<Record<'N2' | 'N3' | 'N4' | 'N5', RewriteReason>> = {
  N2: 'glyph',
  N3: 'definition',
  N4: 'function-space',
  N5: 'implicit-multiply',
};

interface Row {
  readonly n: number;
  readonly raw: string;
  /** The Rewrites column, as `[rule, at]` pairs. */
  readonly rewrites: readonly (readonly ['N2' | 'N3' | 'N4' | 'N5', number])[];
  /** The Intent column, in full. */
  readonly intent: Intent;
}

/**
 * Spec 3.9.2, the classification table, rows 1-30: Raw input, Rewrites and Intent columns verbatim (C4); the
 * Views column is views.test.ts's (Task 23). The comment on each row is the spec's Intent cell.
 */
const TABLE: readonly Row[] = [
  // empty
  { n: 1, raw: '', rewrites: [], intent: { kind: 'empty' } },
  // number
  { n: 2, raw: '2+3*4', rewrites: [], intent: { kind: 'number', text: '2+3*4' } },
  // number
  { n: 3, raw: '1/3 + 1/6', rewrites: [], intent: { kind: 'number', text: '1/3 + 1/6' } },
  // number (row 4 is `sin(30)` with DEG: the angle unit is not an input of classifyInput)
  { n: 4, raw: 'sin(30)', rewrites: [], intent: { kind: 'number', text: 'sin(30)' } },
  // number; Rewrites: N4 at 3
  { n: 5, raw: 'sin 30', rewrites: [['N4', 3]], intent: { kind: 'number', text: 'sin(30)' } },
  // number
  { n: 6, raw: 'log(100)', rewrites: [], intent: { kind: 'number', text: 'log(100)' } },
  // number
  { n: 7, raw: '0.1 + 0.2', rewrites: [], intent: { kind: 'number', text: '0.1 + 0.2' } },
  // number
  { n: 8, raw: '5!', rewrites: [], intent: { kind: 'number', text: '5!' } },
  // equation, x
  {
    n: 9,
    raw: '2x+3=7',
    rewrites: [],
    intent: { kind: 'equation', text: '2x+3=7', lhs: '2x+3', rhs: '7', variable: 'x', params: [] },
  },
  // function, x
  {
    n: 10,
    raw: 'x^3 - 3x^2 + 2x',
    rewrites: [],
    intent: { kind: 'function', text: 'x^3 - 3x^2 + 2x', variable: 'x', params: [] },
  },
  // function, x; Rewrites: N5 at 1 (the `)(` join is already implicit multiplication)
  {
    n: 11,
    raw: 'x(x-1)(x-2)',
    rewrites: [['N5', 1]],
    intent: { kind: 'function', text: 'x*(x-1)(x-2)', variable: 'x', params: [] },
  },
  // function, x
  {
    n: 12,
    raw: 'y = x^2',
    rewrites: [],
    intent: { kind: 'function', text: 'x^2', variable: 'x', params: [] },
  },
  // function, x; Rewrites: N3 at 0
  {
    n: 13,
    raw: 'f(x) = x^2 - 4',
    rewrites: [['N3', 0]],
    intent: { kind: 'function', text: 'x^2 - 4', variable: 'x', params: [] },
  },
  // relation, [x, y]
  {
    n: 14,
    raw: 'x^2 + y^2 = 25',
    rewrites: [],
    intent: { kind: 'relation', text: 'x^2 + y^2 = 25', variables: ['x', 'y'] },
  },
  // relation, [x, y]
  {
    n: 15,
    raw: 'y < 2x + 1',
    rewrites: [],
    intent: { kind: 'relation', text: 'y < 2x + 1', variables: ['x', 'y'] },
  },
  // error `unexpected-end` at 2
  { n: 16, raw: '2+', rewrites: [], intent: { kind: 'error', code: 'unexpected-end', at: 2 } },
  // error `decimal-comma` at 1, hint `1.5`
  {
    n: 17,
    raw: '1,5',
    rewrites: [],
    intent: { kind: 'error', code: 'decimal-comma', at: 1, hint: '1.5' },
  },
  // function, x
  {
    n: 18,
    raw: 'sin(x)/x',
    rewrites: [],
    intent: { kind: 'function', text: 'sin(x)/x', variable: 'x', params: [] },
  },
  // function, x
  {
    n: 19,
    raw: 'e^x',
    rewrites: [],
    intent: { kind: 'function', text: 'e^x', variable: 'x', params: [] },
  },
  // function, x; Rewrites: N2 at 1, N2 at 2
  {
    n: 20,
    raw: 'x²−1',
    rewrites: [
      ['N2', 1],
      ['N2', 2],
    ],
    intent: { kind: 'function', text: 'x^2-1', variable: 'x', params: [] },
  },
  // function, r; Rewrites: N2 at 1
  {
    n: 21,
    raw: '2π r',
    rewrites: [['N2', 1]],
    intent: { kind: 'function', text: '2pi r', variable: 'r', params: [] },
  },
  // function, t, params [a, b, w]
  {
    n: 22,
    raw: 'a e^(-b t) cos(w t)',
    rewrites: [],
    intent: {
      kind: 'function',
      text: 'a e^(-b t) cos(w t)',
      variable: 't',
      params: ['a', 'b', 'w'],
    },
  },
  // check, [x]; Rewrites: N5 at 1
  {
    n: 23,
    raw: 'x(x-1) ?= x^2 - x',
    rewrites: [['N5', 1]],
    intent: { kind: 'check', left: 'x*(x-1)', right: 'x^2 - x', variables: ['x'] },
  },
  // check, [x]; Rewrites: N5 at 1
  {
    n: 24,
    raw: 'x(x-1) ?= x^2 + x',
    rewrites: [['N5', 1]],
    intent: { kind: 'check', left: 'x*(x-1)', right: 'x^2 + x', variables: ['x'] },
  },
  // unsupported `units`
  { n: 25, raw: '3 km to m', rewrites: [], intent: { kind: 'unsupported', reason: 'units' } },
  // unsupported `matrix`
  { n: 26, raw: '[[1,2],[3,4]]', rewrites: [], intent: { kind: 'unsupported', reason: 'matrix' } },
  // unsupported `complex`
  { n: 27, raw: 'i^2', rewrites: [], intent: { kind: 'unsupported', reason: 'complex' } },
  // unsupported `multiline` (the table's "two lines")
  { n: 28, raw: '2+3\n4+5', rewrites: [], intent: { kind: 'unsupported', reason: 'multiline' } },
  // equation, x, params [y, z]
  {
    n: 29,
    raw: 'x + y + z = 1',
    rewrites: [],
    intent: {
      kind: 'equation',
      text: 'x + y + z = 1',
      lhs: 'x + y + z',
      rhs: '1',
      variable: 'x',
      params: ['y', 'z'],
    },
  },
  // equation, x
  {
    n: 30,
    raw: 'sin(x) = 1/2',
    rewrites: [],
    intent: {
      kind: 'equation',
      text: 'sin(x) = 1/2',
      lhs: 'sin(x)',
      rhs: '1/2',
      variable: 'x',
      params: [],
    },
  },
];

describe('classifyInput: the classification table (3.9.2, acceptance 5)', () => {
  it('holds all 30 rows, numbered in order', () => {
    expect(TABLE.map((row) => row.n)).toEqual(Array.from({ length: 30 }, (_, i) => i + 1));
  });

  for (const row of TABLE) {
    it(`row ${row.n}: ${JSON.stringify(row.raw)}`, () => {
      const result = classifyInput(row.raw);
      expect(result.intent).toEqual(row.intent);
      expect(result.rewrites.map((r) => [r.reason, r.at])).toEqual(
        row.rewrites.map(([rule, at]) => [RULE[rule], at]),
      );
    });
  }
});

describe('classifyInput: procedure details (3.9.2)', () => {
  it('maps the mathjs messages to codes in the spec order (step 8)', () => {
    expect(classifyInput('2+3)').intent).toEqual({
      kind: 'error',
      code: 'unexpected-token',
      at: 3,
    });
    expect(classifyInput('(2+3').intent).toEqual({
      kind: 'error',
      code: 'unbalanced-parens',
      at: 4,
    });
    expect(classifyInput('2+*3').intent).toEqual({ kind: 'error', code: 'generic', at: 2 });
    expect(classifyInput('sin(').intent).toEqual({ kind: 'error', code: 'unexpected-end', at: 4 });
    expect(classifyInput('sin(1, 2)').intent).toEqual({ kind: 'error', code: 'generic', at: null });
  });

  it('locates an unknown function by its name in the raw input, else reads generic at null (ruling 108 f)', () => {
    expect(classifyInput('foo(2)').intent).toEqual({
      kind: 'error',
      code: 'unknown-function',
      at: 0,
    });
    expect(classifyInput('foo(x) = 1').intent).toEqual({
      kind: 'error',
      code: 'unknown-function',
      at: 0,
    });
    expect(classifyInput('  2 + foo(2)').intent).toEqual({
      kind: 'error',
      code: 'unknown-function',
      at: 6,
    });
    expect(classifyInput('sin 30 + foo(2)').intent).toEqual({
      kind: 'error',
      code: 'unknown-function',
      at: 9,
    });
    expect(classifyInput('x(foo(2))').intent).toEqual({
      kind: 'error',
      code: 'unknown-function',
      at: 2,
    });
    expect(classifyInput('x ?= foo(x)').intent).toEqual({
      kind: 'error',
      code: 'unknown-function',
      at: 5,
    });
    expect(classifyInput('f(x) = foo(x)').intent).toEqual({
      kind: 'error',
      code: 'unknown-function',
      at: 7,
    });
    expect(classifyInput('2foo(2)').intent).toEqual({
      kind: 'error',
      code: 'unknown-function',
      at: 1,
    });
    expect(classifyInput('cos(1) + os(2)').intent).toEqual({
      kind: 'error',
      code: 'unknown-function',
      at: 9,
    });
    expect(classifyInput('foo (2)').intent).toEqual({ kind: 'error', code: 'generic', at: null });
  });

  it('maps an error position back through whitespace, rewrites and relation syntax', () => {
    expect(classifyInput('  2 +').intent).toEqual({ kind: 'error', code: 'unexpected-end', at: 5 });
    expect(classifyInput('sin 30 +').intent).toEqual({
      kind: 'error',
      code: 'unexpected-end',
      at: 8,
    });
    expect(classifyInput('x = 2 +').intent).toEqual({
      kind: 'error',
      code: 'unexpected-end',
      at: 7,
    });
    expect(classifyInput('x ?= 2 +').intent).toEqual({
      kind: 'error',
      code: 'unexpected-end',
      at: 8,
    });
    expect(classifyInput('x = 2)').intent).toEqual({
      kind: 'error',
      code: 'unexpected-token',
      at: 5,
    });
    expect(classifyInput('x ≤ 2)').intent).toEqual({
      kind: 'error',
      code: 'unexpected-token',
      at: 5,
    });
    expect(classifyInput('x ≥ 2)').intent).toEqual({
      kind: 'error',
      code: 'unexpected-token',
      at: 5,
    });
  });

  it('reports a decimal comma first, at the top level only', () => {
    expect(classifyInput('x + 1,5').intent).toEqual({
      kind: 'error',
      code: 'decimal-comma',
      at: 5,
      hint: 'x + 1.5',
    });
    expect(classifyInput('nCr(5,2)').intent).toEqual({ kind: 'number', text: 'nCr(5,2)' });
  });

  it('runs the step 1 checks in order before any parse', () => {
    expect(classifyInput('1'.repeat(MAX_LINE_LENGTH)).intent.kind).toBe('number');
    expect(classifyInput('1'.repeat(MAX_LINE_LENGTH + 1)).intent).toEqual({
      kind: 'unsupported',
      reason: 'too-long',
    });
    expect(classifyInput('[1\n2]').intent).toEqual({ kind: 'unsupported', reason: 'multiline' });
    expect(classifyInput('20 min').intent).toEqual({ kind: 'unsupported', reason: 'units' });
    expect(classifyInput('5 ft in m').intent).toEqual({ kind: 'unsupported', reason: 'units' });
    expect(classifyInput('2e3 km').intent).toEqual({ kind: 'unsupported', reason: 'units' });
    expect(classifyInput('2 m').intent).toEqual({
      kind: 'function',
      text: '2 m',
      variable: 'm',
      params: [],
    });
    expect(classifyInput('log10 min').intent.kind).not.toBe('unsupported');
  });

  it('reads i as complex, and a function name used as a symbol as an unexpected token', () => {
    expect(classifyInput('2 + 3i').intent).toEqual({ kind: 'unsupported', reason: 'complex' });
    expect(classifyInput('x^2 = i').intent).toEqual({ kind: 'unsupported', reason: 'complex' });
    expect(classifyInput('2 + sin').intent).toEqual({
      kind: 'error',
      code: 'unexpected-token',
      at: 4,
    });
    expect(classifyInput('sin(x) + sin').intent).toEqual({
      kind: 'error',
      code: 'unexpected-token',
      at: 9,
    });
    expect(classifyInput('sin (x) + sin').intent).toEqual({
      kind: 'error',
      code: 'unexpected-token',
      at: 10,
    });
    expect(classifyInput('2 + 2sin').intent).toEqual({
      kind: 'error',
      code: 'unexpected-token',
      at: 5,
    });
    expect(classifyInput('xsin + sin').intent).toEqual({
      kind: 'error',
      code: 'unexpected-token',
      at: 7,
    });
    expect(classifyInput('"a"').intent).toEqual({ kind: 'error', code: 'generic', at: null });
  });

  it('chooses the variable x, then t, theta, n, then the alphabetically first (step 7)', () => {
    expect(classifyInput('a t + b').intent).toEqual({
      kind: 'function',
      text: 'a t + b',
      variable: 't',
      params: ['a', 'b'],
    });
    expect(classifyInput('theta^2 + n').intent).toMatchObject({ variable: 'theta', params: ['n'] });
    expect(classifyInput('n^2 + k').intent).toMatchObject({ variable: 'n', params: ['k'] });
    expect(classifyInput('q + p').intent).toMatchObject({ variable: 'p', params: ['q'] });
  });

  it('applies the equation rules to one `=` and relations to the rest', () => {
    expect(classifyInput('x^2 = y').intent).toEqual({
      kind: 'function',
      text: 'x^2',
      variable: 'x',
      params: [],
    });
    expect(classifyInput('y = t^2').intent).toEqual({
      kind: 'function',
      text: 't^2',
      variable: 't',
      params: [],
    });
    expect(classifyInput('x y = 1').intent).toEqual({
      kind: 'relation',
      text: 'x y = 1',
      variables: ['x', 'y'],
    });
    expect(classifyInput('1 < x < 2').intent).toEqual({
      kind: 'relation',
      text: '1 < x < 2',
      variables: ['x'],
    });
    expect(classifyInput('x ≤ 3').intent).toEqual({
      kind: 'relation',
      text: 'x ≤ 3',
      variables: ['x'],
    });
    expect(classifyInput('1 + 1 = 2').intent).toEqual({
      kind: 'check',
      left: '1 + 1',
      right: '2',
      variables: [],
    });
    // Three or more variables: an equation with params (spec:1062), never unsupported 'parameters' (ruling 108 d).
    expect(classifyInput('a+b+c+d = 0').intent).toEqual({
      kind: 'equation',
      text: 'a+b+c+d = 0',
      lhs: 'a+b+c+d',
      rhs: '0',
      variable: 'a',
      params: ['b', 'c', 'd'],
    });
  });

  it('reads as astToLatexExact of the parsed input, and as nothing for empty, error and unsupported', () => {
    expect(classifyInput('x(x-1)(x-2)').readAs).toBe(
      'x \\cdot \\left(x - 1\\right) \\cdot \\left(x - 2\\right)',
    );
    expect(classifyInput('y = x^2').readAs).toBe('y = x^{2}');
    expect(classifyInput('1 < x < 2').readAs).toBe('1 < x < 2');
    expect(classifyInput('x(x-1) ?= x^2 - x').readAs).toBe(
      'x \\cdot \\left(x - 1\\right) \\overset{?}{=} x^{2} - x',
    );
    for (const raw of ['', '2+', '1,5', 'i^2', '3 km to m'])
      expect(classifyInput(raw).readAs).toBe('');
  });

  // Final review A-2, G-2 (ruling 153; spec:290): the Read-as line states what the parser read.
  it('reads each numeric literal as the decimal the parser read, never rounded or folded', () => {
    expect(classifyInput('0.0000000001*x^2').readAs).toBe('1\\times 10^{-10}x^{2}');
    expect(classifyInput('2.5e-7*x^3').readAs).toBe('2.5\\times 10^{-7}x^{3}');
    expect(classifyInput('1.0000000001^2').readAs).toBe('1.0000000001^{2}');
    expect(classifyInput('12345678901234 + 1').readAs).toBe('12345678901234 + 1');
    expect(classifyInput('y > 0.1234567*x').readAs).toBe('y > 0.1234567x');
    expect(classifyInput('0.3333333333x').readAs).toBe('0.3333333333x');
    expect(classifyInput('0.1 + 0.2').readAs).toBe('0.1 + 0.2');
    expect(classifyInput('x^2 + y^2 = 0.0000000001').readAs).toBe(
      'x^{2} + y^{2} = 1\\times 10^{-10}',
    );
    expect(classifyInput('x^2 - 0.000000000123').readAs).toBe('x^{2} - 1.23\\times 10^{-10}');
  });

  it('keeps its code and reason lists in the spec order', () => {
    expect(LINE_ERROR_CODES).toEqual([
      'unexpected-end',
      'unexpected-token',
      'unbalanced-parens',
      'unknown-function',
      'decimal-comma',
      'generic',
    ]);
    expect(UNSUPPORTED_REASONS).toEqual([
      'multiline',
      'too-long',
      'units',
      'matrix',
      'complex',
      'parameters',
    ]);
  });
});

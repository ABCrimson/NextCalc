import { describe, expect, it } from 'vitest';
import type { ExpressionNode } from '../parser/ast';
import { parse, parseRelationSystem } from '../parser/parser';
import { formatAst, formatNumber, formatRational } from './format';
import { rat } from './rational';

const read = (s: string): ExpressionNode => {
  if (s.includes('=')) {
    const [relation] = parseRelationSystem(s);
    if (relation === undefined) throw new Error(`no relation in ${s}`);
    return relation;
  }
  return parse(s);
};

/** Input, then the pinned formatAst output. Seeds depend on these strings (spec 3.7). */
const PINNED: ReadonlyArray<readonly [string, string]> = [
  ['x^3 - 3x^2 + 2x', 'x^3 - 3*x^2 + 2*x'],
  ['x^3 - 3x^2 + 2x = 0', 'x^3 - 3*x^2 + 2*x = 0'],
  ['x^3 - 4x^2 + 5x - 2 = 0', 'x^3 - 4*x^2 + 5*x - 2 = 0'],
  ['x^4 + 21x^3 + 165x^2 + 575x + 750 = 0', 'x^4 + 21*x^3 + 165*x^2 + 575*x + 750 = 0'],
  ['sqrt(x)^2 = x', 'sqrt(x)^2 = x'],
  ['sin((x + 10^11) - 10^11) = sin(x)', 'sin(x + 10^11 - 10^11) = sin(x)'],
  ['(x-2)(x-3) = 0', '(x - 2)*(x - 3) = 0'],
  ['(x - 2.00052)^3 = 0', '(x - 2.00052)^3 = 0'],
  ['x^2 + 1e-10 = 0', 'x^2 + 1e-10 = 0'],
  ['1/(x - 0.005) = 0', '1/(x - 0.005) = 0'],
  ['e^x = -1', 'e^x = -1'],
  ['-(x + 1)', '-(x + 1)'],
  ['(-x)^2', '(-x)^2'],
  ['-x^2', '-x^2'],
  ['x^-2', 'x^(-2)'],
  ['a - (b - c)', 'a - (b - c)'],
  ['a / (b * c)', 'a/(b*c)'],
  ['2^3^2', '2^3^2'],
  ['(2^3)^2', '(2^3)^2'],
  ['log(x, 2)', 'ln(x)/ln(2)'],
  ['tan(x) = 0', 'tan(x) = 0'],
  ['"-2"^2', '"-2"^2'],
  ['"3" + x', '"3" + x'],
];

describe('formatAst (spec 3.1)', () => {
  it.each(PINNED)('pins the output for %s', (input, expected) => {
    expect(formatAst(read(input))).toBe(expected);
  });

  it.each(PINNED)('round-trips %s structurally', (input) => {
    const ast = read(input);
    expect(read(formatAst(ast))).toEqual(ast);
  });
});

describe('formatAst nested relations', () => {
  it('keeps the grouping of a relation inside a relation', () => {
    const relations = parseRelationSystem('(a == b) == c');
    expect(relations).toHaveLength(1);
    const [relation] = relations;
    if (relation === undefined) throw new Error('no relation');
    expect(parseRelationSystem(formatAst(relation))).toEqual(relations);
  });
});

describe('formatAst a relation nested in an operand (review DT-13)', () => {
  it.each([
    ['(x == 1) + 2', '(x == 1) + 2'],
    ['sin(x == 1)', 'sin(x == 1)'],
    ['-(x == 1)', '-(x == 1)'],
  ])('prints == below the top level for %s and the text parses back', (input, expected) => {
    const ast = parse(input);
    const printed = formatAst(ast);
    expect(printed).toBe(expected);
    expect(parse(printed)).toEqual(ast);
  });

  it('keeps = for the root relation only', () => {
    const [relation] = parseRelationSystem('(x == 1) + 2 = 3');
    if (relation === undefined) throw new Error('no relation');
    expect(formatAst(relation)).toBe('(x == 1) + 2 = 3');
    expect(parseRelationSystem(formatAst(relation))).toEqual([relation]);
  });
});

describe('formatNumber and formatRational (P9)', () => {
  it('prints plain shortest decimals', () => {
    expect(formatNumber(-0)).toBe('0');
    expect(formatNumber(1e-10)).toBe('1e-10');
    expect(formatNumber(16331239353195370)).toBe('16331239353195370');
    expect(formatNumber(0.1 + 0.2)).toBe('0.30000000000000004');
    expect(formatNumber(Number.NaN)).toBe('NaN');
    expect(formatNumber(Number.NEGATIVE_INFINITY)).toBe('-Infinity');
  });

  it('prints fractions with a slash', () => {
    expect(formatRational(rat(-7n, 2n))).toBe('-7/2');
    expect(formatRational(rat(3n))).toBe('3');
  });
});

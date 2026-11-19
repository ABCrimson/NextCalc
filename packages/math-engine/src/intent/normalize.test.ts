import { describe, expect, it } from 'vitest';
import { isFunctionNode } from '../parser/ast';
import { parse } from '../parser/parser';
import {
  KNOWN_FUNCTIONS,
  normalizeLineInput,
  normalizeLineInputMapped,
  REWRITE_REASONS,
  type Rewrite,
} from './normalize';

const rw = (from: string, to: string, at: number, reason: Rewrite['reason']): Rewrite => ({
  from,
  to,
  at,
  reason,
});

describe('normalizeLineInput (3.9.1)', () => {
  it('N1 trims and collapses whitespace runs to one space, with no rewrite', () => {
    expect(normalizeLineInput('  2 +\t\t 3  ')).toEqual({ text: '2 + 3', rewrites: [] });
    expect(normalizeLineInput('')).toEqual({ text: '', rewrites: [] });
    expect(normalizeLineInput('   ')).toEqual({ text: '', rewrites: [] });
  });

  it.each([
    ['3×4', '3*4', [rw('×', '*', 1, 'glyph')]],
    ['8÷2', '8/2', [rw('÷', '/', 1, 'glyph')]],
    ['5−1', '5-1', [rw('−', '-', 1, 'glyph')]],
    ['2·x', '2*x', [rw('·', '*', 1, 'glyph')]],
    ['x²', 'x^2', [rw('²', '^2', 1, 'glyph')]],
    ['x³', 'x^3', [rw('³', '^3', 1, 'glyph')]],
    ['2π', '2pi', [rw('π', 'pi', 1, 'glyph')]],
    ['2π r', '2pi r', [rw('π', 'pi', 1, 'glyph')]],
    ['πr', 'pi r', [rw('π', 'pi', 0, 'glyph')]],
    ['π𝑥', 'pi 𝑥', [rw('π', 'pi', 0, 'glyph')]],
    ['√2', 'sqrt(2)', [rw('√2', 'sqrt(2)', 0, 'glyph')]],
    ['√(x+1)', 'sqrt(x+1)', [rw('√', 'sqrt', 0, 'glyph')]],
    ['x²−1', 'x^2-1', [rw('²', '^2', 1, 'glyph'), rw('−', '-', 2, 'glyph')]],
    ['√sin(x)', 'sqrt(sin(x))', [rw('√sin(x)', 'sqrt(sin(x))', 0, 'glyph')]],
    ['√x²', 'sqrt(x)^2', [rw('√x', 'sqrt(x)', 0, 'glyph'), rw('²', '^2', 2, 'glyph')]],
    ['π(x+1)', 'pi*(x+1)', [rw('π', 'pi', 0, 'glyph')]],
    ['2π(x+1)', '2pi*(x+1)', [rw('π', 'pi', 1, 'glyph')]],
    [
      '√sin 30',
      'sqrt(sin(30))',
      [rw('√sin 30', 'sqrt(sin 30)', 0, 'glyph'), rw('sin 30', 'sin(30)', 4, 'function-space')],
    ],
    [
      '√cos x',
      'sqrt(cos(x))',
      [rw('√cos x', 'sqrt(cos x)', 0, 'glyph'), rw('cos x', 'cos(x)', 4, 'function-space')],
    ],
    ['x ≤ 3', 'x ≤ 3', []],
    ['y ≥ 2x', 'y ≥ 2x', []],
  ] as const)('N2 glyph: %s reads as %s', (raw, text, rewrites) => {
    expect(normalizeLineInput(raw)).toEqual({ text, rewrites });
  });

  it('N3 removes a leading single-letter definition head', () => {
    expect(normalizeLineInput('f(x) = x^2 - 4')).toEqual({
      text: 'x^2 - 4',
      rewrites: [rw('f(x)', 'x^2 - 4', 0, 'definition')],
    });
    expect(normalizeLineInput('  g(t)=t^2')).toEqual({
      text: 't^2',
      rewrites: [rw('g(t)', 't^2', 2, 'definition')],
    });
  });

  it('N3 leaves known functions, checks and relations alone', () => {
    expect(normalizeLineInput('sin(x) = 1/2')).toEqual({ text: 'sin(x) = 1/2', rewrites: [] });
    const check = normalizeLineInput('f(x) ?= x^2');
    expect(check.text).toBe('f*(x) ?= x^2');
    expect(check.rewrites.map((r) => r.reason)).toEqual(['implicit-multiply']);
    expect(normalizeLineInput('f(x) = x < 2').rewrites.map((r) => r.reason)).toEqual([
      'implicit-multiply',
    ]);
  });

  it.each([
    ['sin 30', 'sin(30)', [rw('sin 30', 'sin(30)', 3, 'function-space')]],
    ['sqrt 4', 'sqrt(4)', [rw('sqrt 4', 'sqrt(4)', 4, 'function-space')]],
    ['log10 100', 'log10(100)', [rw('log10 100', 'log10(100)', 5, 'function-space')]],
    ['sin x', 'sin(x)', [rw('sin x', 'sin(x)', 3, 'function-space')]],
    ['cos pi', 'cos(pi)', [rw('cos pi', 'cos(pi)', 3, 'function-space')]],
    ['sin   30', 'sin(30)', [rw('sin 30', 'sin(30)', 3, 'function-space')]],
    ['sin cos 30', 'sin cos(30)', [rw('cos 30', 'cos(30)', 7, 'function-space')]],
    ['2 pi', '2 pi', []],
    ['sin (30)', 'sin (30)', []],
  ] as const)('N4 function-space: %s reads as %s', (raw, text, rewrites) => {
    expect(normalizeLineInput(raw)).toEqual({ text, rewrites });
  });

  it.each([
    ['x(x-1)(x-2)', 'x*(x-1)(x-2)', [rw('x(x-1)', 'x*(x-1)', 1, 'implicit-multiply')]],
    ['2x(x+1)', '2x*(x+1)', [rw('x(x+1)', 'x*(x+1)', 2, 'implicit-multiply')]],
    ['x(x-1) ?= x^2 - x', 'x*(x-1) ?= x^2 - x', [rw('x(x-1)', 'x*(x-1)', 1, 'implicit-multiply')]],
    ['(x+1)(x-1)', '(x+1)(x-1)', []],
    ['sin(x)', 'sin(x)', []],
    ['2x', '2x', []],
    ['pi r^2', 'pi r^2', []],
    ['1,5', '1,5', []],
    ['𝑥(𝑥-1)', '𝑥*(𝑥-1)', [rw('𝑥(𝑥-1)', '𝑥*(𝑥-1)', 2, 'implicit-multiply')]],
  ] as const)('N5 implicit-multiply: %s reads as %s', (raw, text, rewrites) => {
    expect(normalizeLineInput(raw)).toEqual({ text, rewrites });
  });

  it('applies the rules in order N2, N3, N4, N5 (U2: every rewrite has its reason and raw at)', () => {
    const raw = ' f(x) = sin 30·x(x−1)';
    const { text, rewrites } = normalizeLineInput(raw);
    expect(text).toBe('sin(30)*x*(x-1)');
    expect(rewrites).toEqual([
      rw('·', '*', 14, 'glyph'),
      rw('−', '-', 18, 'glyph'),
      rw('f(x)', 'sin 30*x(x-1)', 1, 'definition'),
      rw('sin 30', 'sin(30)', 11, 'function-space'),
      rw('x(x-1)', 'x*(x-1)', 16, 'implicit-multiply'),
    ]);
    for (const r of rewrites) {
      expect(REWRITE_REASONS).toContain(r.reason);
      const at = raw[r.at];
      if (r.reason === 'glyph') expect(at).toBe(r.from[0]);
      if (r.reason === 'definition') expect(raw.slice(r.at).startsWith(r.from)).toBe(true);
      if (r.reason === 'function-space') expect(at).toBe(' ');
      if (r.reason === 'implicit-multiply') expect(at).toBe('(');
    }
  });

  it('maps every text index back to its raw index', () => {
    expect(normalizeLineInputMapped('  sin 30')).toEqual({
      text: 'sin(30)',
      rewrites: [rw('sin 30', 'sin(30)', 5, 'function-space')],
      rawIndex: [2, 3, 4, 5, 6, 7, 7, 8],
    });
    expect(normalizeLineInputMapped('2 +').rawIndex).toEqual([0, 1, 2, 3]);
  });

  it('KNOWN_FUNCTIONS holds exactly the 33 parser function names', () => {
    expect(KNOWN_FUNCTIONS.size).toBe(33);
    for (const name of KNOWN_FUNCTIONS) {
      const call = name === 'nCr' || name === 'nPr' ? `${name}(3, 1)` : `${name}(1)`;
      const node = parse(call);
      expect(isFunctionNode(node) && node.fn === name).toBe(true);
    }
    expect(() => parse('foo(1)')).toThrow();
  });
});

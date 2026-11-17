import { describe, expect, it } from 'vitest';
import {
  createConstantNode,
  createRelationalNode,
  createSymbolNode,
  isSymbolNode,
} from '../parser/ast';
import { evaluate } from '../parser/evaluator';
import { parse } from '../parser/parser';
import { containsVariable, mapChildren, someNode, substitute } from './ast-walk';
import { astToString } from './print';

describe('containsVariable', () => {
  it.each([
    ['-x', true],
    ['exp(-x)', true],
    ['-(x+1)', true],
    ['-(y+1)', false],
    ['sin(y)*2', false],
    ['3', false],
  ])('%s contains x: %s', (source, expected) => {
    expect(containsVariable(parse(source), 'x')).toBe(expected);
  });

  it('looks inside relations', () => {
    const relation = createRelationalNode('=', [createSymbolNode('y'), parse('-x')]);
    expect(containsVariable(relation, 'x')).toBe(true);
    expect(containsVariable(relation, 'z')).toBe(false);
  });
});

describe('substitute', () => {
  it('reaches unary operands: exp(-x) at x = 0 evaluates to 1', () => {
    const result = substitute(parse('exp(-x)'), 'x', 0);
    expect(containsVariable(result, 'x')).toBe(false);
    const value = evaluate(result);
    expect(value.success && Number(value.value)).toBe(1);
  });

  it('replaces under a unary minus with an expression', () => {
    expect(astToString(substitute(parse('-(x+1)'), 'x', parse('y*2')))).toBe('(-((y * 2) + 1))');
  });

  it('replaces both sides of a relation', () => {
    const relation = createRelationalNode('<', [parse('-x'), parse('x^2')]);
    const result = substitute(relation, 'x', createSymbolNode('t'));
    expect(astToString(result)).toBe('((-t) < (t)^(2))');
    expect(containsVariable(result, 'x')).toBe(false);
  });

  it('shares subtrees without the variable', () => {
    const expr = parse('sin(y) + x');
    const result = substitute(expr, 'x', 1);
    expect(result.args?.[0]).toBe(expr.args?.[0]);
  });
});

describe('mapChildren', () => {
  it.each(['x', '2', '-x', 'x + y*3', 'log(x)', 'exp(-(x+1))'])(
    'identity map returns %s itself',
    (source) => {
      const node = parse(source);
      expect(mapChildren(node, (child) => child)).toBe(node);
    },
  );

  it('identity map returns a relation itself', () => {
    const relation = createRelationalNode('>=', [createSymbolNode('x'), createConstantNode(1)]);
    expect(mapChildren(relation, (child) => child)).toBe(relation);
  });

  it('rebuilds only the direct children', () => {
    const one = createConstantNode(1);
    const result = mapChildren(parse('x + (y - z)'), () => one);
    expect(astToString(result)).toBe('(1 + 1)');
  });
});

describe('someNode', () => {
  it('finds a symbol under a unary minus inside a function', () => {
    expect(someNode(parse('cos(-y)'), (n) => isSymbolNode(n) && n.name === 'y')).toBe(true);
    expect(someNode(parse('cos(-y)'), (n) => isSymbolNode(n) && n.name === 'x')).toBe(false);
  });
});

/**
 * Tests for the expression-tree analysis helpers.
 */

import { describe, expect, it } from 'vitest';
import { parse } from '../parser';
import {
  analyzeExpression,
  analyzeProperties,
  analyzeVariables,
  classifyExpression,
  computeComplexity,
  ExpressionType,
  getPolynomialDegree,
  getVariables,
} from './expression-tree';

describe('expression-tree: unary operators', () => {
  it('finds the variable under a unary minus', () => {
    expect(getVariables(parse('-x'))).toEqual(['x']);
    expect(analyzeVariables(parse('-x'))).toEqual([
      { name: 'x', degree: 1, transcendental: false },
    ]);
    expect(analyzeExpression(parse('-x')).variables).toHaveLength(1);
  });

  it('counts the unary operator and its operand in the complexity metrics', () => {
    const c = computeComplexity(parse('-x'));
    expect(c.nodeCount).toBe(2);
    expect(c.operationCount).toBe(1);
    expect(c.depth).toBe(2);
    expect(c.variableCount).toBe(1);
  });

  it('gives -x and -(x^2) the degree of their operand', () => {
    expect(getPolynomialDegree(parse('-x'), 'x')).toBe(1);
    expect(getPolynomialDegree(parse('-(x^2)'), 'x')).toBe(2);
  });

  it('classifies a negated variable or constant', () => {
    expect(classifyExpression(parse('-x'))).toBe(ExpressionType.Polynomial);
    expect(classifyExpression(parse('-3'))).toBe(ExpressionType.Constant);
    expect(classifyExpression(parse('-sin(x)'))).toBe(ExpressionType.Trigonometric);
  });

  it('flips the sign of a negated constant', () => {
    const props = analyzeProperties(parse('-3'));
    expect(props.negative).toBe(true);
    expect(props.positive).toBe(false);
    expect(props.integer).toBe(true);
  });
});

describe('expression-tree: polynomial degree of a quotient', () => {
  it('is not a polynomial when the denominator is not a polynomial', () => {
    expect(getPolynomialDegree(parse('x/sin(x)'), 'x')).toBe(-1);
  });

  it('is not a polynomial when the denominator depends on the variable', () => {
    expect(getPolynomialDegree(parse('1/x'), 'x')).toBe(-1);
  });

  it('keeps the numerator degree for a constant denominator', () => {
    expect(getPolynomialDegree(parse('x^3/2'), 'x')).toBe(3);
    expect(getPolynomialDegree(parse('x/y'), 'x')).toBe(1);
  });
});

describe('expression-tree: classification', () => {
  it('does not call a negative power a polynomial', () => {
    expect(classifyExpression(parse('x^-1'))).toBe(ExpressionType.Rational);
    expect(classifyExpression(parse('x^(-2)'))).toBe(ExpressionType.Rational);
  });

  it('does not call a symbolic or fractional power a polynomial', () => {
    expect(classifyExpression(parse('x^y'))).toBe(ExpressionType.Unknown);
    expect(classifyExpression(parse('x^0.5'))).toBe(ExpressionType.Unknown);
  });

  it('still classifies polynomials and rational functions', () => {
    expect(classifyExpression(parse('x^2 + 3*x - 1'))).toBe(ExpressionType.Polynomial);
    expect(classifyExpression(parse('(x + 1)/(x - 1)'))).toBe(ExpressionType.Rational);
  });
});

describe('expression-tree: sign and parity properties', () => {
  it('marks an even power nonnegative, not positive', () => {
    // (0)^2 = 0, so x^2 is not strictly positive.
    const props = analyzeProperties(parse('x^2'));
    expect(props.nonnegative).toBe(true);
    expect(props.positive).toBeUndefined();
    expect(props.even).toBe(true);
  });

  it('marks an even power even only when the base is a bare symbol', () => {
    // f(x) = (x-1)^2: f(-1) = 4 but f(1) = 0, so f is not even.
    const props = analyzeProperties(parse('(x-1)^2'));
    expect(props.nonnegative).toBe(true);
    expect(props.positive).toBeUndefined();
    expect(props.even).toBeUndefined();
  });

  it('marks abs nonnegative, not positive, and even only for a bare symbol', () => {
    expect(analyzeProperties(parse('abs(x)'))).toMatchObject({ nonnegative: true, even: true });
    expect(analyzeProperties(parse('abs(x)')).positive).toBeUndefined();
    // abs(x - 1) at x = 1 is 0 and at x = -1 is 2: not even.
    expect(analyzeProperties(parse('abs(x - 1)')).even).toBeUndefined();
  });

  it('applies the parity and period of cos/sin/tan only to a bare-symbol argument', () => {
    expect(analyzeProperties(parse('cos(x)'))).toMatchObject({
      even: true,
      periodic: true,
      period: 2 * Math.PI,
    });
    // cos(2x) has period π and sin(x + 1) is not odd.
    expect(analyzeProperties(parse('cos(2*x)')).period).toBeUndefined();
    expect(analyzeProperties(parse('sin(x + 1)')).odd).toBeUndefined();
  });

  it('calls an odd power of an integer integer-valued only for a nonnegative exponent', () => {
    expect(analyzeProperties(parse('3^3')).integer).toBe(true);
    // 2^-1 = 0.5
    expect(analyzeProperties(parse('2^(-1)')).integer).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';
import { compilePlotFunction, numericBindings, splitTopLevelExpressions } from './plot-expressions';

describe('splitTopLevelExpressions', () => {
  it('keeps commas inside function calls', () => {
    expect(splitTopLevelExpressions('sin(x), log(x, 2)')).toEqual(['sin(x)', 'log(x, 2)']);
  });
  it('splits plain lists and drops empties', () => {
    expect(splitTopLevelExpressions('sin(x), cos(x),, ')).toEqual(['sin(x)', 'cos(x)']);
  });
});

describe('compilePlotFunction', () => {
  it('uses worksheet bindings', () => {
    const f = compilePlotFunction('a*x', { a: 2 });
    expect(f(3)).toBe(6);
    expect(f(4)).toBe(8);
  });
  it('evaluates a two-argument call that a naive split would break', () => {
    expect(compilePlotFunction('log(x, 2)')(8)).toBeCloseTo(3, 12);
  });
  it('lets x shadow a binding named x', () => {
    expect(compilePlotFunction('x', { x: 99 })(1)).toBe(1);
  });
  it('returns NaN for unparsable or undefined input', () => {
    expect(compilePlotFunction('2 +* (')(1)).toBeNaN();
    expect(compilePlotFunction('zz*x')(1)).toBeNaN();
  });
});

describe('numericBindings', () => {
  it('drops string bindings', () => {
    expect(numericBindings({ a: 1, b: 2n, c: 's' })).toEqual({ a: 1, b: 2n });
  });
});

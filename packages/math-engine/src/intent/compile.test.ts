import { assert, describe, expect, it } from 'vitest';
import { ParseError } from '../parser/parser';
import { compileFunction1D } from './compile';

const RAD = { angleMode: 'rad' } as const;
const DEG = { angleMode: 'deg' } as const;

describe('compileFunction1D (3.9)', () => {
  it('evaluates in the given angle mode', () => {
    expect(compileFunction1D('sin(x)', 'x', DEG)(90)).toBe(1);
    expect(compileFunction1D('cos(x)', 'x', DEG)(90)).toBe(0);
    expect(compileFunction1D('sin(x)', 'x', DEG)(30)).toBeCloseTo(0.5, 15);
    expect(compileFunction1D('sin(x)', 'x', RAD)(Math.PI / 2)).toBe(1);
    expect(compileFunction1D('sin(x)', 'x', RAD)(30)).toBe(Math.sin(30));
    expect(compileFunction1D('tan(x)', 'x', DEG)(90)).toBe(Number.POSITIVE_INFINITY);
  });

  it('binds the named variable and returns each call its own value', () => {
    const f = compileFunction1D('t^2 - 1', 't', RAD);
    expect([f(3), f(-2), f(0.5)]).toEqual([8, 3, -0.75]);
    expect(compileFunction1D('(2x+3) - (7)', 'x', RAD)(2)).toBe(0);
    expect(compileFunction1D('x^3 - 3x^2 + 2x', 'x', RAD)(3)).toBe(6);
  });

  it('gives NaN where evaluate fails, never a throw', () => {
    const reciprocal = compileFunction1D('1/x', 'x', RAD);
    expect(reciprocal(0)).toBeNaN();
    expect(reciprocal(4)).toBe(0.25);
    expect(compileFunction1D('a*x', 'x', RAD)(1)).toBeNaN();
    expect(compileFunction1D('Si(x)', 'x', RAD)(1)).toBeNaN();
    expect(compileFunction1D('sqrt(x)', 'x', RAD)(-1)).toBeNaN();
    // evaluate succeeds here with a string: the mathjs constant `true` becomes the string constant 'true'.
    expect(compileFunction1D('true', 'x', RAD)(1)).toBeNaN();
    for (const x of [Number.NaN, Number.POSITIVE_INFINITY, -1e308, 0]) {
      expect(() => compileFunction1D('ln(x) / (x - 1)', 'x', RAD)(x)).not.toThrow();
    }
  });

  it('throws at construction, with the ParseError as cause, when the text does not parse', () => {
    let caught: unknown;
    try {
      compileFunction1D('2+', 'x', RAD);
    } catch (error) {
      caught = error;
    }
    assert.instanceOf(caught, Error);
    expect(caught.message).toBe('compileFunction1D: cannot parse "2+"');
    expect(caught.cause).toBeInstanceOf(ParseError);
  });
});

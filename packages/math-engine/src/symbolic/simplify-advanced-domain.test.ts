/**
 * simplifyAdvanced must preserve the value of an expression wherever the original is defined
 * (me-symbolic-17): log and sqrt rewrites may not assume positive arguments, and a two-argument
 * log keeps its base.
 */

import { describe, expect, it } from 'vitest';
import { evaluate } from '../parser/evaluator';
import { parse } from '../parser/parser';
import { simplifyAdvanced } from './simplify-advanced';

const SAMPLES = [-3, -2, -0.5, 0.7, 2, 2.5];

function valueAt(expr: ReturnType<typeof parse>, x: number, y: number): number | null {
  const result = evaluate(expr, { variables: { x, y } });
  if (!result.success) return null;
  const value = Number(result.value);
  return Number.isFinite(value) ? value : null;
}

/** Compare original and simplified at every (x, y) sample where the original is defined. */
function expectSameValues(source: string): void {
  const original = parse(source);
  const simplified = simplifyAdvanced(original);
  let checked = 0;
  for (const x of SAMPLES) {
    for (const y of SAMPLES) {
      const expected = valueAt(original, x, y);
      if (expected === null) continue;
      checked++;
      expect(valueAt(simplified, x, y), `${source} at x=${x}, y=${y}`).toBeCloseTo(expected, 10);
    }
  }
  expect(checked).toBeGreaterThan(0);
}

describe('simplifyAdvanced keeps values on the original domain (me-symbolic-17)', () => {
  it.each([
    'log(x^2)',
    'log(x^4)',
    'log(x^3)',
    'log(x*y)',
    'log(x/y)',
    'ln(x*y)',
    'sqrt(x^2)',
    'sqrt(x^4)',
    'sqrt(x^6)',
    'sqrt(x^(-2))',
    'sqrt(x*y)',
    'sqrt(x/y)',
    'sqrt((-1)*x)',
  ])('%s', (source) => {
    expectSameValues(source);
  });

  it.each([
    'log(x^3, 2)',
    'log(x^2, 10)',
    'log(x*y, 10)',
    'log(x/y, 2)',
    'log(exp(x), 2)',
    'exp(log(x, 2))',
  ])('keeps the base of %s', (source) => {
    expectSameValues(source);
  });

  it('keeps log(e, b) as a base-b logarithm rather than 1', () => {
    const simplified = simplifyAdvanced(parse('log(e, 10)'));
    const value = valueAt(simplified, 0, 0);
    expect(value).toBeCloseTo(Math.LOG10E, 12);
  });
});

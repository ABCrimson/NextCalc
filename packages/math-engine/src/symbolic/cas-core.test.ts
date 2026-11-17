/**
 * Tests for the CAS facade in cas-core
 */

import { describe, expect, it } from 'vitest';
import { evaluate } from '../parser/evaluator';
import { CAS, createCAS, quickSimplify } from './cas-core';

/** Value of a printed expression at x, so the check does not depend on the exact layout. */
function valueAt(expr: string, x: number): number {
  const result = evaluate(expr, { variables: { x } });
  if (!result.success) throw new Error(`cannot evaluate "${expr}"`);
  return Number(result.value);
}

describe('quickSimplify (me-symbolic-27)', () => {
  it.each(['-x', '-(x + 1)', '2 * -x', 'sin(-x) + 3', '-x^2 + 1'])(
    'prints %s with its unary minus intact',
    (input) => {
      const printed = quickSimplify(input);
      expect(printed).not.toBe('');
      for (const x of [-1.5, 0.5, 2]) {
        expect(valueAt(printed, x)).toBeCloseTo(valueAt(input, x), 12);
      }
    },
  );

  it('returns the input unchanged when it does not parse', () => {
    expect(quickSimplify('2 +')).toBe('2 +');
  });
});

describe('CAS facade', () => {
  it('createCAS builds a CAS without placeholder rewrite rules', () => {
    const cas = createCAS();
    expect(cas).toBeInstanceOf(CAS);
    expect('applyRules' in cas).toBe(false);
  });

  it('solve returns the solver result: a complete set, all reals, or none', () => {
    const cas = createCAS();
    expect(cas.solve('x^2 - 1 = 0')).toEqual({
      success: true,
      value: {
        kind: 'set',
        roots: [
          { value: 1, multiplicity: 1 },
          { value: -1, multiplicity: 1 },
        ],
        complete: true,
      },
    });
    expect(cas.solve('0*x = 0')).toEqual({ success: true, value: { kind: 'allReals' } });
    expect(cas.solve('0*x = 1')).toEqual({ success: true, value: { kind: 'none' } });
  });

  it('solve fails the result for an inequality instead of throwing', () => {
    const result = createCAS().solve('x <= 2');
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/equations only/);
  });
});

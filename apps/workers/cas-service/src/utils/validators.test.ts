import { describe, expect, it } from 'vitest';
import { arcLengthSchema, differentiateSchema, integrateSchema, solveSchema } from './validators';

describe('validators (Zod 4)', () => {
  it('applies defaults when fields are omitted', () => {
    expect(solveSchema.parse({ expression: 'x=1' })).toMatchObject({
      variable: 'x',
      precision: 10,
    });
    expect(differentiateSchema.parse({ expression: 'x' })).toMatchObject({
      variable: 'x',
      order: 1,
      simplify: true,
    });
  });

  it('rejects infinite bounds without .finite()', () => {
    expect(
      integrateSchema.safeParse({ expression: 'x', lowerBound: 0, upperBound: Infinity }).success,
    ).toBe(false);
    expect(
      arcLengthSchema.safeParse({ expression: 'x', lowerBound: -Infinity, upperBound: 1 }).success,
    ).toBe(false);
  });

  it('reports refine messages through the error option', () => {
    const r = integrateSchema.safeParse({ expression: 'x', lowerBound: 0 });
    expect(r.success ? '' : r.error.issues[0]?.message).toBe(
      'Both lowerBound and upperBound must be provided for definite integrals',
    );
    const a = arcLengthSchema.safeParse({ expression: 'x', lowerBound: 2, upperBound: 1 });
    expect(a.success ? '' : a.error.issues[0]?.message).toBe(
      'lowerBound must be less than upperBound',
    );
  });
});

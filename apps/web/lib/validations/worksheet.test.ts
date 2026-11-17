import {
  variableBindingSchema,
  worksheetJsonReplacer,
  worksheetJsonReviver,
} from '@nextcalc/contracts';
import { describe, expect, it } from 'vitest';

function roundTrip(value: unknown): unknown {
  return JSON.parse(JSON.stringify(value, worksheetJsonReplacer), worksheetJsonReviver);
}

describe('worksheet JSON replacer/reviver', () => {
  it('encodes non-finite numbers with the $number tag instead of null', () => {
    expect(JSON.stringify([Number.NaN, Number.POSITIVE_INFINITY], worksheetJsonReplacer)).toBe(
      '[{"$number":"NaN"},{"$number":"Infinity"}]',
    );
  });

  it('round-trips bigint, NaN and ±Infinity bindings', () => {
    const values = [2n ** 70n, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 1.5];
    const revived = roundTrip(values);
    expect(revived).toEqual(values);
    for (const value of values) {
      expect(variableBindingSchema.safeParse({ name: 'x', value }).success).toBe(true);
    }
  });

  it('leaves objects with other or extra keys untouched', () => {
    expect(roundTrip({ $number: '42' })).toEqual({ $number: '42' });
    expect(roundTrip({ $number: 'NaN', other: 1 })).toEqual({ $number: 'NaN', other: 1 });
  });
});

/**
 * Unit tests for the shared Euclidean gcd helper.
 */

import { describe, expect, it } from 'vitest';
import { gcd } from './gcd';

describe('gcd', () => {
  it('computes the greatest common divisor of integers', () => {
    expect(gcd(12, 8)).toBe(4);
    expect(gcd(0, 5)).toBe(5);
    expect(gcd(10, 0)).toBe(10);
    expect(gcd(-12, 18)).toBe(6);
    expect(gcd(17, 5)).toBe(1);
  });

  it('rounds near-integer inputs before the loop', () => {
    expect(gcd(12.0000001, 7.9999999)).toBe(4);
  });

  it('returns NaN for non-finite input instead of looping forever', () => {
    expect(gcd(Number.POSITIVE_INFINITY, 5)).toBeNaN();
    expect(gcd(5, Number.NEGATIVE_INFINITY)).toBeNaN();
    expect(gcd(Number.NaN, 3)).toBeNaN();
    expect(gcd(3, Number.NaN)).toBeNaN();
  });
});

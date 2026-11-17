/**
 * Irreducibility tests over Q (me-core-30).
 */

import { describe, expect, it } from 'vitest';
import { irreducibilityStatus, isIrreducible } from './fields';

describe('irreducibility over Q', () => {
  it('x^3 + 2x = x(x^2 + 2) is reducible (zero constant term)', () => {
    expect(isIrreducible([0, 2, 0, 1])).toBe(false);
    expect(irreducibilityStatus([0, 2, 0, 1])).toBe('reducible');
  });

  it('x^2 + x = x(x + 1) is reducible', () => {
    expect(isIrreducible([0, 1, 1])).toBe(false);
  });

  it('classifies low degrees by rational roots', () => {
    expect(irreducibilityStatus([-2, 0, 1])).toBe('irreducible');
    expect(irreducibilityStatus([-1, 0, 1])).toBe('reducible');
    expect(irreducibilityStatus([-3, 1])).toBe('irreducible');
    expect(irreducibilityStatus([-2, 0, 0, 1])).toBe('irreducible');
  });

  it('(x^2 + 1)^2 = x^4 + 2x^2 + 1 has no rational root but is not claimed irreducible', () => {
    expect(irreducibilityStatus([1, 0, 2, 0, 1])).toBe('unknown');
  });

  it('proves x^4 - 2 irreducible by Eisenstein at p = 2', () => {
    expect(irreducibilityStatus([-2, 0, 0, 0, 1])).toBe('irreducible');
  });

  it('x^4 - 1 is reducible (rational root 1)', () => {
    expect(irreducibilityStatus([-1, 0, 0, 0, 1])).toBe('reducible');
  });

  it('Eisenstein is not applied when p^2 divides the constant term', () => {
    // x^4 + 4: p = 2 has 4 | a0, so Eisenstein fails; x^4 + 4 = (x^2 + 2x + 2)(x^2 - 2x + 2)
    expect(irreducibilityStatus([4, 0, 0, 0, 1])).toBe('unknown');
  });

  it('does not call non-integer-coefficient polynomials irreducible', () => {
    // x^2 - 1/4 = (x - 1/2)(x + 1/2); the rational root theorem needs integer coefficients
    expect(irreducibilityStatus([-0.25, 0, 1])).not.toBe('irreducible');
    expect(irreducibilityStatus([-0.5, 0, 1])).toBe('unknown');
  });
});

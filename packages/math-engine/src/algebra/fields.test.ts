/**
 * Irreducibility tests over Q (me-core-30).
 */

import { describe, expect, it } from 'vitest';
import {
  createFiniteField,
  type Field,
  findRootsFiniteField,
  galoisGroupFiniteField,
  irreducibilityStatus,
  isIrreducible,
  isSplittingField,
  modInverse,
  verifyFieldAxioms,
} from './fields';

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

describe('verifyFieldAxioms multiplicative identity', () => {
  it('rejects a one that is not a multiplicative identity even when every inverse exists', () => {
    // Z_5 with the false identity 2: mul(a, inv(a)) = 2 = one for every nonzero a,
    // so hasInverses holds while 2 * a = 2a != a for a = 1.
    const result = verifyFieldAxioms<number>(
      [0, 1, 2, 3, 4],
      (a, b) => (a + b) % 5,
      (a, b) => (a * b) % 5,
      0,
      2,
      (a) => (5 - a) % 5,
      (a) => (2 * modInverse(a, 5)) % 5,
    );

    expect(result.hasInverses).toBe(true);
    expect(result.multiplicativeIdentityValid).toBe(false);
    expect(result.isField).toBe(false);
  });
});

describe('large prime fields', () => {
  const P = 1_000_000_007;

  it('constructs lazily with the right order', () => {
    const field = createFiniteField(P);
    expect(field.order).toBe(P);
    const taken: number[] = [];
    for (const e of field.elements) {
      taken.push(e);
      if (taken.length === 3) break;
    }
    expect(taken).toEqual([0, 1, 2]);
  });

  it('multiplies exactly beyond 2^53: (p-1)^2 = 1 mod p', () => {
    const field = createFiniteField(P);
    expect(field.multiply(P - 1, P - 1)).toBe(1);
    // 123456789 * 987654321 mod 1e9+7 = 259106859 (exact big-integer reference)
    expect(field.multiply(123456789, 987654321)).toBe(
      Number((123456789n * 987654321n) % BigInt(P)),
    );
  });

  it('inverts exactly: a * a^-1 = 1', () => {
    const field = createFiniteField(P);
    const a = 987654321;
    expect(field.multiply(a, field.invert(a))).toBe(1);
  });

  it('multiplies exactly on the Number path at the boundary prime 94906249', () => {
    const small = createFiniteField(94_906_249);
    expect(small.multiply(94_906_248, 94_906_248)).toBe(1);
  });

  it('enumerates elements repeatably', () => {
    const f5 = createFiniteField(5);
    expect([...f5.elements]).toEqual([...f5.elements]);
  });

  it('root finding and splitting use exact modular arithmetic over a 31-bit prime', () => {
    // Largest prime below 2^31; x^2 - 1 has roots 1 and p - 1 and evaluation at p-1 squares p-1.
    const p = 2_147_483_647;
    const field = createFiniteField(p);
    const probe: Field<number> = { ...field, elements: [0, 1, p - 1, 2] };
    expect(findRootsFiniteField([-1, 0, 1], probe)).toEqual([1, p - 1]);
    expect(isSplittingField([-1, 0, 1], probe)).toBe(true);
  });
});

describe('galoisGroupFiniteField', () => {
  const f5 = createFiniteField(5);
  const f125: Field<number> = { ...createFiniteField(5), order: 125, name: 'F_125' };

  it('Gal(F_125 / F_5) has exactly 3 automorphisms (Math.log(125)/Math.log(5) is inexact)', () => {
    expect(Math.log(125) / Math.log(5)).not.toBe(3);
    expect(galoisGroupFiniteField(f125, f5)).toEqual([
      'φ^0(x) = x^1',
      'φ^1(x) = x^5',
      'φ^2(x) = x^25',
    ]);
  });

  it('throws RangeError when the order is not a power of the base order', () => {
    const f124: Field<number> = { ...f5, order: 124 };
    expect(() => galoisGroupFiniteField(f124, f5)).toThrow(RangeError);
  });

  it('throws RangeError on differing characteristics', () => {
    expect(() => galoisGroupFiniteField(createFiniteField(7), f5)).toThrow(RangeError);
  });
});

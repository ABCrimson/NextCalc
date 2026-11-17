import { describe, expect, it } from 'vitest';
import { addPolynomials, dividePolynomials, multiplyPolynomials, verifyRingAxioms } from './rings';

describe('dividePolynomials', () => {
  it('returns a degree deg(p) - deg(q) quotient when float rounding leaves a residue', () => {
    // (0.1 + 0.1x + 0.1x² + 0.3x³) / (0.7 + 0.1x): the leading-term subtraction leaves an
    // ulp-sized residue that must not be read as a new leading coefficient.
    const p = [0.1, 0.1, 0.1, 0.3];
    const q = [0.7, 0.1];
    const { quotient, remainder } = dividePolynomials(p, q);

    expect(quotient).toHaveLength(3);
    expect(remainder).toHaveLength(1);
    // Closed form by synthetic division at x = -7: q = 0.1(x + 7), so
    // p / (x + 7) has quotient 0.3x² - 2x + 14.1 and remainder p(-7) = -98.6.
    expect(quotient[2]).toBeCloseTo(0.3 / 0.1, 10);
    expect(quotient[1]).toBeCloseTo(-2 / 0.1, 10);
    expect(quotient[0]).toBeCloseTo(14.1 / 0.1, 10);
    expect(remainder[0]).toBeCloseTo(-98.6, 10);

    const reconstructed = addPolynomials(multiplyPolynomials(q, quotient), remainder);
    for (let i = 0; i < p.length; i++) {
      expect(reconstructed[i]).toBeCloseTo(p[i] ?? 0, 10);
    }
  });

  it('ignores trailing zero coefficients of the divisor', () => {
    // [1, -1, 0] is 1 - x with an explicit zero x² slot.
    const { quotient, remainder } = dividePolynomials([-1, 0, 1], [1, -1, 0]);

    expect(quotient).toEqual([-1, -1]);
    expect(remainder).toEqual([0]);
  });

  it('returns a zero quotient when deg(p) < deg(q)', () => {
    const { quotient, remainder } = dividePolynomials([1, 2], [1, 0, 1]);

    expect(quotient).toEqual([0]);
    expect(remainder).toEqual([1, 2]);
  });

  it('divides by a nonzero constant', () => {
    const { quotient, remainder } = dividePolynomials([2, 4, 6], [2]);

    expect(quotient).toEqual([1, 2, 3]);
    expect(remainder).toEqual([0]);
  });

  it('still rejects the zero polynomial as divisor', () => {
    expect(() => dividePolynomials([1, 2], [0, 0])).toThrow('Division by zero');
  });
});

describe('verifyRingAxioms', () => {
  const mod3 = (a: number, b: number) => (a + b) % 3;
  const neg3 = (a: number) => (3 - a) % 3;

  it('tests triples that contain the element 0', () => {
    // F_2 addition with a multiplication that breaks distributivity only at 0:
    // 0 * (0 + 0) = 1 but 0 * 0 + 0 * 0 = 1 + 1 = 0.
    const result = verifyRingAxioms(
      [0, 1],
      (a, b) => a ^ b,
      (a, b) => (a === 0 && b === 0 ? 1 : a * b),
      0,
      (a) => a,
    );

    expect(result.distributive).toBe(false);
    expect(result.isRing).toBe(false);
  });

  it('tests associativity beyond the first five elements', () => {
    // Z_7 multiplication with 5 * 6 = 6 * 5 changed from 2 to 3
    // breaks (5 * 6) * 6 = 3 * 6 = 4 vs 5 * (6 * 6) = 5 * 1 = 5.
    const multiply = (a: number, b: number) =>
      (a === 5 && b === 6) || (a === 6 && b === 5) ? 3 : (a * b) % 7;
    const result = verifyRingAxioms(
      [0, 1, 2, 3, 4, 5, 6],
      (a, b) => (a + b) % 7,
      multiply,
      0,
      (a) => (7 - a) % 7,
    );

    expect(result.multiplicationAssociative).toBe(false);
    expect(result.isRing).toBe(false);
  });

  it('rejects a wrong additive identity', () => {
    const result = verifyRingAxioms([0, 1, 2], mod3, (a, b) => (a * b) % 3, 1, neg3);

    expect(result.additiveGroupValid).toBe(false);
    expect(result.isRing).toBe(false);
  });

  it('rejects a wrong additive inverse', () => {
    const result = verifyRingAxioms(
      [0, 1, 2],
      mod3,
      (a, b) => (a * b) % 3,
      0,
      (a) => a,
    );

    expect(result.additiveGroupValid).toBe(false);
    expect(result.isRing).toBe(false);
  });

  it('rejects a non-associative addition', () => {
    // Commutative loop on {0..6}: Z_7 addition with 5 + 6 = 6 + 5 changed from 4 to 3,
    // so (5 + 6) + 1 = 4 but 5 + (6 + 1) = 5. Zero multiplication is associative and
    // distributes over any addition (0 = 0 + 0).
    const add = (a: number, b: number) =>
      (a === 5 && b === 6) || (a === 6 && b === 5) ? 3 : (a + b) % 7;
    const result = verifyRingAxioms(
      [0, 1, 2, 3, 4, 5, 6],
      add,
      () => 0,
      0,
      (a) => (7 - a) % 7,
    );

    expect(result.additiveGroupValid).toBe(false);
    expect(result.isRing).toBe(false);
  });

  it('accepts Z_6', () => {
    const result = verifyRingAxioms(
      [0, 1, 2, 3, 4, 5],
      (a, b) => (a + b) % 6,
      (a, b) => (a * b) % 6,
      0,
      (a) => (6 - a) % 6,
    );

    expect(result.isRing).toBe(true);
    expect(result.errors).toHaveLength(0);
  });
});

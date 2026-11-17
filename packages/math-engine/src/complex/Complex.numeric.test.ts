/**
 * Numerical-robustness tests for Complex: scaled division, exact integer
 * powers, Kahan's square root and LaTeX number rendering.
 */

import { describe, expect, it } from 'vitest';
import { Complex } from './Complex';

/** Relative closeness of two reals. */
function close(actual: number, expected: number, rel = 1e-14): boolean {
  return Math.abs(actual - expected) <= rel * Math.abs(expected);
}

describe('Complex.divide (Smith scaling)', () => {
  it('divides by a tiny non-zero divisor without a false division by zero', () => {
    // 1 / (1e-200(1 + i)) = 1e200 (1 - i) / 2
    const q = new Complex(1, 0).divide(new Complex(1e-200, 1e-200));
    expect(close(q.real, 5e199)).toBe(true);
    expect(close(q.imag, -5e199)).toBe(true);
  });

  it('divides by a huge divisor without overflowing to NaN', () => {
    // 1 / (1e200(1 + i)) = 1e-200 (1 - i) / 2
    const q = new Complex(1, 0).divide(new Complex(1e200, 1e200));
    expect(close(q.real, 5e-201)).toBe(true);
    expect(close(q.imag, -5e-201)).toBe(true);
  });

  it('matches the closed form on ordinary operands in both branches', () => {
    // (3 + 4i)/(1 + 2i) = (11 - 2i)/5 ; (3 + 4i)/(2 + i) = (10 + 5i)/5
    expect(new Complex(3, 4).divide(new Complex(1, 2))).toEqual(new Complex(2.2, -0.4));
    expect(new Complex(3, 4).divide(new Complex(2, 1))).toEqual(new Complex(2, 1));
  });

  it('still rejects an exact zero divisor', () => {
    expect(() => Complex.one.divide(new Complex(0, 0))).toThrow('Division by zero');
    expect(() => Complex.one.divide(new Complex(-0, -0))).toThrow('Division by zero');
  });
});

describe('Complex.pow (integer exponents)', () => {
  it('keeps Gaussian-integer powers exact above n = 10', () => {
    // (1 + i)^2 = 2i, so (1 + i)^12 = (2i)^6 = -64 and (1 + i)^11 = 32i(1 + i)
    const p12 = new Complex(1, 1).pow(12);
    expect(p12.real).toBe(-64);
    expect(p12.imag).toBe(0);
    const p11 = new Complex(1, 1).pow(11);
    expect(p11.real).toBe(-32);
    expect(p11.imag).toBe(32);
  });

  it('computes large powers of i exactly', () => {
    // i^1001 = i^(4*250 + 1) = i
    const p = Complex.i.pow(1001);
    expect(p.real).toBe(0);
    expect(p.imag).toBe(1);
  });

  it('inverts exactly for negative exponents', () => {
    // (1 + i)^-12 = -1/64
    const p = new Complex(1, 1).pow(-12);
    expect(p.real).toBe(-1 / 64);
    // Signed zero: 1/(-64 + 0i) carries -0 in the imaginary part
    expect(p.imag === 0).toBe(true);
  });

  it('agrees with De Moivre on a unit-modulus base for a large exponent', () => {
    const z = new Complex(0.6, 0.8);
    const expected = Complex.fromPolar(1, 1000 * Math.atan2(0.8, 0.6));
    expect(z.pow(1000).equals(expected, 1e-11)).toBe(true);
  });
});

describe('Complex.sqrt (Kahan)', () => {
  it('keeps full accuracy on subnormal operands', () => {
    const u = 2 ** -1074;
    const r1 = new Complex(0, u).sqrt();
    expect(close(r1.real, 2 ** -537 * Math.SQRT1_2)).toBe(true);
    expect(close(r1.imag, 2 ** -537 * Math.SQRT1_2)).toBe(true);
    const r3 = new Complex(0, 3 * u).sqrt();
    const e3 = Math.sqrt(3) * 2 ** -537 * Math.SQRT1_2;
    expect(close(r3.real, e3)).toBe(true);
    expect(close(r3.imag, e3)).toBe(true);
  });

  it('returns an exactly zero real part on the negative real axis', () => {
    const r = new Complex(-4, 0).sqrt();
    expect(r.real).toBe(0);
    expect(r.imag).toBe(2);
  });

  it('follows the branch cut on -0 imaginary parts', () => {
    const r = new Complex(-4, -0).sqrt();
    expect(r.real).toBe(0);
    expect(r.imag).toBe(-2);
  });

  it('is exact on perfect squares', () => {
    // (2 + i)^2 = 3 + 4i ; (1 + 2i)^2 = -3 + 4i ; (1 - 2i)^2 = -3 - 4i
    expect(new Complex(3, 4).sqrt()).toEqual(new Complex(2, 1));
    expect(new Complex(-3, 4).sqrt()).toEqual(new Complex(1, 2));
    expect(new Complex(-3, -4).sqrt()).toEqual(new Complex(1, -2));
    expect(new Complex(4, 0).sqrt()).toEqual(new Complex(2, 0));
  });

  it('keeps full relative accuracy just above the negative real axis', () => {
    // sqrt(-1 + εi) = ε/2 + i + O(ε²) for ε = 1e-20
    const r = new Complex(-1, 1e-20).sqrt();
    expect(close(r.real, 5e-21)).toBe(true);
    expect(r.imag).toBe(1);
  });

  it('handles operands whose modulus overflows and zero', () => {
    const z = new Complex(1e308, 1e308);
    const s = z.sqrt();
    const back = s.multiply(s);
    expect(close(back.real, 1e308, 1e-12)).toBe(true);
    expect(close(back.imag, 1e308, 1e-12)).toBe(true);
    expect(new Complex(0, 0).sqrt()).toEqual(new Complex(0, 0));
  });
});

describe('Complex.toLatex', () => {
  it('rounds binary noise away at the default precision', () => {
    expect(new Complex(0.1 + 0.2, 1).toLatex()).toBe('0.3+i');
  });

  it('renders exponents as powers of ten', () => {
    expect(new Complex(1, 1e-7).toLatex()).toBe('1+1 \\times 10^{-7}i');
    expect(new Complex(2.5e21, 0).toLatex()).toBe('2.5 \\times 10^{21}');
    expect(new Complex(0, -3e-9).toLatex()).toBe('-3 \\times 10^{-9}i');
  });

  it('honours a precision option', () => {
    expect(new Complex(Math.PI, -Math.E).toLatex(3)).toBe('3.14-2.72i');
  });

  it('keeps the cartesian layout shared with toString', () => {
    expect(new Complex(3, 4).toLatex()).toBe('3+4i');
    expect(new Complex(1, -1).toLatex()).toBe('1-i');
    expect(new Complex(0, -2).toLatex()).toBe('-2i');
    expect(new Complex(0, 1).toLatex()).toBe('i');
    expect(new Complex(5, 0).toLatex()).toBe('5');
  });

  it('leaves toString at full round-trip precision', () => {
    expect(new Complex(0.1 + 0.2, 1).toString()).toBe('0.30000000000000004+i');
  });
});

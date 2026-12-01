/**
 * Numerical-robustness tests for Complex: scaled division, exact integer
 * powers, Kahan's square root, LaTeX number rendering and the C11 Annex G
 * overflow and special-value behaviour.
 */

import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { Complex } from './Complex';

/** Relative closeness of two reals. */
function close(actual: number, expected: number, rel = 1e-14): boolean {
  return Math.abs(actual - expected) <= rel * Math.abs(expected);
}

describe('Complex overflow (C11 Annex G)', () => {
  it('exp overflows to a complex infinity instead of throwing', () => {
    const w = new Complex(1000, 0).exp();
    expect(w.isInfinite()).toBe(true);
    expect(w.real).toBe(Infinity);
    // G.6.3.1: cexp(x + i0) keeps the zero imaginary part
    expect(Object.is(w.imag, 0)).toBe(true);
  });

  it('exp follows G.6.3.1 on infinite real parts', () => {
    // cexp(+Inf + iy) = +Inf·cis(y) and cexp(-Inf + iy) = +0·cis(y) for finite y != 0
    const up = new Complex(Infinity, 2).exp();
    expect(up.real).toBe(-Infinity); // cos 2 < 0
    expect(up.imag).toBe(Infinity); // sin 2 > 0
    const down = new Complex(-Infinity, 2).exp();
    expect(down.isZero()).toBe(true);
  });

  it('exp keeps a finite result whose e^Re(z) factor alone overflows', () => {
    // e^709.9 > MAX_VALUE, but e^709.9·cos(π/3) = e^708.9·(e·cos(π/3)) < MAX_VALUE
    const w = new Complex(709.9, Math.PI / 3).exp();
    expect(w.isFinite()).toBe(true);
    expect(close(w.real, Math.exp(708.9) * (Math.E * Math.cos(Math.PI / 3)), 1e-13)).toBe(true);
  });

  it('sin overflows with the signs of sin(a)cosh(b) and cos(a)sinh(b)', () => {
    // cosh(800) and sinh(800) exceed MAX_VALUE; sin(1) > 0 and cos(1) > 0
    const w = new Complex(1, 800).sin();
    expect(w.isInfinite()).toBe(true);
    expect(w.real).toBe(Infinity);
    expect(w.imag).toBe(Infinity);
  });

  it('sin and cos match the real-arithmetic formulas below the overflow threshold', () => {
    const s = new Complex(1, 400).sin();
    expect(close(s.real, Math.sin(1) * Math.cosh(400))).toBe(true);
    expect(close(s.imag, Math.cos(1) * Math.sinh(400))).toBe(true);
    const c = new Complex(1, 400).cos();
    expect(close(c.real, Math.cos(1) * Math.cosh(400))).toBe(true);
    expect(close(c.imag, -Math.sin(1) * Math.sinh(400))).toBe(true);
  });

  it('cos keeps a finite result whose cosh factor alone overflows', () => {
    // cosh(711) > MAX_VALUE, cosh(711)·cos(π/3) = e^705·(e^6/2·cos(π/3)) < MAX_VALUE
    const w = new Complex(Math.PI / 3, 711).cos();
    expect(w.isFinite()).toBe(false); // the imaginary part -sin(π/3)sinh(711) overflows
    expect(close(w.real, Math.exp(705) * ((Math.exp(6) / 2) * Math.cos(Math.PI / 3)), 1e-13)).toBe(
      true,
    );
    expect(w.imag).toBe(-Infinity);
  });

  it('sinh and cosh follow G.6.2.5 and G.6.2.4 on the real axis', () => {
    const sh = new Complex(1000, 0).sinh();
    expect(sh.real).toBe(Infinity);
    expect(Object.is(sh.imag, 0)).toBe(true);
    // ccosh(-1000 + i0) = cosh(1000) + i·sinh(-1000)·(+0) = +Inf - i0
    const ch = new Complex(-1000, 0).cosh();
    expect(ch.real).toBe(Infinity);
    expect(Object.is(ch.imag, -0)).toBe(true);
  });

  it('tan of a large imaginary argument is i, not NaN', () => {
    const w = new Complex(0, 1000).tan();
    expect(Math.abs(w.real)).toBeLessThanOrEqual(1e-15);
    expect(Math.abs(w.imag - 1)).toBeLessThanOrEqual(1e-15);
    const v = new Complex(0.5, -400).tan();
    expect(Math.abs(v.real)).toBeLessThanOrEqual(1e-15);
    expect(v.imag).toBe(-1);
  });

  it('tan matches the closed form just past the asymptotic branch', () => {
    // Re tan = 2 sin(2a)e^(-2|b|) and Im tan = sign(b) for |b| > 20 (G.6.2.6 ctanh asymptote).
    // Reference: tan(a+bi) = (sin 2a + i sinh 2b)/(cos 2a + cosh 2b), cancellation-free at b = 21
    const w = new Complex(0.7, 21).tan();
    const den = Math.cos(1.4) + Math.cosh(42);
    expect(close(w.real, Math.sin(1.4) / den)).toBe(true);
    expect(w.imag).toBe(Math.sinh(42) / den);
  });

  it('tan(z) equals sin(z)/cos(z) to 1e-12 relative for |Re z|, |Im z| <= 20 (property)', async () => {
    const part = fc.double({ min: -20, max: 20, noNaN: true });
    await fc.assert(
      fc.property(part, part, (a, b) => {
        const z = new Complex(a, b);
        const ref = z.sin().divide(z.cos());
        const diff = z.tan().subtract(ref).magnitude;
        expect(diff).toBeLessThanOrEqual(1e-12 * ref.magnitude);
      }),
      { seed: 20261116, numRuns: 1000 },
    );
  });

  it('multiply recovers an infinity instead of NaN (G.5.1)', () => {
    const w = new Complex(Infinity, 0).multiply(new Complex(1, 1));
    expect(w.isInfinite()).toBe(true);
    expect(w.real).toBe(Infinity);
    expect(w.imag).toBe(Infinity);
    // ac - bd = Inf - Inf in the textbook formula; the direction (∞+∞i)(1+i) = ∞·2i
    const v = new Complex(Infinity, Infinity).multiply(new Complex(1, 1));
    expect(v.real).toBe(0);
    expect(v.imag).toBe(Infinity);
    // Inf·0 component: (∞ + 0i)·i = ∞i
    const u = new Complex(Infinity, 0).multiply(Complex.i);
    expect(u.real).toBe(0);
    expect(u.imag).toBe(Infinity);
  });

  it('multiply rescales finite operands whose partial products overflow', () => {
    // (1e300 + 1e300i)^2 = 2e600·i: the real part is exactly zero, the imaginary part overflows
    const z = new Complex(1e300, 1e300);
    const w = z.multiply(z);
    expect(w.real).toBe(0);
    expect(w.imag).toBe(Infinity);
    // (2^1000 + 2^1000 i)(2^30 + (2^30 - 1)i): ac = 2^1030 and bd = 2^1030 - 2^1000 both
    // overflow, yet the real part ac - bd = 2^1000 is finite (every product is exact)
    const p = new Complex(2 ** 1000, 2 ** 1000).multiply(new Complex(2 ** 30, 2 ** 30 - 1));
    expect(p.real).toBe(2 ** 1000);
    expect(p.imag).toBe(Infinity);
  });

  it('multiply keeps a representable part finite when one partial product overflows alone', () => {
    // (2^512 + 2^510 i)^2: ac = 2^1024 overflows on its own (no ∞ - ∞), yet the real part
    // a² - b² = 2^1024 - 2^1020 = 15·2^1020 and the imaginary part 2ab = 2^1023 are both
    // representable (written as 15 * 2 ** 1020 because the literal 2 ** 1024 is already ∞)
    const z = new Complex(2 ** 512, 2 ** 510);
    const w = z.multiply(z);
    expect(w.real).toBe(15 * 2 ** 1020);
    expect(w.imag).toBe(2 ** 1023);
    expect(z.pow(2)).toEqual(w);
  });

  it('rejects infinity times zero as NaN with a RangeError', () => {
    expect(() => new Complex(Infinity, 0).multiply(Complex.zero)).toThrow(RangeError);
    expect(() => new Complex(Infinity, 0).add(new Complex(-Infinity, 0))).toThrow(RangeError);
  });

  it('pow returns the complex infinity when an integer power overflows', () => {
    const w = new Complex(1.5, 1.3).pow(5000);
    expect(w.isInfinite()).toBe(true);
    expect(w).toEqual(Complex.infinity);
    // The reciprocal of an overflowing power is zero; an underflowing one is infinite
    expect(new Complex(1.5, 1.3).pow(-5000).isZero()).toBe(true);
    expect(new Complex(0.5, 0.25).pow(-5000).isInfinite()).toBe(true);
  });

  it('sqrt of an infinity follows G.6.4.2 instead of recursing', () => {
    expect(new Complex(Infinity, 3).sqrt()).toEqual(new Complex(Infinity, 0));
    expect(new Complex(-Infinity, 3).sqrt()).toEqual(new Complex(0, Infinity));
    expect(new Complex(-Infinity, -3).sqrt()).toEqual(new Complex(0, -Infinity));
    expect(new Complex(2, -Infinity).sqrt()).toEqual(new Complex(Infinity, -Infinity));
  });
});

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

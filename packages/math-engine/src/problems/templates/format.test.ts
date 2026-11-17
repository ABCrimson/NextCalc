/**
 * Display formatting helpers: textbook-style terms, reduced fractions,
 * simplified surds and exact quadratic roots.
 */

import { describe, expect, it } from 'vitest';
import { evaluate } from '../../parser';
import {
  fraction,
  fractionTerm,
  paren,
  polynomial,
  power,
  quadraticRoots,
  reduceFraction,
  signedTerm,
  simplifySurd,
  surd,
} from './format';

/** Evaluate a root string this module emits (integer, \frac, \pm, \sqrt) to its values. */
function rootValues(latex: string): number[] {
  const toPlain = (sign: '+' | '-') =>
    latex
      .replaceAll('\\pm', sign)
      .replace(/\\frac\{(.+)\}\{(\d+)\}/, '($1)/($2)')
      .replaceAll(/(\d*)\\sqrt\{(\d+)\}/g, (_m, k: string, m: string) => `${k || 1}*sqrt(${m})`);
  const forms = latex.includes('\\pm') ? [toPlain('+'), toPlain('-')] : [toPlain('+')];
  return forms.map((form) => {
    const result = evaluate(form, { mode: 'approximate' });
    if (!result.success) throw new Error(`cannot evaluate ${form}`);
    return Number(result.value);
  });
}

describe('signedTerm', () => {
  it('prints a subtraction, not "+ -"', () => {
    expect(signedTerm(-5, 'x')).toBe('- 5x');
    expect(signedTerm(-5)).toBe('- 5');
    expect(signedTerm(5, 'x')).toBe('+ 5x');
  });

  it('drops a unit coefficient on a symbol but keeps it on a bare number', () => {
    expect(signedTerm(1, 'x')).toBe('+ x');
    expect(signedTerm(-1, 'x')).toBe('- x');
    expect(signedTerm(1)).toBe('+ 1');
    expect(signedTerm(1, 'x', { leading: true })).toBe('x');
    expect(signedTerm(-1, 'x', { leading: true })).toBe('-x');
    expect(signedTerm(-7, '', { leading: true })).toBe('-7');
  });

  it('omits a zero term', () => {
    expect(signedTerm(0, 'x')).toBe('');
    expect(signedTerm(0, '', { leading: true })).toBe('');
  });

  it('rejects a non-integer coefficient', () => {
    expect(() => signedTerm(0.5, 'x')).toThrow(RangeError);
  });
});

describe('polynomial', () => {
  it('joins terms with textbook signs and drops zero terms', () => {
    expect(
      polynomial([
        [1, 'x'],
        [-5, ''],
      ]),
    ).toBe('x - 5');
    expect(
      polynomial([
        [2, 'x^{2}'],
        [0, 'x'],
        [-1, ''],
      ]),
    ).toBe('2x^{2} - 1');
    expect(
      polynomial([
        [0, 'x'],
        [-3, ''],
      ]),
    ).toBe('-3');
    expect(polynomial([[0, 'x']])).toBe('0');
  });
});

describe('power and paren', () => {
  it('drops the exponent 1 and prints x^0 as empty', () => {
    expect(power('x', 3)).toBe('x^{3}');
    expect(power('x', 1)).toBe('x');
    expect(power('x', 0)).toBe('');
  });

  it('parenthesises negative numbers only', () => {
    expect(paren(-3)).toBe('(-3)');
    expect(paren(3)).toBe('3');
  });
});

describe('fraction', () => {
  it('reduces and normalises the sign', () => {
    expect(fraction(6, -4)).toBe('-\\frac{3}{2}');
    expect(fraction(-6, -4)).toBe('\\frac{3}{2}');
    expect(fraction(7, 3)).toBe('\\frac{7}{3}');
    expect(reduceFraction(6, -4)).toEqual({ numerator: -3, denominator: 2 });
  });

  it('prints an integer when the denominator reduces to 1', () => {
    expect(fraction(8, 4)).toBe('2');
    expect(fraction(-8, 4)).toBe('-2');
    expect(fraction(0, -5)).toBe('0');
  });

  it('rejects a zero denominator', () => {
    expect(() => fraction(1, 0)).toThrow(RangeError);
  });

  it('fractionTerm attaches the coefficient to a symbol', () => {
    expect(fractionTerm(3, 2, 'x^{2}')).toBe('\\frac{3}{2}x^{2}');
    expect(fractionTerm(-4, 2, 'x')).toBe('-2x');
    expect(fractionTerm(2, 2, 'x^{2}')).toBe('x^{2}');
    expect(fractionTerm(0, 2, 'x')).toBe('0');
  });
});

describe('surd', () => {
  it('extracts the largest square factor', () => {
    expect(surd(12)).toBe('2\\sqrt{3}');
    expect(surd(72)).toBe('6\\sqrt{2}');
    expect(surd(61)).toBe('\\sqrt{61}');
    expect(simplifySurd(180)).toEqual({ coefficient: 6, radicand: 5 });
  });

  it('prints an integer for a perfect square', () => {
    expect(surd(25)).toBe('5');
    expect(surd(1)).toBe('1');
    expect(surd(0)).toBe('0');
  });

  it('matches √n numerically with a square-free radicand (n = 1..400)', () => {
    for (let n = 1; n <= 400; n++) {
      const { coefficient, radicand } = simplifySurd(n);
      expect(coefficient * Math.sqrt(radicand)).toBeCloseTo(Math.sqrt(n), 12);
      for (let d = 2; d * d <= radicand; d++) expect(radicand % (d * d)).not.toBe(0);
    }
  });
});

describe('quadraticRoots', () => {
  it('prints irrational roots of 2x^2 + 5x + 1 as (-5 ± √17)/4', () => {
    expect(quadraticRoots(2, 5, 1)).toEqual(['\\frac{-5 \\pm \\sqrt{17}}{4}']);
  });

  it('simplifies by the common gcd: x^2 - 2x - 2 → 1 ± √3', () => {
    // (2 ± √12)/2 = (2 ± 2√3)/2 = 1 ± √3
    expect(quadraticRoots(1, -2, -2)).toEqual(['1 \\pm \\sqrt{3}']);
    expect(quadraticRoots(1, 0, -8)).toEqual(['\\pm 2\\sqrt{2}']);
  });

  it('prints a double root once', () => {
    expect(quadraticRoots(1, -4, 4)).toEqual(['2']);
    expect(quadraticRoots(4, 4, 1)).toEqual(['-\\frac{1}{2}']);
  });

  it('prints rational roots as reduced fractions', () => {
    expect(quadraticRoots(2, -1, -1)).toEqual(['1', '-\\frac{1}{2}']);
    expect(quadraticRoots(1, -5, 6)).toEqual(['3', '2']);
  });

  it('returns no roots for a negative discriminant', () => {
    expect(quadraticRoots(1, 0, 1)).toEqual([]);
  });

  it('agrees with the quadratic formula for every a in 1..5, b, c in -10..10', () => {
    for (let a = 1; a <= 5; a++) {
      for (let b = -10; b <= 10; b++) {
        for (let c = -10; c <= 10; c++) {
          const disc = b * b - 4 * a * c;
          if (disc < 0) continue;
          const expected = [(-b + Math.sqrt(disc)) / (2 * a), (-b - Math.sqrt(disc)) / (2 * a)];
          const got = quadraticRoots(a, b, c).flatMap(rootValues);
          const distinct = disc === 0 ? [expected[0]!] : expected;
          expect(got).toHaveLength(distinct.length);
          for (const [i, value] of got.entries()) expect(value).toBeCloseTo(distinct[i]!, 10);
        }
      }
    }
  });
});

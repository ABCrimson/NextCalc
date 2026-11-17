/**
 * checkGradedAnswer: the inequality and factorization kinds, and the LaTeX
 * the templates display (fractions, surds, ±, relations) read as input.
 */

import { describe, expect, it } from 'vitest';
import type { GradedAnswer } from '../problems/templates/template-engine';
import { checkGradedAnswer, latexToPlain } from './equivalence';

const grade = (answer: string, graded: GradedAnswer) => checkGradedAnswer(answer, graded).correct;

describe('checkGradedAnswer — inequality kind', () => {
  const greater: GradedAnswer = { kind: 'inequality', variable: 'x', op: '>', bound: 3 };

  it('accepts equivalent forms of x > 3', () => {
    for (const answer of ['x > 3', '3 < x', 'x>3.0', 'x > 6/2', 'x \\gt 3']) {
      expect(grade(answer, greater), answer).toBe(true);
    }
  });

  it('rejects the wrong relation, a wrong bound, or no relation', () => {
    for (const answer of [
      'x < 3',
      '3 > x',
      'x >= 3',
      'x > 4',
      'x = 3',
      '3',
      '1 < x < 3',
      'y > 3',
    ]) {
      expect(grade(answer, greater), answer).toBe(false);
    }
  });

  it('reads non-strict relations in ASCII, reversed, Unicode and LaTeX spellings', () => {
    const atMost: GradedAnswer = { kind: 'inequality', variable: 'x', op: '<=', bound: -7 / 3 };
    for (const answer of [
      'x <= -7/3',
      'x =< -7/3',
      '-7/3 >= x',
      'x ≤ -7/3',
      'x \\leq -\\frac{7}{3}',
    ]) {
      expect(grade(answer, atMost), answer).toBe(true);
    }
    expect(grade('x < -7/3', atMost)).toBe(false);
    expect(grade('x <= -2.33', atMost)).toBe(false);
  });

  it('throws on a malformed key instead of grading every answer wrong', () => {
    const malformed = JSON.parse('{"kind":"inequality","variable":"x","op":"!=","bound":1}');
    expect(() => checkGradedAnswer('x > 1', malformed)).toThrow(TypeError);
  });
});

describe('checkGradedAnswer — factorization kind', () => {
  // 360 = 2^3 · 3^2 · 5
  const key: GradedAnswer = {
    kind: 'factorization',
    factors: [
      [2, 3],
      [3, 2],
      [5, 1],
    ],
  };

  it('accepts the prime powers in any order and notation', () => {
    for (const answer of [
      '2^3 * 3^2 * 5',
      '5 * 3^2 * 2^3',
      '2^{3} \\cdot 3^{2} \\cdot 5',
      '2^3 × 3^2 × 5',
      '360 = 2^3 * 3^2 * 5',
      '2*2*2*3*3*5',
    ]) {
      expect(grade(answer, key), answer).toBe(true);
    }
  });

  it('rejects non-prime factors, wrong exponents and plain products', () => {
    for (const answer of [
      '8 * 9 * 5',
      '2^3 * 3 * 5',
      '2^3 * 3^2',
      '2^3 * 3^2 * 5 * 1',
      '360',
      'x',
    ]) {
      expect(grade(answer, key), answer).toBe(false);
    }
  });

  it('grades a prime as its own factorization', () => {
    const prime: GradedAnswer = { kind: 'factorization', factors: [[53, 1]] };
    expect(grade('53', prime)).toBe(true);
    expect(grade('53^2', prime)).toBe(false);
  });
});

describe('displayed LaTeX is gradable input', () => {
  it('latexToPlain rewrites fractions, surds, relations and annotations', () => {
    expect(latexToPlain('\\frac{-5 \\pm \\sqrt{17}}{4}')).toBe('((-5 ±  sqrt(17))/(4))');
    expect(latexToPlain('x^{2}')).toBe('x^(2)');
    expect(latexToPlain('16\\pi \\approx 50.27').trim()).toBe('16pi');
    expect(latexToPlain('47 \\equiv 2 \\pmod{5}')).toBe('47 ≡  2  (mod 5)');
    expect(latexToPlain('x = 3 \\text{ or } x = -1')).toBe('x = 3   or   x = -1');
    expect(latexToPlain('√17 − 1')).toBe('sqrt(17) - 1');
  });

  it('expands ± into both roots', () => {
    const graded: GradedAnswer = {
      kind: 'solutions',
      equation: '2*x^2 + 5*x + 1 = 0',
      variable: 'x',
      values: [(-5 + Math.sqrt(17)) / 4, (-5 - Math.sqrt(17)) / 4],
    };
    expect(grade('x = \\frac{-5 \\pm \\sqrt{17}}{4}', graded)).toBe(true);
    expect(grade('x = (-5 ± √17)/4', graded)).toBe(true);
    expect(grade('x = \\frac{-5 + \\sqrt{17}}{4}', graded)).toBe(false);
  });

  it('reads the right-hand side of a stated number answer', () => {
    expect(grade('\\text{GCD}(12, 18) = 6', { kind: 'number', value: 6 })).toBe(true);
    expect(grade('47 \\equiv 2 \\pmod{5}', { kind: 'number', value: 2 })).toBe(true);
    expect(grade('47 \\equiv 3 \\pmod{5}', { kind: 'number', value: 2 })).toBe(false);
    expect(grade('c = \\sqrt{61} \\approx 7.81', { kind: 'number', value: Math.sqrt(61) })).toBe(
      true,
    );
  });

  it('rejects relations, chained equalities and non-label left sides for a number answer', () => {
    const graded: GradedAnswer = { kind: 'number', value: 5 };
    for (const wrong of ['x <= 5', 'x >= 5', 'x ≥ 5', 'x != 5', '3 = 5', 'x = 4 = 5']) {
      expect(grade(wrong, graded), wrong).toBe(false);
    }
    for (const right of [
      '5',
      'x = 5',
      'GCD(10, 15) = 5',
      '\\text{GCD}(10, 15) = 5',
      '12 \\equiv 5 \\pmod{7}',
    ]) {
      expect(grade(right, graded), right).toBe(true);
    }
  });

  it('accepts factorial expressions for a number answer', () => {
    const graded: GradedAnswer = { kind: 'number', value: 120 };
    for (const right of [
      '120',
      '5!',
      '10!/(3!*7!)',
      String.raw`\frac{10!}{3! \cdot 7!}`,
      'C(10, 3) = 10!/(3!*7!)',
    ]) {
      expect(grade(right, graded), right).toBe(true);
    }
    for (const wrong of ['x != 120', '4!']) {
      expect(grade(wrong, graded), wrong).toBe(false);
    }
  });

  it('reads x(x + 6) as a product of the answer variable', () => {
    const graded: GradedAnswer = { kind: 'expression', expression: 'x^2 + 6*x', variable: 'x' };
    expect(grade('x(x + 6)', graded)).toBe(true);
    expect(grade('x(x + 5)', graded)).toBe(false);
  });
});

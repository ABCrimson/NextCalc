import { getProblemById } from '@nextcalc/math-engine/problems';
import { describe, expect, it } from 'vitest';
import { bankAnswerCandidates, gradeBankProblemAnswer } from './grading';

function bank(id: string) {
  const problem = getProblemById(id);
  if (!problem) throw new Error(`bank problem ${id} missing`);
  return problem;
}

describe('bankAnswerCandidates', () => {
  it('rewrites display notation into parser input', () => {
    expect(bankAnswerCandidates('x³ + x² + C')).toEqual(['x^(3) + x^(2) + C']);
    expect(bankAnswerCandidates('2³ × 3² × 7')).toEqual(['2^(3) * 3^(2) * 7']);
    expect(bankAnswerCandidates('30x(3x² + 1)⁴')).toEqual(['30x*(3x^(2) + 1)^(4)']);
    expect(bankAnswerCandidates('x⁻¹')).toEqual(['x^(-1)']);
    expect(bankAnswerCandidates('75°')).toEqual(['75']);
  });

  it('splits an approximation into separate candidates', () => {
    expect(bankAnswerCandidates('25π ≈ 78.54')).toEqual(['25pi', '78.54']);
  });
});

describe('gradeBankProblemAnswer', () => {
  it.each([
    ['calc-integ-001', 'x^3 + x^2 + C'],
    ['calc-deriv-002', '6x^2 + 2x - 6'],
    ['calc-deriv-003', '30*x*(3x^2+1)^4'],
    ['alg-exp-001', 'x^7'],
    ['numth-prime-001', '504'],
    ['geom-circle-001', '25pi'],
    ['geom-circle-001', '78.54'],
    ['geom-volume-001', '90pi'],
    ['alg-quad-001', '3, 2'],
    ['alg-quad-001', '2,3'],
    ['alg-quad-001', 'x = 2 or x = 3'],
    ['geom-angle-001', '75'],
  ])('accepts the correct ASCII answer for %s: %s', (id, answer) => {
    expect(gradeBankProblemAnswer(answer, bank(id))).toBe(true);
  });

  it.each([
    ['alg-exp-001', 'x^6'],
    ['numth-prime-001', '505'],
    ['alg-quad-001', '2'],
    ['alg-quad-001', '2, 3, 4'],
  ])('rejects the wrong answer for %s: %s', (id, answer) => {
    expect(gradeBankProblemAnswer(answer, bank(id))).toBe(false);
  });
});

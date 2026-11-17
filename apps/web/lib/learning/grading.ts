/**
 * Server-side answer grading shared by the problem and practice actions.
 */

import { checkEquivalence, normalizeAnswerExpression } from '@nextcalc/math-engine/equivalence';
import { type Problem, ProblemType } from '@nextcalc/math-engine/problems';

/**
 * Grade a submitted answer against an expected test-case value.
 * Trimmed case-insensitive equality first, then CAS equivalence so
 * mathematically equivalent forms (e.g. "x=2" vs "2", "(x-2)*(x-3)"
 * vs "x^2-5*x+6", "1/2" vs "0.5") are accepted. The equivalence checker
 * is conservative — it never claims equivalence it cannot support — and
 * unparseable expected values degrade gracefully to exact matching.
 *
 * `allowConstantOfIntegration` opts into stripping a trailing "+ C" / "+ c"
 * from both sides — valid ONLY for indefinite-integral problems. Applied
 * unconditionally, it would silently drop a legitimate trailing "+ c" term
 * from a non-integral expected value (e.g. a perimeter formula "a + b + c")
 * and would forgive a student's spurious "+ C" on a non-integral answer
 * (e.g. a derivative), so callers must gate it on the problem's actual type.
 */
export function answerMatchesExpected(
  answer: string,
  expected: string,
  allowConstantOfIntegration = false,
): boolean {
  if (expected.trim().toLowerCase() === answer.trim().toLowerCase()) {
    return true;
  }
  // checkEquivalence compares constant expressions numerically and variable
  // expressions via symbolic simplification with seeded numeric probing.
  try {
    const normalizedAnswer = normalizeAnswerExpression(answer, allowConstantOfIntegration);
    const normalizedExpected = normalizeAnswerExpression(expected, allowConstantOfIntegration);
    if (normalizedAnswer.length === 0 || normalizedExpected.length === 0) {
      return false;
    }
    return checkEquivalence(normalizedAnswer, normalizedExpected).equivalent;
  } catch {
    return false;
  }
}

/** Topic slug whose problems legitimately carry a constant of integration. */
const INDEFINITE_INTEGRAL_TOPIC = 'indefinite-integrals';

/**
 * Grade an answer against every test case of a stored problem, hidden ones
 * included. Returns `null` when the problem has no test cases: it is not
 * auto-graded, so no answer may be marked correct. The "+ C" strip is enabled
 * only for problems tagged with the indefinite-integrals topic.
 */
export function gradeProblemAnswer(
  answer: string,
  problem: {
    testCases: ReadonlyArray<{ expected: string }>;
    topics: ReadonlyArray<{ topic: { slug: string } }>;
  },
): boolean | null {
  if (problem.testCases.length === 0) return null;
  const isIndefiniteIntegral = problem.topics.some(
    (pt) => pt.topic.slug === INDEFINITE_INTEGRAL_TOPIC,
  );
  return problem.testCases.some((tc) =>
    answerMatchesExpected(answer, tc.expected, isIndefiniteIntegral),
  );
}

/** Static-bank tag carried by indefinite-integral problems. */
const ANTIDERIVATIVE_TAG = 'antiderivative';

const SUPERSCRIPT_DIGITS: Readonly<Record<string, string>> = {
  '⁻': '-',
  '⁰': '0',
  '¹': '1',
  '²': '2',
  '³': '3',
  '⁴': '4',
  '⁵': '5',
  '⁶': '6',
  '⁷': '7',
  '⁸': '8',
  '⁹': '9',
};

/**
 * Turn a static-bank display answer into expressions the parser reads.
 * Superscript runs become `^(digits)`, `π` becomes `pi`, `×` and `·` become
 * `*`, a trailing `°` is dropped, and a digit or letter directly before `(`
 * gets an explicit `*` (the parser reads `30x(…)` as a call). An `≈` splits
 * the text into separate candidates, so `25π ≈ 78.54` accepts either form.
 */
export function bankAnswerCandidates(text: string): string[] {
  const normalized = text
    .replace(
      /[⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+/gu,
      (run) => `^(${[...run].map((c) => SUPERSCRIPT_DIGITS[c]).join('')})`,
    )
    .replaceAll('π', 'pi')
    .replace(/[×·]/gu, '*')
    .replace(/([0-9a-z])\(/giu, '$1*(');
  return normalized
    .split('≈')
    .map((part) => part.trim().replace(/°$/u, '').trim())
    .filter((part) => part.length > 0);
}

/** Parse a student's list answer ("3, 2", "x = 2 or x = 3") into numbers, or `null`. */
function parseNumberList(answer: string): number[] | null {
  const values = answer
    .split(/,|\bor\b/u)
    .map((part) => part.trim().replace(/^[a-z]\s*=\s*/iu, ''))
    .filter((part) => part.length > 0)
    .map(Number);
  return values.length > 0 && values.every(Number.isFinite) ? values : null;
}

/** Unordered set equality of two number lists. */
function sameNumberSet(a: readonly number[], b: readonly number[]): boolean {
  const left = new Set(a);
  const right = new Set(b);
  return left.size === right.size && [...left].every((value) => right.has(value));
}

/**
 * Grade an answer against a static-bank problem's `solution.answer`. Returns
 * `null` for proofs, whose answers are prose and cannot be auto-graded. List
 * answers (e.g. `[2, 3]`) compare as an unordered set of numbers; text answers
 * match when any {@link bankAnswerCandidates} form is equivalent.
 */
export function gradeBankProblemAnswer(
  answer: string,
  problem: Pick<Problem, 'type' | 'tags' | 'solution'>,
): boolean | null {
  if (problem.type === ProblemType.Proof) return null;
  const expected = problem.solution.answer;
  if (Array.isArray(expected)) {
    const submitted = parseNumberList(answer);
    return submitted !== null && sameNumberSet(submitted, expected.map(Number));
  }
  const isAntiderivative = problem.tags.includes(ANTIDERIVATIVE_TAG);
  return bankAnswerCandidates(String(expected)).some((candidate) =>
    answerMatchesExpected(answer, candidate, isAntiderivative),
  );
}

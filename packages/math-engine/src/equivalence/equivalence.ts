/**
 * Expression equivalence checking.
 *
 * `checkEquivalence(student, canonical)` decides whether two expression
 * strings are mathematically equivalent:
 *
 * 1. **Symbolic**: simplify(student − canonical) via the rule-based
 *    simplifier and the CAS — a literal constant `0` proves equivalence.
 * 2. **Numeric probing fallback**: deterministic seeded sampling of the
 *    shared variables; every valid sample must agree within a mixed
 *    absolute/relative tolerance. A single mismatch rejects; probe points
 *    where only one side is defined reject as `domain-mismatch`; too few
 *    valid samples yields `inconclusive` (never a false "equivalent").
 *
 * `checkGradedAnswer(answer, graded)` grades free-form student input
 * against a {@link GradedAnswer} produced by the template engine:
 * multi-solution lists ("x = 2 or x = 3", "2; 3", "no solution"),
 * numeric values (accepting expressions like `1/2` or `16*pi`), labeled
 * assignments ("x = 2, y = 3"), one-variable inequalities ("x > 3",
 * "3 < x"), prime factorizations ("2^3 * 3^2"), and canonical expressions
 * (with `+ C` stripping for indefinite integrals only). Every kind also
 * reads the LaTeX the templates display (`\frac`, `\sqrt`, `\pm`, `\leq`).
 *
 * Determinism: no `Math.random` anywhere — probing uses the seeded RNG,
 * keyed by the input pair by default, so identical inputs always probe
 * identical points.
 */

import { ComputerAlgebraSystem } from '../cas';
import { isPrime } from '../number-theory';
import { evaluate, extractVariables, parse } from '../parser';
import {
  createOperatorNode,
  type ExpressionNode,
  isConstantNode,
  isFunctionNode,
} from '../parser/ast';
import { createSeededRandom } from '../problems/templates/seeded-rng';
import type { GradedAnswer, InequalityOperator } from '../problems/templates/template-engine';
import { simplify } from '../symbolic/simplify';

export type { GradedAnswer };

/** Options for {@link checkEquivalence}. */
export interface EquivalenceOptions {
  /** Probe-point seed. Defaults to `${student}|${canonical}` (deterministic). */
  seed?: string;
  /** Number of probe points (default 24). */
  samples?: number;
  /** Sampling domain for probe points (default [-5, 5]). */
  domain?: readonly [number, number];
  /** Mixed abs/rel tolerance: |a−b| ≤ tol·max(1,|a|,|b|) (default 1e-9). */
  tolerance?: number;
}

/** Why an equivalence verdict was reached. */
export type EquivalenceReason =
  | 'parse-error'
  | 'simplified-to-zero'
  | 'numeric-agreement'
  | 'counterexample'
  | 'domain-mismatch'
  | 'inconclusive';

/** Result of {@link checkEquivalence}. */
export interface EquivalenceResult {
  equivalent: boolean;
  method: 'symbolic' | 'numeric';
  /** Fraction of probe points that evaluated cleanly (1 for symbolic). */
  confidence: number;
  reason?: EquivalenceReason;
}

/** Result of {@link checkGradedAnswer}. */
export interface GradedCheckResult {
  correct: boolean;
  method: 'symbolic' | 'numeric';
}

const MIN_VALID_SAMPLES = 8;
const DEFAULT_SAMPLES = 24;
const DEFAULT_TOLERANCE = 1e-9;
const SOLUTION_TOLERANCE = 1e-6;
const SINGULARITY_CUTOFF = 1e12;
/**
 * Probe points where exactly one side evaluates cleanly that it takes to
 * reject as `domain-mismatch`. Two, not one, so a single probe landing
 * next to a pole (one side just over {@link SINGULARITY_CUTOFF}, the other
 * just under) cannot flip a verdict on its own.
 */
const MIN_ONE_SIDED_SAMPLES = 2;

/** Mixed absolute/relative comparison: |a−b| ≤ tol·max(1, |a|, |b|). */
function approxEqual(a: number, b: number, tolerance: number): boolean {
  return Math.abs(a - b) <= tolerance * Math.max(1, Math.abs(a), Math.abs(b));
}

/** True when a node is the literal constant 0 (number or bigint). */
function isZeroConstant(node: ExpressionNode): boolean {
  if (!isConstantNode(node)) return false;
  if (typeof node.value === 'number') return node.value === 0;
  if (typeof node.value === 'bigint') return node.value === 0n;
  return false;
}

/** Step functions whose agreement on a finite sample set proves nothing about
 * agreement elsewhere — a numeric-agreement verdict must never rest on them. */
const NON_ANALYTIC_FUNCTIONS = new Set(['floor', 'ceil', 'round']);

/** True when the AST contains a floor/ceil/round call anywhere. */
function containsNonAnalyticFunction(node: ExpressionNode): boolean {
  if (isFunctionNode(node) && NON_ANALYTIC_FUNCTIONS.has(node.fn)) return true;
  return (node.args ?? []).some((arg) => containsNonAnalyticFunction(arg));
}

/**
 * Evaluate an AST to a finite number, or null when evaluation fails,
 * produces a non-finite value, or exceeds the singularity cutoff.
 */
function evalNumber(ast: ExpressionNode, variables: Record<string, number>): number | null {
  const result = evaluate(ast, { variables, mode: 'approximate' });
  if (!result.success) return null;
  const value = typeof result.value === 'bigint' ? Number(result.value) : result.value;
  if (typeof value !== 'number') return null;
  if (!Number.isFinite(value) || Math.abs(value) > SINGULARITY_CUTOFF) return null;
  return value;
}

/** Evaluate a constant (variable-free) expression string to a number. */
function evalConstant(expression: string): number | null {
  try {
    const ast = parse(expression);
    if (extractVariables(ast).size > 0) return null;
    return evalNumber(ast, {});
  } catch {
    return null;
  }
}

/**
 * Strip a leading assignment prefix such as `x =`, `y =`, `f(x) =`,
 * or `f'(x) =` from a student answer.
 */
function stripLeadingAssignment(input: string): string {
  return input.replace(
    /^\s*[A-Za-z][A-Za-z0-9_]*'*\s*(?:\(\s*[A-Za-z][A-Za-z0-9_]*\s*\))?\s*=\s*/,
    '',
  );
}

/** Strip a trailing constant of integration (`+ C` / `+c`). */
function stripConstantOfIntegration(input: string): string {
  return input.replace(/\s*\+\s*[Cc]\s*$/, '');
}

/**
 * Check whether two expression strings are mathematically equivalent.
 *
 * The check is conservative: it only returns `equivalent: true` when it
 * can support the claim symbolically (difference simplifies to the
 * literal constant 0) or numerically (≥ {@link MIN_VALID_SAMPLES} clean
 * probe points, all within tolerance, zero mismatches, and fewer than
 * {@link MIN_ONE_SIDED_SAMPLES} points where only one side is defined).
 */
export function checkEquivalence(
  student: string,
  canonical: string,
  options: EquivalenceOptions = {},
): EquivalenceResult {
  let studentAst: ExpressionNode;
  let canonicalAst: ExpressionNode;
  try {
    studentAst = parse(student);
    canonicalAst = parse(canonical);
  } catch {
    return { equivalent: false, method: 'symbolic', confidence: 1, reason: 'parse-error' };
  }

  // ── 1. Symbolic: simplify(student − canonical) must be literally 0 ──
  try {
    const diff = createOperatorNode('-', 'subtract', [studentAst, canonicalAst]);
    const simplified = simplify(diff);
    if (isZeroConstant(simplified)) {
      return { equivalent: true, method: 'symbolic', confidence: 1, reason: 'simplified-to-zero' };
    }
    const casSimplified = new ComputerAlgebraSystem().simplify(simplified).expression;
    if (isZeroConstant(casSimplified)) {
      return { equivalent: true, method: 'symbolic', confidence: 1, reason: 'simplified-to-zero' };
    }
  } catch {
    // Symbolic machinery failed on this shape — fall through to probing.
  }

  // ── 2. Numeric probing fallback (deterministic, seeded) ──
  const tolerance = options.tolerance ?? DEFAULT_TOLERANCE;
  const variableNames = [
    ...new Set([...extractVariables(studentAst), ...extractVariables(canonicalAst)]),
  ];

  if (variableNames.length === 0) {
    // Constant expressions: a single evaluation decides.
    const a = evalNumber(studentAst, {});
    const b = evalNumber(canonicalAst, {});
    if (a === null || b === null) {
      return { equivalent: false, method: 'numeric', confidence: 0, reason: 'inconclusive' };
    }
    const equal = approxEqual(a, b, tolerance);
    return {
      equivalent: equal,
      method: 'numeric',
      confidence: 1,
      reason: equal ? 'numeric-agreement' : 'counterexample',
    };
  }

  const samples = options.samples ?? DEFAULT_SAMPLES;
  const [lo, hi] = options.domain ?? ([-5, 5] as const);
  const rng = createSeededRandom(options.seed ?? `${student}|${canonical}`);
  // Reserve a few trailing samples for the positive domain (0.1, 3] so
  // sqrt/log expressions still collect enough valid points.
  const positiveSamples = Math.min(6, Math.max(1, Math.floor(samples / 4)));

  let valid = 0;
  let oneSided = 0;
  let studentClean = 0;
  let canonicalClean = 0;
  for (let i = 0; i < samples; i++) {
    const usePositiveDomain = i >= samples - positiveSamples;
    const variables: Record<string, number> = {};
    for (const name of variableNames) {
      variables[name] = usePositiveDomain ? 0.1 + rng() * 2.9 : lo + rng() * (hi - lo);
    }

    const a = evalNumber(studentAst, variables);
    const b = evalNumber(canonicalAst, variables);
    if (a !== null) studentClean++;
    if (b !== null) canonicalClean++;
    if (a === null && b === null) continue; // shared singularity or domain gap — skip point
    if (a === null || b === null) {
      // Defined on one side only: the two expressions have different domains.
      oneSided++;
      continue;
    }

    valid++;
    if (!approxEqual(a, b, tolerance)) {
      return {
        equivalent: false,
        method: 'numeric',
        confidence: valid / samples,
        reason: 'counterexample',
      };
    }
  }

  // A side that never evaluates (e.g. an identifier the evaluator does not
  // bind) is no evidence about its domain — that case falls through to the
  // inconclusive return below.
  if (oneSided >= MIN_ONE_SIDED_SAMPLES && studentClean > 0 && canonicalClean > 0) {
    return {
      equivalent: false,
      method: 'numeric',
      confidence: valid / samples,
      reason: 'domain-mismatch',
    };
  }

  if (valid < MIN_VALID_SAMPLES) {
    return {
      equivalent: false,
      method: 'numeric',
      confidence: valid / samples,
      reason: 'inconclusive',
    };
  }

  // floor/ceil/round introduce discontinuities that a finite sample set
  // cannot rule out between probe points — agreement on the samples is
  // not evidence of agreement everywhere, so refuse to claim equivalence.
  if (containsNonAnalyticFunction(studentAst) || containsNonAnalyticFunction(canonicalAst)) {
    return {
      equivalent: false,
      method: 'numeric',
      confidence: valid / samples,
      reason: 'inconclusive',
    };
  }

  return {
    equivalent: true,
    method: 'numeric',
    confidence: valid / samples,
    reason: 'numeric-agreement',
  };
}

/** LaTeX commands that take one brace group and map to a plain function call. */
const LATEX_FUNCTIONS: Readonly<Record<string, string>> = { sqrt: 'sqrt' };

/** LaTeX commands rewritten to plain text (relations, operators, constants, spacing). */
const LATEX_SYMBOLS: Readonly<Record<string, string>> = {
  cdot: '*',
  times: '*',
  pi: 'pi',
  pm: '±',
  leq: '<=',
  le: '<=',
  geq: '>=',
  ge: '>=',
  lt: '<',
  gt: '>',
  equiv: '≡',
  left: '',
  right: '',
};

/**
 * Read the brace group that starts at `input[start]` (which must be `{`).
 * Returns the group's inner text and the index just past its closing `}`,
 * or null when the braces do not balance.
 */
function readBraceGroup(input: string, start: number): { inner: string; end: number } | null {
  if (input[start] !== '{') return null;
  let depth = 0;
  for (let i = start; i < input.length; i++) {
    if (input[i] === '{') depth++;
    else if (input[i] === '}') {
      depth--;
      if (depth === 0) return { inner: input.slice(start + 1, i), end: i + 1 };
    }
  }
  return null;
}

/**
 * Rewrite the LaTeX a template displays (and a student may paste) into the
 * plain syntax the parser reads: `\frac{a}{b}` → `((a)/(b))`, `\sqrt{n}` →
 * `sqrt(n)`, `\cdot`/`\times` → `*`, `\pi` → `pi`, `\leq`/`\geq` → `<=`/`>=`,
 * `\pm` → `±`, `\text{or}` → `or`, `\pmod{m}` → `(mod m)`, an
 * `\approx 7.81` annotation dropped, other braces → parentheses. Unicode
 * `−`, `×`, `·`, `≤`, `≥`, `≈` and `√n` are normalised the same way.
 */
export function latexToPlain(input: string): string {
  let out = '';
  let i = 0;
  while (i < input.length) {
    const ch = input[i];
    if (ch === '\\') {
      const command = /^\\([A-Za-z]+|.)/.exec(input.slice(i));
      const name = command?.[1] ?? '';
      i += 1 + name.length;
      if (name === 'frac' || name === 'dfrac' || name === 'tfrac') {
        const numerator = readBraceGroup(input, i);
        const denominator = numerator ? readBraceGroup(input, numerator.end) : null;
        if (numerator && denominator) {
          out += `((${latexToPlain(numerator.inner)})/(${latexToPlain(denominator.inner)}))`;
          i = denominator.end;
          continue;
        }
      } else if (name in LATEX_FUNCTIONS) {
        const group = readBraceGroup(input, i);
        if (group) {
          out += `${LATEX_FUNCTIONS[name]}(${latexToPlain(group.inner)})`;
          i = group.end;
          continue;
        }
      } else if (name === 'text' || name === 'mathrm' || name === 'operatorname') {
        const group = readBraceGroup(input, i);
        if (group) {
          out += ` ${group.inner} `;
          i = group.end;
          continue;
        }
      } else if (name === 'pmod') {
        const group = readBraceGroup(input, i);
        if (group) {
          out += ` (mod ${latexToPlain(group.inner)})`;
          i = group.end;
          continue;
        }
      } else if (name === 'approx') {
        out += '≈';
        continue;
      } else if (name in LATEX_SYMBOLS) {
        // A trailing space keeps `\pi r` or `\cdot3` from fusing with the next token
        out += `${LATEX_SYMBOLS[name]} `;
        continue;
      } else if (name === ',' || name === ';' || name === '!' || name === ' ') {
        out += ' ';
        continue;
      }
      // Unknown command: keep its name so the parser can still read e.g. \sin
      out += name;
      continue;
    }
    out += ch === '{' ? '(' : ch === '}' ? ')' : ch;
    i++;
  }
  return out
    .replaceAll('−', '-')
    .replaceAll(/[×·]/g, '*')
    .replaceAll('≤', '<=')
    .replaceAll('≥', '>=')
    .replaceAll(/√\s*(\d+(?:\.\d+)?)/g, 'sqrt($1)')
    .replaceAll(/≈\s*-?[\d.]+/g, '');
}

/**
 * Split a solution-list fragment containing `±` into its `+` and `-` forms
 * (`(5 ± sqrt(17))/4` → two fragments); other fragments pass through.
 */
function expandPlusMinus(fragment: string): string[] {
  return fragment.includes('±')
    ? [fragment.replaceAll('±', '+'), fragment.replaceAll('±', '-')]
    : [fragment];
}

/**
 * Parse a student's multi-solution answer into numeric values.
 * Accepts "x = 2 or x = 3", "x=2, x=-3", "2; 3", "2, 3", "1/2",
 * "sqrt(2)", LaTeX such as `x = \frac{-5 \pm \sqrt{17}}{4}` — each
 * fragment must evaluate to a variable-free number; a `±` fragment
 * yields both roots. Returns null when any fragment fails to evaluate.
 */
function parseSolutionList(input: string): number[] | null {
  const fragments = latexToPlain(input)
    .split(/\bor\b|\band\b|[,;]/i)
    .map((fragment) => stripLeadingAssignment(fragment.trim()))
    .filter((fragment) => fragment.length > 0)
    .flatMap(expandPlusMinus);

  if (fragments.length === 0) return null;

  const values: number[] = [];
  for (const fragment of fragments) {
    const value = evalConstant(fragment);
    if (value === null) return null;
    values.push(value);
  }
  return values;
}

/** A label an answer may carry before its `=`: `x`, `f'`, `GCD(10, 15)`. */
const ANSWER_LABEL = /^\s*[A-Za-z][A-Za-z0-9_]*'*\s*(?:\([^()=<>]*\))?\s*$/;

/**
 * The value part of a single-number answer, or `null` when the text is not a
 * plain value statement. A bare value, `label = value` (`x = 5`,
 * `GCD(12, 18) = 6`) and `a ≡ value (mod m)` all yield their value, with a
 * trailing `(mod m)` dropped. Relations (`<`, `>`, `≠`, `!=`), chained `=`,
 * and a left-hand side that is not a label (`3 = 5`) yield `null`.
 */
function numberPart(input: string): string | null {
  const plain = latexToPlain(input);
  if (/[<>≠]|!=/.test(plain)) return null;
  const congruence = plain.split('≡');
  if (congruence.length > 2) return null;
  let value = congruence.at(-1) ?? '';
  if (congruence.length === 1) {
    const sides = plain.split('=');
    if (sides.length > 2) return null;
    if (sides.length === 2) {
      if (!ANSWER_LABEL.test(sides[0] ?? '')) return null;
      value = sides[1] ?? '';
    }
  }
  return value.replace(/\(\s*mod\s+[^)]*\)\s*$/i, '').trim();
}

/** Mirror image of a relation, for `bound op variable` → `variable op' bound`. */
const MIRRORED: Readonly<Record<InequalityOperator, InequalityOperator>> = {
  '<': '>',
  '<=': '>=',
  '>': '<',
  '>=': '<=',
};

/** Relational tokens a student may type, including the reversed `=<` / `=>`. */
const INEQUALITY_TOKENS: ReadonlyMap<string, InequalityOperator> = new Map([
  ['<', '<'],
  ['<=', '<='],
  ['=<', '<='],
  ['>', '>'],
  ['>=', '>='],
  ['=>', '>='],
]);

/**
 * Parse a one-variable inequality `x > 3`, `3 < x`, `x>3.0`, `x \geq 7/3`
 * into `variable op bound` form. Exactly one relational operator; one side
 * must be the variable alone, the other a variable-free number.
 */
function parseInequality(
  input: string,
  variable: string,
): { op: InequalityOperator; bound: number } | null {
  const parts = latexToPlain(input).split(/(<=|=<|>=|=>|<|>)/);
  if (parts.length !== 3) return null;
  const [left = '', token = '', right = ''] = parts.map((part) => part.trim());
  const op = INEQUALITY_TOKENS.get(token);
  if (op === undefined) return null;
  if (left === variable) {
    const bound = evalConstant(right);
    return bound === null ? null : { op, bound };
  }
  if (right === variable) {
    const bound = evalConstant(left);
    return bound === null ? null : { op: MIRRORED[op], bound };
  }
  return null;
}

/**
 * Parse a product of prime powers (`2^3 * 3^2 * 5`, `5 × 2^{3}`,
 * `360 = 2^3 \cdot 3^2 \cdot 5`) into prime → exponent, in any order; a
 * repeated prime (`2 * 2 * 3`) adds its exponents. Text up to the last `=`
 * is ignored. Returns null when a factor is not a prime power, so `4 * 9`
 * for 36 is rejected.
 */
function parseFactorization(input: string): Map<number, number> | null {
  const plain = latexToPlain(input);
  const product = plain.slice(plain.lastIndexOf('=') + 1).trim();
  if (product.length === 0) return null;
  const factors = new Map<number, number>();
  for (const factor of product.split('*')) {
    const match = /^\(?\s*(\d+)\s*\)?(?:\s*\^\s*\(?\s*(\d+)\s*\)?)?$/.exec(factor.trim());
    if (!match?.[1]) return null;
    const prime = Number(match[1]);
    const exponent = match[2] === undefined ? 1 : Number(match[2]);
    if (!isPrime(prime) || exponent < 1) return null;
    factors.set(prime, (factors.get(prime) ?? 0) + exponent);
  }
  return factors;
}

/**
 * Read `x(x + 6)` as the product `x*(x + 6)`: the parser takes an
 * identifier before `(` as a function call, but the answer's own variable
 * is never a function. Other identifiers (`sin(`, `f(`) are left alone.
 */
function multiplyVariableBeforeParen(input: string, variable: string | undefined): string {
  if (variable === undefined || !/^[A-Za-z]$/.test(variable)) return input;
  return input.replaceAll(new RegExp(`(?<![A-Za-z0-9_])${variable}\\s*\\(`, 'g'), `${variable}*(`);
}

/** "no solution", "no real solutions", "none", "{}", "∅" (optionally "x = ∅"). */
const NO_SOLUTION_PATTERN = /^(?:no\s+(?:real\s+)?solutions?|none|\{\s*\}|∅|empty\s+set)$/i;

/** True when the student states that the equation has no solution. */
function isNoSolutionAnswer(input: string): boolean {
  return NO_SOLUTION_PATTERN.test(stripLeadingAssignment(input.trim()).trim());
}

/** Deduplicate numeric values within tolerance (order-preserving). */
function dedupe(values: ReadonlyArray<number>, tolerance: number): number[] {
  const out: number[] = [];
  for (const value of values) {
    if (!out.some((existing) => approxEqual(existing, value, tolerance))) {
      out.push(value);
    }
  }
  return out;
}

/** Order-insensitive multiset match within tolerance. */
function multisetMatch(
  a: ReadonlyArray<number>,
  b: ReadonlyArray<number>,
  tolerance: number,
): boolean {
  if (a.length !== b.length) return false;
  const remaining = [...b];
  for (const value of a) {
    const index = remaining.findIndex((candidate) => approxEqual(candidate, value, tolerance));
    if (index === -1) return false;
    remaining.splice(index, 1);
  }
  return true;
}

/**
 * Grade a free-form student answer against a machine-gradable answer.
 *
 * - `solutions`: order-insensitive root matching with 1e-6 tolerance.
 *   The distinct roots must match exactly; they may be listed once each
 *   or with the key's multiplicities. An empty key (no real solution)
 *   matches "no solution", "none", "{}" or "∅".
 * - `number`: single value; expression input (`1/2`, `16*pi`) accepted;
 *   the right-hand side of a stated equation (`GCD(12, 18) = 6`) is read.
 * - `inequality`: `x > 3`, `3 < x`, `x>3.0` are the same answer; the
 *   relation and the bound (1e-6 tolerance) must both match.
 * - `factorization`: prime powers in any order; non-prime factors fail.
 * - `assignments`: labeled ("x = 2, y = 3", any order) or unlabeled
 *   ordered ("2, 3") variable values — swapped labeled values fail.
 * - `expression`: rewrites LaTeX ({@link latexToPlain}), strips
 *   assignment prefixes (and a trailing `+ C` when
 *   `allowConstantOfIntegration` is set), then delegates to
 *   {@link checkEquivalence}.
 *
 * Throws a `TypeError` for a `kind` this function does not handle, and for
 * a malformed `inequality` or `factorization` key.
 */
export function checkGradedAnswer(studentAnswer: string, graded: GradedAnswer): GradedCheckResult {
  switch (graded.kind) {
    case 'solutions': {
      if (graded.values.length === 0) {
        return { correct: isNoSolutionAnswer(studentAnswer), method: 'numeric' };
      }
      const values = parseSolutionList(studentAnswer);
      if (!values) return { correct: false, method: 'numeric' };
      const dedupedGraded = dedupe(graded.values, SOLUTION_TOLERANCE);
      const dedupedStudent = dedupe(values, SOLUTION_TOLERANCE);
      const setsMatch = multisetMatch(dedupedStudent, dedupedGraded, SOLUTION_TOLERANCE);
      // Accepted listings: each distinct root once, the key's multiset
      // (a repeated root stated with its multiplicity), or — when the key
      // has a single distinct root, whose multiplicity the solver may not
      // report — that root repeated. Any other repetition pads the answer
      // (e.g. "-1, -1, -0.5" for two simple roots) and is rejected.
      const countOk =
        values.length === dedupedGraded.length ||
        multisetMatch(values, graded.values, SOLUTION_TOLERANCE) ||
        dedupedGraded.length === 1;
      return { correct: setsMatch && countOk, method: 'numeric' };
    }

    case 'number': {
      const part = numberPart(studentAnswer);
      const value = part === null ? null : evalConstant(part);
      if (value === null) return { correct: false, method: 'numeric' };
      const tolerance = graded.tolerance ?? SOLUTION_TOLERANCE;
      return { correct: approxEqual(value, graded.value, tolerance), method: 'numeric' };
    }

    case 'inequality': {
      // A graded answer can arrive deserialized; a malformed key must fail
      // loudly rather than grade every answer wrong.
      if (!Object.hasOwn(MIRRORED, graded.op) || !Number.isFinite(graded.bound)) {
        throw new TypeError(
          `checkGradedAnswer: malformed inequality answer ${JSON.stringify(graded)}`,
        );
      }
      const relation = parseInequality(studentAnswer, graded.variable);
      const correct =
        relation !== null &&
        relation.op === graded.op &&
        approxEqual(relation.bound, graded.bound, SOLUTION_TOLERANCE);
      return { correct, method: 'numeric' };
    }

    case 'factorization': {
      if (!Array.isArray(graded.factors)) {
        throw new TypeError(
          `checkGradedAnswer: malformed factorization answer ${JSON.stringify(graded)}`,
        );
      }
      const factors = parseFactorization(studentAnswer);
      if (!factors) return { correct: false, method: 'symbolic' };
      const expected = new Map(graded.factors.map(([p, e]) => [p, e] as const));
      const correct =
        factors.size === expected.size &&
        [...factors].every(([prime, exponent]) => expected.get(prime) === exponent);
      return { correct, method: 'symbolic' };
    }

    case 'assignments': {
      const parts = latexToPlain(studentAnswer)
        .split(/\band\b|[,;]/i)
        .map((part) => part.trim())
        .filter((part) => part.length > 0);
      if (parts.length !== graded.variables.length) {
        return { correct: false, method: 'numeric' };
      }

      const labeled = parts.every((part) => /^[A-Za-z][A-Za-z0-9_]*\s*=/.test(part));
      if (labeled) {
        const assignments = new Map<string, number>();
        for (const part of parts) {
          const match = /^([A-Za-z][A-Za-z0-9_]*)\s*=\s*(.+)$/.exec(part);
          if (!match || match[1] === undefined || match[2] === undefined) {
            return { correct: false, method: 'numeric' };
          }
          const value = evalConstant(match[2]);
          if (value === null || assignments.has(match[1])) {
            return { correct: false, method: 'numeric' };
          }
          assignments.set(match[1], value);
        }
        const correct = graded.variables.every((name, i) => {
          const got = assignments.get(name);
          const expected = graded.values[i];
          return (
            got !== undefined &&
            expected !== undefined &&
            approxEqual(got, expected, SOLUTION_TOLERANCE)
          );
        });
        return { correct, method: 'numeric' };
      }

      // Unlabeled: ordered interpretation in declared variable order.
      const values = parts.map((part) => evalConstant(part));
      const correct =
        values.every((value): value is number => value !== null) &&
        values.every((value, i) => {
          const expected = graded.values[i];
          return expected !== undefined && approxEqual(value, expected, SOLUTION_TOLERANCE);
        });
      return { correct, method: 'numeric' };
    }

    case 'expression': {
      const normalized = normalizeAnswerExpression(
        latexToPlain(studentAnswer),
        graded.allowConstantOfIntegration ?? false,
      );
      if (normalized.length === 0) return { correct: false, method: 'symbolic' };
      const result = checkEquivalence(
        multiplyVariableBeforeParen(normalized, graded.variable),
        graded.expression,
      );
      return { correct: result.equivalent, method: result.method };
    }

    default: {
      const unhandled: never = graded;
      throw new TypeError(
        `checkGradedAnswer: unhandled graded answer kind ${JSON.stringify((unhandled as { kind?: unknown }).kind)}`,
      );
    }
  }
}

/**
 * Normalize a free-form answer for expression comparison: trims and
 * strips a leading assignment prefix. The trailing `+ C` constant of
 * integration is stripped only when `allowConstantOfIntegration` is
 * true — that strip is only valid for indefinite-integral problems;
 * applying it unconditionally would (a) silently drop a legitimate
 * trailing "+ c" term from a non-integral canonical answer (e.g. a
 * perimeter formula "a + b + c"), and (b) forgive a student's spurious
 * "+ C" on a non-integral answer (e.g. a derivative). Callers must pass
 * a problem-type signal to opt in.
 */
export function normalizeAnswerExpression(
  input: string,
  allowConstantOfIntegration = false,
): string {
  const stripped = stripLeadingAssignment(input.trim());
  return (allowConstantOfIntegration ? stripConstantOfIntegration(stripped) : stripped).trim();
}

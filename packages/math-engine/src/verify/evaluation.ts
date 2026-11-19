/**
 * verifyEvaluation (spec 3.6.2, 3.7): a receipt for the value a variable-free expression evaluates
 * to. Three checks discharge `value.equals`: exact rational arithmetic and the special-angle table
 * (exact), and an outward-rounded interval evaluation (numeric). A check fails only through an exact
 * contradiction, a structural fact (tan at an odd multiple of 90 degrees) or an interval that
 * excludes the claim (C1). Nothing here throws: unreadable input, a relation, a free variable, an AST
 * over the entry cap and a bad tolerance give a receipt whose checks are skipped, and so does an
 * expression with a literal the float cannot hold, every check skipped `unsupported` (ruling 111).
 */
import type { ExpressionNode } from '../parser/ast';
import {
  isConstantNode,
  isFunctionNode,
  isOperatorNode,
  isRelationalNode,
  isSymbolNode,
  isUnaryOperatorNode,
} from '../parser/ast';
import { extractVariables, parse } from '../parser/parser';
import {
  inexactLiteralsReceipt,
  isValidTolerance,
  literalsAreExact,
  startVerifierBudget,
  toleranceOf,
  toleranceParam,
} from './entry';
import { formatAst, formatNumber, formatRational } from './format';
import { containsFunction, evalInterval, type Interval } from './interp';
import { type CheckSpec, failed, passed, reemitAfterBudget, skipped } from './outcome';
import { nodeCountExceeds } from './poly';
import { deriveSeed } from './probe';
import { div, evalRational, type Rational, rat, toNumber } from './rational';
import { baseAssumptions, toAssumptions } from './scope';
import type {
  AngleUnit,
  CheckOutcome,
  ObligationId,
  Receipt,
  SkipReason,
  VerifyOptions,
} from './types';
import { combineVerdict } from './verdict';

const OBLIGATIONS: readonly ObligationId[] = ['value.equals'];

const EXACT_RATIONAL: CheckSpec = {
  id: 'value.exactRational',
  obligations: OBLIGATIONS,
  strength: 'exact',
};
const SPECIAL_ANGLE: CheckSpec = {
  id: 'value.specialAngle',
  obligations: OBLIGATIONS,
  strength: 'exact',
};
const DUAL_EVALUATION: CheckSpec = {
  id: 'value.dualEvaluation',
  obligations: OBLIGATIONS,
  strength: 'numeric',
};

/** The entry cap on the expression (the polyFromAst node cap, as verifyRoots uses it). */
const MAX_NODES = 1024;

/** The largest integer exponent value.exactRational reads (spec 3.6.2; the evalRational cap). */
const MAX_EXACT_EXPONENT = 64n;

/** The literal a value check writes for a value the expression does not have (web `UNDEFINED_ACTUAL`). */
const UNDEFINED = 'undefined';

/** The engine's erf is the 1.5e-7 approximation: no value check reads an AST that calls it (3.8). */
const ERF: ReadonlySet<string> = new Set(['erf']);

/**
 * The largest angle, in radians, the special-angle table is read for. Its tolerance
 * 4·EPSILON·max(1, abs(θ)) is 4.4e-10 here and grows with θ; past it a pass would admit claims
 * that no float evaluation explains (sin(10^20) in degrees would pass any claim within 1.5e3).
 */
const MAX_SPECIAL_ANGLE = 1e6;

const absBig = (n: bigint): bigint => (n < 0n ? -n : n);

/**
 * Rational arithmetic only (spec 3.6.2): numeric literals, + - * /, unary minus and plus, and `^`
 * with an integer exponent of absolute value at most 64; no function, no symbol (so no pi or e),
 * no `%`.
 */
function isRationalArithmetic(ast: ExpressionNode): boolean {
  if (isConstantNode(ast)) return typeof ast.value === 'number' || typeof ast.value === 'bigint';
  if (isUnaryOperatorNode(ast)) return isRationalArithmetic(ast.args[0]);
  if (!isOperatorNode(ast)) return false;
  const [left, right] = ast.args;
  if (ast.op === '%') return false;
  if (ast.op !== '^') return isRationalArithmetic(left) && isRationalArithmetic(right);
  if (!isRationalArithmetic(right) || !isRationalArithmetic(left)) return false;
  const e = evalRational(right, {});
  return e !== null && e.d === 1n && absBig(e.n) <= MAX_EXACT_EXPONENT;
}

/** The longest exact decimal the value display shows beside `=` (ruling 117). */
const MAX_EXACT_DECIMAL = 40;

/**
 * Ruling 117: the exact decimal expansion of q in BigInt arithmetic (`0.125`, `-0.125`, an integer's
 * digits), or null when it does not terminate or is longer than MAX_EXACT_DECIMAL characters. q is
 * reduced, so it terminates exactly when its denominator is 2^a·5^b, and then q·10^max(a, b) is an
 * integer.
 */
function exactDecimal(q: Rational): string | null {
  let rest = q.d;
  let twos = 0;
  let fives = 0;
  while (rest % 2n === 0n) {
    rest /= 2n;
    twos += 1;
  }
  while (rest % 5n === 0n) {
    rest /= 5n;
    fives += 1;
  }
  if (rest !== 1n) return null;
  const places = Math.max(twos, fives);
  const digits = ((absBig(q.n) * 10n ** BigInt(places)) / q.d).toString().padStart(places + 1, '0');
  const unsigned = places === 0 ? digits : `${digits.slice(0, -places)}.${digits.slice(-places)}`;
  const text = q.n < 0n ? `-${unsigned}` : unsigned;
  return text.length <= MAX_EXACT_DECIMAL ? text : null;
}

/**
 * The fraction and its decimal for a param or witness (ruling 120): `=` before the exact decimal
 * (`7/2 = 3.5`, `1/10000000000 = 0.0000000001`), `≈` before a float within 1 ulp of q
 * (`toNumber`, `verify/rational.ts:89`) when the decimal repeats or is longer than
 * MAX_EXACT_DECIMAL (`1/3 ≈ 0.3333333333333333`); an integer is written once (`1`).
 */
function exactText(q: Rational): string {
  if (q.d === 1n) return formatRational(q);
  const decimal = exactDecimal(q);
  return decimal === null
    ? `${formatRational(q)} ≈ ${formatNumber(toNumber(q))}`
    : `${formatRational(q)} = ${decimal}`;
}

const contains = (i: Interval, x: number): boolean => x >= i.lo && x <= i.hi;

/** The rational value of `ast` when value.exactRational applies and evalRational folds it. */
function rationalValue(ast: ExpressionNode): Rational | null {
  return isRationalArithmetic(ast) ? evalRational(ast, {}) : null;
}

function exactRationalCheck(
  ast: ExpressionNode,
  claimed: number,
  enclosure: Interval,
): CheckOutcome {
  if (!isRationalArithmetic(ast)) return skipped(EXACT_RATIONAL, {}, 'unsupported');
  const q = evalRational(ast, {});
  if (q === null) {
    // evalRational has one null for a division by zero and for a fold over its size cap. A division
    // by zero leaves the enclosure unbounded (1/[0, 0] is the whole line); a size cap does not.
    const bounded = Number.isFinite(enclosure.lo) && Number.isFinite(enclosure.hi);
    return skipped(EXACT_RATIONAL, {}, bounded ? 'too-large' : 'unsupported');
  }
  const exact = exactText(q);
  // The enclosure holds q and every correctly rounded float evaluation of this tree, so a finite
  // claim inside it is the engine's rounding of q; a claim outside it, or not finite, is not q.
  if (Number.isFinite(claimed) && contains(enclosure, claimed)) {
    return passed(EXACT_RATIONAL, { exact });
  }
  const shown = formatNumber(claimed);
  return failed(
    EXACT_RATIONAL,
    { exact, actual: exact, claimed: shown },
    { kind: 'value', expected: exact, actual: shown },
  );
}

/** A table entry: its closed form, its float64 value, and whether the closed form is rational. */
interface TableEntry {
  readonly form: string;
  readonly value: number;
  readonly rational: boolean;
}

const entry = (form: string, value: number, rational = false): TableEntry => ({
  form,
  value,
  rational,
});
/** The negated entry: `-√3`, `-(√6 - √2)/4`, `-(2 + √3)`; 0 stays 0. */
function negate(e: TableEntry): TableEntry {
  if (e.value === 0) return e;
  const bare = e.form.startsWith('(') || !e.form.includes(' ');
  return entry(bare ? `-${e.form}` : `-(${e.form})`, -e.value, e.rational);
}

const ROOT2_2 = Math.SQRT2 / 2;
const ROOT3_2 = Math.sqrt(3) / 2;
const SIN_75 = (Math.sqrt(6) + Math.sqrt(2)) / 4;
const SIN_15 = (Math.sqrt(6) - Math.sqrt(2)) / 4;

/** sin at 15° steps 0..12 (0° to 180°); steps 13..23 are their negations. */
const SIN_HALF: readonly TableEntry[] = [
  entry('0', 0, true),
  entry('(√6 - √2)/4', SIN_15),
  entry('1/2', 0.5, true),
  entry('√2/2', ROOT2_2),
  entry('√3/2', ROOT3_2),
  entry('(√6 + √2)/4', SIN_75),
  entry('1', 1, true),
  entry('(√6 + √2)/4', SIN_75),
  entry('√3/2', ROOT3_2),
  entry('√2/2', ROOT2_2),
  entry('1/2', 0.5, true),
  entry('(√6 - √2)/4', SIN_15),
  entry('0', 0, true),
];

/** tan at 15° steps 0..11 (period 12); null at step 6 (90°), where tan is undefined. */
const TAN: readonly (TableEntry | null)[] = [
  entry('0', 0, true),
  entry('2 - √3', 2 - Math.sqrt(3)),
  entry('√3/3', Math.sqrt(3) / 3),
  entry('1', 1, true),
  entry('√3', Math.sqrt(3)),
  entry('2 + √3', 2 + Math.sqrt(3)),
  null,
  negate(entry('2 + √3', 2 + Math.sqrt(3))),
  negate(entry('√3', Math.sqrt(3))),
  negate(entry('1', 1, true)),
  negate(entry('√3/3', Math.sqrt(3) / 3)),
  negate(entry('2 - √3', 2 - Math.sqrt(3))),
];

const mod = (n: bigint, m: bigint): number => Number(((n % m) + m) % m);

const ZERO = entry('0', 0, true);

function sinEntry(steps: bigint): TableEntry {
  const s = mod(steps, 24n);
  const half = SIN_HALF[s > 12 ? s - 12 : s] ?? ZERO;
  return s > 12 ? negate(half) : half;
}

/** The exact angle of a special-angle input, in 15° steps, and the angle in radians. */
interface SpecialAngle {
  readonly fn: 'sin' | 'cos' | 'tan';
  readonly steps: bigint;
  readonly theta: number;
}

/** An integer literal, or the unary minus of one. */
function integerLiteral(node: ExpressionNode): bigint | null {
  if (isUnaryOperatorNode(node) && node.op === '-') {
    const inner = integerLiteral(node.args[0]);
    return inner === null ? null : -inner;
  }
  if (!isConstantNode(node)) return null;
  if (typeof node.value === 'bigint') return node.value;
  return typeof node.value === 'number' && Number.isSafeInteger(node.value)
    ? BigInt(node.value)
    : null;
}

const isPi = (node: ExpressionNode): boolean =>
  isSymbolNode(node) && (node.name === 'pi' || node.name === 'π');

/** c with `node` = c·π for the forms `pi`, `k*pi`, `pi/n`, `k*pi/n` (integer k, n), any of them negated, and the literal 0. */
function piMultiple(node: ExpressionNode): Rational | null {
  if (isPi(node)) return rat(1n);
  if (isUnaryOperatorNode(node) && node.op === '-') {
    const inner = piMultiple(node.args[0]);
    return inner === null ? null : rat(-inner.n, inner.d);
  }
  if (isOperatorNode(node) && node.op === '*') {
    const k = integerLiteral(node.args[0]);
    return k !== null && isPi(node.args[1]) ? rat(k) : null;
  }
  if (isOperatorNode(node) && node.op === '/') {
    const n = integerLiteral(node.args[1]);
    const c = piMultiple(node.args[0]);
    return n === null || n === 0n || c === null ? null : div(c, rat(n));
  }
  return integerLiteral(node) === 0n ? rat(0n) : null;
}

function specialAngleOf(ast: ExpressionNode, angleUnit: AngleUnit): SpecialAngle | null {
  if (!isFunctionNode(ast) || ast.args.length !== 1) return null;
  if (ast.fn !== 'sin' && ast.fn !== 'cos' && ast.fn !== 'tan') return null;
  const [arg] = ast.args;
  if (arg === undefined) return null;
  if (angleUnit === 'deg') {
    // a is exact rational arithmetic and a/15 an integer
    const a = rationalValue(arg);
    const steps = a === null ? null : div(a, rat(15n));
    if (a === null || steps === null || steps.d !== 1n) return null;
    return { fn: ast.fn, steps: steps.n, theta: (toNumber(a) * Math.PI) / 180 };
  }
  // c·π with 12·c an integer
  const c = piMultiple(arg);
  if (c === null || (12n * c.n) % c.d !== 0n) return null;
  return { fn: ast.fn, steps: (12n * c.n) / c.d, theta: toNumber(c) * Math.PI };
}

/** The table entry of a special angle; null for tan at an odd multiple of 90°. */
function tableEntry(angle: SpecialAngle): TableEntry | null {
  if (angle.fn === 'sin') return sinEntry(angle.steps);
  if (angle.fn === 'cos') return sinEntry(angle.steps + 6n);
  return TAN[mod(angle.steps, 12n)] ?? null;
}

/** The closed form as a param: `1/2`, or `√3/2 ≈ 0.8660254038` for an irrational value. */
const closedForm = (e: TableEntry): string =>
  e.rational ? e.form : `${e.form} ≈ ${e.value.toPrecision(10)}`;

function specialAngleCheck(
  ast: ExpressionNode,
  angleUnit: AngleUnit,
  claimed: number,
): CheckOutcome {
  const angle = specialAngleOf(ast, angleUnit);
  if (angle === null) return skipped(SPECIAL_ANGLE, {}, 'unsupported');
  const shown = formatNumber(claimed);
  const found = tableEntry(angle);
  if (found === null) {
    // Structural (C1 c): tan is undefined at an odd multiple of 90°, so every claim is wrong.
    return failed(
      SPECIAL_ANGLE,
      { exact: UNDEFINED, actual: UNDEFINED, claimed: shown },
      { kind: 'value', expected: UNDEFINED, actual: shown },
    );
  }
  const exact = closedForm(found);
  if (Math.abs(angle.theta) > MAX_SPECIAL_ANGLE)
    return skipped(SPECIAL_ANGLE, { exact }, 'too-large');
  const tolerance = 4 * Number.EPSILON * Math.max(1, Math.abs(angle.theta));
  const distance = Math.abs(claimed - found.value);
  if (distance <= tolerance) return passed(SPECIAL_ANGLE, { exact });
  // Beyond 1e3 times the tolerance the claim lies outside [t - 2 ulp(t), t + 2 ulp(t)], the
  // enclosure of the exact table value; between the two the interval check decides.
  if (distance > 1e3 * tolerance) {
    return failed(
      SPECIAL_ANGLE,
      { exact, actual: exact, claimed: shown },
      { kind: 'value', expected: exact, actual: shown },
    );
  }
  return skipped(SPECIAL_ANGLE, { exact }, 'inconclusive');
}

function dualEvaluationCheck(
  ast: ExpressionNode,
  claimed: number,
  enclosure: Interval,
  options: VerifyOptions,
): CheckOutcome {
  if (containsFunction(ast, ERF)) return skipped(DUAL_EVALUATION, {}, 'unsupported');
  const { lo, hi } = enclosure;
  const params = { lo: formatNumber(lo), hi: formatNumber(hi), ...toleranceParam(options) };
  // An empty enclosure: an argument lies wholly outside a function's domain.
  if (Number.isNaN(lo) || Number.isNaN(hi)) return skipped(DUAL_EVALUATION, params, 'inconclusive');
  const inside = contains(enclosure, claimed);
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
    return skipped(DUAL_EVALUATION, params, inside ? 'unstable' : 'inconclusive');
  }
  const tolerance = toleranceOf(options);
  const scale = Math.max(Math.abs(lo / 2 + hi / 2), Number.MIN_VALUE);
  if (inside) {
    return hi - lo <= tolerance * scale
      ? passed(DUAL_EVALUATION, params)
      : skipped(DUAL_EVALUATION, params, 'unstable');
  }
  // NaN for a NaN claim, so a NaN claim is never failed here.
  const distance = claimed < lo ? lo - claimed : claimed - hi;
  if (distance > 1e3 * tolerance * scale) {
    const shown = formatNumber(claimed);
    return failed(
      DUAL_EVALUATION,
      { ...params, claimed: shown },
      { kind: 'value', expected: `[${params.lo}, ${params.hi}]`, actual: shown },
    );
  }
  return skipped(DUAL_EVALUATION, params, 'inconclusive');
}

const VALUE_CHECKS: readonly CheckSpec[] = [EXACT_RATIONAL, SPECIAL_ANGLE, DUAL_EVALUATION];

export function verifyEvaluation(
  expression: string,
  claimed: number,
  options: VerifyOptions = {},
): Receipt {
  const clock = startVerifierBudget(options);
  const claim = formatNumber(claimed);
  const envelope: Pick<Receipt, 'v' | 'operation' | 'input' | 'claim'> = {
    v: 1,
    operation: 'evaluate',
    input: { expression },
    claim,
  };
  const rawSeed = options.seed ?? `evaluate|${expression}|${claim}`;

  /** A receipt in which nothing was evaluated (spec 3.6: a parse error has one check). */
  const unevaluated = (readAs: string, checks: readonly CheckOutcome[]): Receipt => {
    const combined = combineVerdict(checks, OBLIGATIONS);
    return {
      ...envelope,
      readAs,
      verdict: combined.verdict,
      obligations: combined.obligations,
      checks: combined.checks,
      assumptions: [{ id: 'domain.real', params: {} }],
      seed: rawSeed,
      elapsedMs: clock.elapsed(),
    };
  };

  let ast: ExpressionNode;
  try {
    ast = parse(expression);
  } catch {
    return unevaluated(expression, [skipped(DUAL_EVALUATION, {}, 'unsupported')]);
  }
  const gate: SkipReason | null = nodeCountExceeds(ast, MAX_NODES)
    ? 'too-large'
    : isRelationalNode(ast) ||
        extractVariables(ast).size > 0 ||
        (options.tolerance !== undefined && !isValidTolerance(options.tolerance))
      ? 'unsupported'
      : null;
  if (gate !== null) {
    return unevaluated(
      formatAst(ast),
      VALUE_CHECKS.map((spec) => skipped(spec, {}, gate)),
    );
  }

  // Ruling 111: a literal the float cannot hold has no reading as typed, so no check runs.
  if (!literalsAreExact(expression)) {
    return inexactLiteralsReceipt(
      envelope,
      expression,
      VALUE_CHECKS,
      OBLIGATIONS,
      rawSeed,
      clock.elapsed(),
    );
  }

  const angleUnit = options.angleUnit ?? 'rad';
  const enclosure = evalInterval(ast, { vars: {}, angleUnit });
  const run = (spec: CheckSpec): CheckOutcome => {
    if (spec === EXACT_RATIONAL) return exactRationalCheck(ast, claimed, enclosure);
    if (spec === SPECIAL_ANGLE) return specialAngleCheck(ast, angleUnit, claimed);
    return dualEvaluationCheck(ast, claimed, enclosure, options);
  };
  const checks: CheckOutcome[] = [];
  let budgetHit = false;
  for (const spec of VALUE_CHECKS) {
    budgetHit ||= clock.exhausted();
    checks.push(budgetHit ? skipped(spec, {}, 'budget') : run(spec));
  }
  const combined = combineVerdict(reemitAfterBudget(checks), OBLIGATIONS);
  return {
    ...envelope,
    readAs: formatAst(ast),
    verdict: combined.verdict,
    obligations: combined.obligations,
    checks: combined.checks,
    assumptions: toAssumptions(baseAssumptions(ast, angleUnit, combined.checks)),
    seed: options.seed ?? deriveSeed('evaluate', ast, claim),
    elapsedMs: clock.elapsed(),
  };
}

/**
 * What a passing exact value check certified, for the value view's display (spec 3.9.3): the
 * fraction and its exact decimal (value.exactRational), or the closed form and the table value
 * (value.specialAngle). `rounded` is true when `plain` is not the exact value (ruling 117): a
 * repeating or over-long decimal shows a float within 1 ulp of q (`toNumber`,
 * `verify/rational.ts:89`), and an irrational table value its float.
 * null when that check does not apply to `expression`, and when a literal of it is not exact
 * (`literalsAreExact`, rulings 110 a, 111 to 113 and 115). Not exported from the verify barrel:
 * only the value view of the intent layer reads it, after the receipt shows the check passed.
 */
export function certifiedValue(
  expression: string,
  angleUnit: AngleUnit,
  checkId: 'value.exactRational' | 'value.specialAngle',
): { readonly exact: string; readonly plain: string; readonly rounded: boolean } | null {
  if (!literalsAreExact(expression)) return null;
  let ast: ExpressionNode;
  try {
    ast = parse(expression);
  } catch {
    return null;
  }
  if (checkId === 'value.exactRational') {
    const q = rationalValue(ast);
    if (q === null) return null;
    const decimal = exactDecimal(q);
    return decimal === null
      ? { exact: formatRational(q), plain: formatNumber(toNumber(q)), rounded: true }
      : { exact: formatRational(q), plain: decimal, rounded: false };
  }
  const angle = specialAngleOf(ast, angleUnit);
  const found = angle === null ? null : tableEntry(angle);
  return found === null
    ? null
    : { exact: found.form, plain: formatNumber(found.value), rounded: !found.rational };
}

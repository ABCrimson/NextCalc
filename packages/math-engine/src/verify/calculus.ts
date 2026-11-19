/**
 * verifyDerivative (spec 3.6.2): a receipt for a claimed derivative of f with respect to one
 * variable. `derivative.polynomialIdentity` decides a polynomial pair exactly (`poly.ts`);
 * `derivative.dualNumber` compares forward-mode dual numbers of f with the claim at 24 seeded probes
 * and never fails: a dual number has no interval enclosure in 2.0, so a disagreement of any size is
 * skipped `inconclusive` (C1, spec 3.7). An agreement counts only at a probe where every node of f and
 * of the claim has a tight `evalInterval` enclosure and the interval difference quotient of f holds the
 * dual derivative and the claim's value (rulings 116 and 122): a term absorbed by a float sum
 * (`sin(x + 10^20 - 10^20)`) makes the dual number and the claim agree on a wrong number, and its
 * enclosure is as wide as the ulp it lost. A
 * literal of f or of the claim that does not read back from
 * its float as typed makes the whole receipt Unverified, every check skipped `unsupported`, before
 * any check runs (rulings 110 a, 111 and 112, `literalsAreExact`, `inexactLiteralsReceipt`). Nothing here
 * throws: an unreadable f or claim, a variable that is not a plain symbol, an AST over the entry cap,
 * a bad tolerance and a bad probe window all give a receipt whose checks are skipped.
 */
import type { ExpressionNode } from '../parser/ast';
import { createOperatorNode } from '../parser/ast';
import { extractVariables, parse } from '../parser/parser';
import type { TraceParams } from '../trace/step-trace'; // type-only, allowed by the import fence (P2)
import {
  inexactLiteralsReceipt,
  isPlainVariable,
  isValidTolerance,
  isValidWindow,
  literalsAreExact,
  startVerifierBudget,
  toleranceParam,
} from './entry';
import { formatAst, formatNumber, formatRational } from './format';
import {
  containsFunction,
  evalDual,
  evalInterval,
  evalIntervalNodes,
  evalReal,
  type InterpContext,
} from './interp';
import { type CheckSpec, failed, passed, ran, reemitAfterBudget, skipped } from './outcome';
import {
  findWitnessPoint,
  nodeCountExceeds,
  type Poly,
  polyDerivative,
  polyEquals,
  polyEval,
  polyFromAstChecked,
  polyNearlyEqual,
  polyVariables,
} from './poly';
import { approxEqual, byCodePoint, deriveSeed, isClean, probePoints } from './probe';
import { cmp, mul, type Rational, rat, sub } from './rational';
import { baseAssumptions, chainTerms, NON_ANALYTIC_FUNCTIONS, toAssumptions } from './scope';
import {
  type AngleUnit,
  type CheckOutcome,
  DEFAULT_SAMPLES,
  MIN_CLEAN_SAMPLES,
  type Receipt,
  type SkipReason,
  type VerifyOptions,
} from './types';
import { combineVerdict } from './verdict';

const POLYNOMIAL_IDENTITY: CheckSpec = {
  id: 'derivative.polynomialIdentity',
  obligations: ['derivative.equals'],
  strength: 'exact',
};
const DUAL_NUMBER: CheckSpec = {
  id: 'derivative.dualNumber',
  obligations: ['derivative.equals'],
  strength: 'numeric',
};
const OBLIGATIONS = ['derivative.equals'] as const;

/** The entry cap on f and on the claim (the polyFromAst node cap, revision ruling 32). */
const MAX_NODES = 1024;
/** Spec 3.7: dual-number derivatives compare with approxEqual(., ., 1e-8, T). */
const DUAL_TOLERANCE = 1e-8;
/**
 * Ruling 116: an enclosure localizes a probe when its width is at most this factor times the tolerance,
 * relative to max(1, |lo|, |hi|) (the factor `graph.ts` names FAIL_FACTOR).
 */
const LOCALIZED_WIDTH_FACTOR = 1e3;
/**
 * The steps h of the interval difference quotient, relative to max(1, |x|) (ruling 116): the short step
 * keeps the quotient's truncation error far under the width for a fast f (`sin(1000*x)`), the long one
 * keeps the rounding of a large value out of it (`10^6 + sin(x)`); either one localizes.
 */
const QUOTIENT_STEPS = [2 ** -20, 2 ** -10] as const;
/** Spec 3.7 "Windows": identity-style checks probe [-5, 5] unless options.domain says otherwise. */
const DUAL_WINDOW: readonly [number, number] = [-5, 5];
/** Spec 3.6.2: the exact witness must differ by more than 1e-6 * max(1, abs of either side). */
const WITNESS_MARGIN = rat(1n, 1_000_000n);
const ONE = rat(1n);

const absR = (q: Rational): Rational => (q.n < 0n ? rat(-q.n, q.d) : q);
const maxR = (a: Rational, b: Rational): Rational => (cmp(a, b) >= 0 ? a : b);

/** True when d and c differ by more than 1e-6 * max(1, abs(d), abs(c)), exactly. */
function differsPastMargin(d: Rational, c: Rational): boolean {
  const bound = mul(WITNESS_MARGIN, maxR(ONE, maxR(absR(d), absR(c))));
  return cmp(absR(sub(d, c)), bound) > 0;
}

const windowOf = (options: VerifyOptions): readonly [number, number] =>
  options.domain ?? DUAL_WINDOW;

const dualParams = (options: VerifyOptions, samples: number): TraceParams => {
  const [lo, hi] = windowOf(options);
  return { samples, lo: formatNumber(lo), hi: formatNumber(hi), ...toleranceParam(options) };
};

/** Spec 3.6.2 `derivative.polynomialIdentity`. */
function polynomialIdentity(
  f: ExpressionNode,
  claim: ExpressionNode,
  variable: string,
): CheckOutcome {
  const fBuilt = polyFromAstChecked(f);
  const cBuilt = polyFromAstChecked(claim);
  if (!('poly' in fBuilt) || !('poly' in cBuilt)) {
    // A part that is not a polynomial outranks a part that is too large (poly.ts, ruling 32).
    const notPolynomial =
      ('reason' in fBuilt && fBuilt.reason === 'not-polynomial') ||
      ('reason' in cBuilt && cBuilt.reason === 'not-polynomial');
    return skipped(POLYNOMIAL_IDENTITY, {}, notPolynomial ? 'unsupported' : 'too-large');
  }
  const derivative: Poly = polyDerivative(fBuilt.poly, variable);
  const claimed: Poly = cBuilt.poly;
  if (polyEquals(derivative, claimed)) return passed(POLYNOMIAL_IDENTITY, {});
  // The float-literal rule (3.8): coefficients equal up to float64 rounding of their literals.
  if (polyNearlyEqual(derivative, claimed)) {
    return skipped(POLYNOMIAL_IDENTITY, {}, 'inconclusive');
  }
  const variables = [
    ...new Set([variable, ...polyVariables(fBuilt.poly), ...polyVariables(claimed)]),
  ].sort(byCodePoint);
  const at = findWitnessPoint(variables, (point) =>
    differsPastMargin(polyEval(derivative, point), polyEval(claimed, point)),
  );
  if (at === null) return skipped(POLYNOMIAL_IDENTITY, {}, 'inconclusive');
  // Every coordinate is an integer of absolute value at most 10^6 (findWitnessPoint), so BigInt is exact.
  const exactAt = Object.fromEntries(
    Object.entries(at).map(([name, k]): [string, Rational] => [name, rat(BigInt(k))]),
  );
  const actual = formatRational(polyEval(derivative, exactAt));
  const claimedValue = formatRational(polyEval(claimed, exactAt));
  return failed(
    POLYNOMIAL_IDENTITY,
    { x: formatNumber(at[variable] ?? 0), actual, claimed: claimedValue },
    { kind: 'point', at, expected: actual, actual: claimedValue },
  );
}

/**
 * Ruling 116: true when every node of `ast` has a finite `evalInterval` enclosure at the probe no wider
 * than LOCALIZED_WIDTH_FACTOR * tol * max(1, |lo|, |hi|). Every node, not only the root: a small factor
 * (the claim `1 + 10^-6*sin(x + 10^20 - 10^20)`) brings the root's width under the floor of 1 while the
 * absorbed node inside stays as wide as the ulp of 10^20.
 */
function localized(ast: ExpressionNode, ctx: InterpContext, tol: number): boolean {
  for (const { lo, hi } of evalIntervalNodes(ast, ctx).values()) {
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) return false;
    if (hi - lo > LOCALIZED_WIDTH_FACTOR * tol * Math.max(1, Math.abs(lo), Math.abs(hi)))
      return false;
  }
  return true;
}

/**
 * Ruling 116 for the derivative part itself. Tight value enclosures do not see a derivative part lost to
 * cancellation: in `(x + 10^20)*(x - 10^20) + sin(x)` every value is tight relative to its size, yet
 * the dual part reads cos(x) where the derivative is 2x + cos(x). By the mean value theorem the
 * interval quotient (F(x + h) - F(x - h)) / (2h) of f's enclosures holds f' at a point within h of x,
 * read from values alone; the dual number counts only where, for one of the steps, that quotient is
 * finite, as tight as `localized` asks, and holds both the dual derivative and the claim's value within
 * the same width (ruling 122: the claim's comparison with the dual alone is scaled by the term scale T,
 * which cancelling terms inflate).
 */
function derivativeLocalized(
  f: ExpressionNode,
  at: Readonly<Record<string, number>>,
  variable: string,
  angleUnit: AngleUnit,
  values: readonly number[],
  tol: number,
): boolean {
  const x = at[variable] ?? 0;
  const enclose = (v: number) => evalInterval(f, { vars: { ...at, [variable]: v }, angleUnit });
  return QUOTIENT_STEPS.some((step) => {
    const h = step * Math.max(1, Math.abs(x));
    const [down, up] = [x - h, x + h];
    const [below, above] = [enclose(down), enclose(up)];
    const lo = (above.lo - below.hi) / (up - down);
    const hi = (above.hi - below.lo) / (up - down);
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) return false;
    const width = LOCALIZED_WIDTH_FACTOR * tol * Math.max(1, Math.abs(lo), Math.abs(hi));
    return hi - lo <= width && values.every((v) => v >= lo - width && v <= hi + width);
  });
}

/** Spec 3.6.2 `derivative.dualNumber`: never fails (C1). */
function dualNumber(
  f: ExpressionNode,
  claim: ExpressionNode,
  variable: string,
  variables: readonly string[],
  options: VerifyOptions,
  seed: string,
): CheckOutcome {
  const angleUnit = options.angleUnit ?? 'rad';
  const tol = options.tolerance ?? DUAL_TOLERANCE;
  const fTerms = chainTerms(f);
  const claimTerms = chainTerms(claim);
  const points = probePoints(
    { variables, count: options.samples ?? DEFAULT_SAMPLES, window: windowOf(options) },
    seed,
    DUAL_NUMBER.id,
  );
  let clean = 0;
  let agree = true;
  for (const at of points) {
    const ctx = { vars: at, angleUnit };
    const { v, d: dual } = evalDual(f, ctx, variable);
    const value = evalReal(claim, ctx);
    // Compared only on the domain of f (3.7 (b)): a point where f is undefined (its dual value part is
    // NaN, while the derivative part can still be finite: d ln(x) = 1/x at x = -2), or where either
    // derivative is not clean, is dropped.
    if (Number.isNaN(v) || !isClean(dual) || !isClean(value)) continue;
    clean++;
    // T: the larger of the summed derivative parts of f's top-level terms and the claim's term scale.
    const scale = Math.max(
      fTerms.reduce((sum, term) => sum + Math.abs(evalDual(term, ctx, variable).d), 0),
      claimTerms.reduce((sum, term) => sum + Math.abs(evalReal(term, ctx)), 0),
    );
    // Ruling 116: an agreement counts only where f and the claim are localized at the probe, and (ruling
    // 122) where the dual derivative and the claim's value both lie in the band of f's quotient enclosure;
    // a clean probe that is not makes the check inconclusive, never a fail.
    agree &&=
      approxEqual(dual, value, tol, scale) &&
      localized(f, ctx, tol) &&
      localized(claim, ctx, tol) &&
      derivativeLocalized(f, at, variable, angleUnit, [dual, value], tol);
  }
  const params = dualParams(options, clean);
  if (clean < MIN_CLEAN_SAMPLES) return skipped(DUAL_NUMBER, params, 'insufficient-samples', clean);
  if (!agree) return skipped(DUAL_NUMBER, params, 'inconclusive', clean);
  // A non-analytic function makes a would-be pass inconclusive (3.7 "Non-analytic functions").
  const nonAnalytic =
    containsFunction(f, NON_ANALYTIC_FUNCTIONS) || containsFunction(claim, NON_ANALYTIC_FUNCTIONS);
  return nonAnalytic
    ? skipped(DUAL_NUMBER, params, 'inconclusive', clean)
    : passed(DUAL_NUMBER, params, clean);
}

function readAst(text: string): ExpressionNode | null {
  if (text.trim() === '') return null;
  try {
    return parse(text);
  } catch {
    return null; // a ParseError (or a math.js parser error): the receipt reports it, never throws
  }
}

export function verifyDerivative(
  f: string,
  claimed: string,
  variable: string,
  options: VerifyOptions = {},
): Receipt {
  const clock = startVerifierBudget(options);
  const envelope = {
    v: 1,
    operation: 'differentiate',
    input: { f, variable },
  } as const;
  // Rulings 111 and 112: a literal of f or of the claim that is not the shortest round-trip decimal of
  // its float makes the whole receipt Unverified. It is tested on the raw texts before anything is read,
  // so it outranks every other gate.
  if (!literalsAreExact(f) || !literalsAreExact(claimed)) {
    return inexactLiteralsReceipt(
      { ...envelope, claim: claimed },
      f,
      [POLYNOMIAL_IDENTITY, DUAL_NUMBER],
      OBLIGATIONS,
      options.seed ?? `differentiate|${f}|${claimed}`,
      clock.elapsed(),
    );
  }
  const fAst = readAst(f);
  const claimAst = readAst(claimed);

  if (fAst === null || claimAst === null || !isPlainVariable(variable)) {
    const combined = combineVerdict([skipped(POLYNOMIAL_IDENTITY, {}, 'unsupported')], OBLIGATIONS);
    return {
      ...envelope,
      claim: claimed,
      readAs: f,
      verdict: combined.verdict,
      obligations: combined.obligations,
      checks: combined.checks,
      assumptions: [{ id: 'domain.real', params: {} }],
      seed: options.seed ?? `differentiate|${f}|${claimed}`,
      elapsedMs: clock.elapsed(),
    };
  }

  const claimText = formatAst(claimAst);
  const seed = options.seed ?? deriveSeed('differentiate', fAst, claimText);
  const variables = [
    ...new Set([variable, ...extractVariables(fAst), ...extractVariables(claimAst)]),
  ].sort(byCodePoint);
  const gate: SkipReason | null =
    nodeCountExceeds(fAst, MAX_NODES) || nodeCountExceeds(claimAst, MAX_NODES)
      ? 'too-large'
      : (options.tolerance !== undefined && !isValidTolerance(options.tolerance)) ||
          (options.domain !== undefined && !isValidWindow(options.domain))
        ? 'unsupported'
        : null;

  const steps: ReadonlyArray<{ readonly spec: CheckSpec; readonly run: () => CheckOutcome }> = [
    { spec: POLYNOMIAL_IDENTITY, run: () => polynomialIdentity(fAst, claimAst, variable) },
    {
      spec: DUAL_NUMBER,
      run: () => dualNumber(fAst, claimAst, variable, variables, options, seed),
    },
  ];
  const skipParams = (spec: CheckSpec): TraceParams =>
    spec.id === DUAL_NUMBER.id ? dualParams(options, 0) : {};
  const checks: CheckOutcome[] = [];
  let budgetHit = false;
  for (const { spec, run } of steps) {
    if (gate !== null) {
      checks.push(skipped(spec, skipParams(spec), gate));
      continue;
    }
    budgetHit ||= clock.exhausted();
    checks.push(budgetHit ? skipped(spec, skipParams(spec), 'budget') : run());
  }

  const combined = combineVerdict(reemitAfterBudget(checks), OBLIGATIONS);
  const angleUnit = options.angleUnit ?? 'rad';
  const present = baseAssumptions(
    createOperatorNode('-', 'subtract', [fAst, claimAst]),
    angleUnit,
    combined.checks,
  );
  if (combined.checks.some((c) => c.checkId === DUAL_NUMBER.id && ran(c))) {
    present.set('domain.common', {});
  }
  return {
    ...envelope,
    claim: claimText,
    readAs: formatAst(fAst),
    verdict: combined.verdict,
    obligations: combined.obligations,
    checks: combined.checks,
    assumptions: toAssumptions(present),
    seed,
    elapsedMs: clock.elapsed(),
  };
}

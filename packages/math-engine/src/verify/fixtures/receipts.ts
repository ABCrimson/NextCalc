/**
 * The S1 fixture calls (a chosen subset: the S1 rows of the 3.6.1 expected-results table and of the 2.1 table), the
 * S3 fixture calls (one or more receipts of each S3 verifier, final review G-4) and the route-by-route witness
 * re-evaluation of C2. Shared by the cross-cutting tests.
 */
import type { ExpressionNode } from '../../parser/ast';
import { isFunctionNode, isOperatorNode } from '../../parser/ast';
import { verifyDerivative } from '../calculus';
import { verifyEvaluation } from '../evaluation';
import { verifyGraphSamples, verifyRelationSamples } from '../graph';
import {
  evalInterval,
  evalIntervalNodes,
  excludesZero,
  type Interval,
  nonFiniteCause,
} from '../interp';
import {
  countRealRoots,
  denseDegree,
  denseDerivative,
  denseDivide,
  polyEval,
  polyFromAst,
  polyGcd,
  STURM_MAX_BITS,
  sturmSequence,
  univariate,
} from '../poly';
import { exactRational, rationalFromNumber } from '../rational';
import { type RootClaim, type RootsClaim, readEquation, verifyRoots } from '../roots';
import type { CheckOutcome, Receipt, Verdict } from '../types';

export interface FixtureCall {
  readonly name: string;
  readonly equation: string;
  readonly variable: string;
  readonly claim: RootsClaim;
  readonly verdict: Verdict;
}

const real = (values: readonly number[], complete: boolean): RootsClaim => ({
  kind: 'set',
  roots: values.map((value) => ({ value })),
  complete,
});
const complexPair = (im: number): RootsClaim => ({
  kind: 'set',
  roots: [{ value: { real: 0, imag: im } }, { value: { real: 0, imag: -im } }],
  complete: true,
});
const withMultiplicity = (m: number): RootsClaim => ({
  kind: 'set',
  roots: [{ value: 1, multiplicity: m }, { value: 2 }],
  complete: true,
});
const ALL_REALS: RootsClaim = { kind: 'allReals' };
const NONE: RootsClaim = { kind: 'none' };
const TRIPLE = 'x^4 + 21x^3 + 165x^2 + 575x + 750 = 0';

export const S1_FIXTURE_CALLS: readonly FixtureCall[] = [
  {
    name: 'cubic allReals (me-core-01)',
    equation: 'x^3 - 3x^2 + 2x = 0',
    variable: 'x',
    claim: ALL_REALS,
    verdict: 'refuted',
  },
  {
    name: 'cubic {0, 1, 2}',
    equation: 'x^3 - 3x^2 + 2x = 0',
    variable: 'x',
    claim: real([0, 1, 2], true),
    verdict: 'proved',
  },
  {
    name: 'ln(x) [NaN] (me-core-02)',
    equation: 'ln(x) = 0',
    variable: 'x',
    claim: real([Number.NaN], false),
    verdict: 'refuted',
  },
  {
    name: 'tan(x) +-pi/2 (workers-08, 2.1 row 4)',
    equation: 'tan(x) = 0',
    variable: 'x',
    claim: real([-Math.PI / 2, Math.PI / 2], false),
    verdict: 'refuted',
  },
  {
    name: '(x-2)(x-3) {2}',
    equation: '(x-2)(x-3) = 0',
    variable: 'x',
    claim: real([2], true),
    verdict: 'refuted',
  },
  {
    name: 'x^2 = 2',
    equation: 'x^2 = 2',
    variable: 'x',
    claim: real([-Math.SQRT2, Math.SQRT2], true),
    verdict: 'proved',
  },
  {
    name: 'double root (2.1 row 1)',
    equation: 'x^3 - 4x^2 + 5x - 2 = 0',
    variable: 'x',
    claim: real([1.000000001379327, 2], true),
    verdict: 'proved',
  },
  {
    name: 'double root (2.1 row 2)',
    equation: 'x^3 - 3x + 2 = 0',
    variable: 'x',
    claim: real([-2, 1.0000000045317594], true),
    verdict: 'proved',
  },
  {
    name: 'triple root, spec values (2.1 row 3)',
    equation: TRIPLE,
    variable: 'x',
    claim: real([-4.999929508921385, -6], true),
    verdict: 'proved',
  },
  {
    name: 'triple root, tree values (2.1 row 3)',
    equation: TRIPLE,
    variable: 'x',
    claim: real([-5.999999999998961, -4.999929508921385], false),
    verdict: 'proved',
  },
  {
    name: 'digits across a boundary (2.1 row 41)',
    equation: '(x - 2.00052)^3 = 0',
    variable: 'x',
    claim: real([2.000496], true),
    verdict: 'proved',
  },
  {
    name: 'multiplicity 2 (2.1 row 8)',
    equation: 'x^3 - 4x^2 + 5x - 2 = 0',
    variable: 'x',
    claim: withMultiplicity(2),
    verdict: 'proved',
  },
  {
    name: 'multiplicity 1 (2.1 row 8)',
    equation: 'x^3 - 4x^2 + 5x - 2 = 0',
    variable: 'x',
    claim: withMultiplicity(1),
    verdict: 'proved',
  },
  {
    name: 'multiplicity 3 (2.1 row 8)',
    equation: 'x^3 - 4x^2 + 5x - 2 = 0',
    variable: 'x',
    claim: withMultiplicity(3),
    verdict: 'proved',
  },
  {
    name: '2x - 2x allReals',
    equation: '2x - 2x = 0',
    variable: 'x',
    claim: ALL_REALS,
    verdict: 'proved',
  },
  {
    name: 'sqrt(x)^2 = x allReals (2.1 row 7)',
    equation: 'sqrt(x)^2 = x',
    variable: 'x',
    claim: ALL_REALS,
    verdict: 'refuted',
  },
  {
    name: 'rounding above the margin (2.1 row 40)',
    equation: 'sin((x + 10^11) - 10^11) = sin(x)',
    variable: 'x',
    claim: ALL_REALS,
    verdict: 'unverified',
  },
  {
    name: 'x^2 + 1 {i, -i}',
    equation: 'x^2 + 1 = 0',
    variable: 'x',
    claim: complexPair(1),
    verdict: 'checked',
  },
  {
    name: 'x^2 + 1e-10 solver pair (2.1 row 6)',
    equation: 'x^2 + 1e-10 = 0',
    variable: 'x',
    claim: complexPair(1e-5),
    verdict: 'checked',
  },
  {
    name: 'sin(x) {0} some',
    equation: 'sin(x) = 0',
    variable: 'x',
    claim: real([0], false),
    verdict: 'checked',
  },
  {
    name: 'e^x = -1 empty some',
    equation: 'e^x = -1',
    variable: 'x',
    claim: real([], false),
    verdict: 'unverified',
  },
  {
    name: '1/(x - 0.005) none (2.1 row 5)',
    equation: '1/(x - 0.005) = 0',
    variable: 'x',
    claim: NONE,
    verdict: 'unverified',
  },
  {
    name: 'sin(pi*x) allReals (me-core-01)',
    equation: 'sin(pi*x) = 0',
    variable: 'x',
    claim: ALL_REALS,
    verdict: 'refuted',
  },
  {
    name: 'x^2 - 1 none',
    equation: 'x^2 - 1 = 0',
    variable: 'x',
    claim: NONE,
    verdict: 'refuted',
  },
  {
    name: 'x^2 + 1 {i} complete',
    equation: 'x^2 + 1 = 0',
    variable: 'x',
    claim: { kind: 'set', roots: [{ value: { real: 0, imag: 1 } }], complete: true },
    verdict: 'refuted',
  },
  {
    name: 'no residual floor (2.1 row 42)',
    equation: 'exp(-x) = 0',
    variable: 'x',
    claim: real([30, 1000], false),
    verdict: 'unverified',
  },
  {
    name: 'zero only through underflow (2.1 row 42)',
    equation: 'exp(-1000*x^2) + 1 = 1',
    variable: 'x',
    claim: real([1], false),
    verdict: 'unverified',
  },
  {
    // Controller ruling 79: the far probes at -10^2 and below certify F = exp(-x-30) > 0 at any
    // finite magnitude (exp(70) at -100), so the false allReals claim is refuted; no probe passes.
    name: 'no floor for a probe (2.1 row 42)',
    equation: 'exp(-x-30) = 0',
    variable: 'x',
    claim: ALL_REALS,
    verdict: 'refuted',
  },
  {
    name: 'float divisor 0, true divisor not (2.1 row 43)',
    equation: '1/((x + 10^-17) - x) = 0',
    variable: 'x',
    claim: real([1], false),
    verdict: 'unverified',
  },
];

export function s1FixtureReceipts(): ReadonlyArray<{
  readonly call: FixtureCall;
  readonly receipt: Receipt;
}> {
  return S1_FIXTURE_CALLS.map((call) => ({
    call,
    receipt: verifyRoots(call.equation, call.variable, call.claim, { now: () => 0 }),
  }));
}

const W = [-10, 10] as const;
const O = { now: () => 0 };
const DEG = { now: () => 0, angleUnit: 'deg' } as const;

/**
 * The S3 fixture calls, each a name and a call of an S3 verifier (final review G-4): P6 runs each twice, P9 scans
 * each receipt. Six rows make the seed matter: the two graph rows and the flipped relation field (their receipts,
 * the seed string and elapsedMs set aside, are three different ones under the default seed, 'other' and 'third'),
 * and the derivative rows `ln(x)`, `ln(x + 2)` and `sqrt(3 - x)`, whose derivative.dualNumber sample counts under
 * those three seeds were 12, 16 and 14, 18, 21 and 19, and 23, 19 and 20 on 2026-11-19. Their domain cuts differ, so
 * no two of the seeds s1 to s40 leave all three derivative receipts alike (lane FW4b's verifier, 780 pairs). The
 * other nine rows give one receipt under every seed.
 */
export const S3_FIXTURE_CALLS: ReadonlyArray<readonly [string, () => Receipt]> = [
  ['evaluation sin(1) + 1/3', () => verifyEvaluation('sin(1) + 1/3', Math.sin(1) + 1 / 3, O)],
  ['evaluation 7/2 claimed 3.6', () => verifyEvaluation('7/2', 3.6, O)],
  ['evaluation 1/3', () => verifyEvaluation('1/3', 0.3333333333333333, O)],
  ['evaluation sin(60) deg claimed 0.7', () => verifyEvaluation('sin(60)', 0.7, DEG)],
  ['evaluation tan(90) deg claimed Infinity', () => verifyEvaluation('tan(90)', Infinity, DEG)],
  ['graph sin(x)*x', () => verifyGraphSamples('sin(x)*x', 'x', W, (x) => Math.sin(x) * x, O)],
  ['graph x^2 claimed x^2 + 1', () => verifyGraphSamples('x^2', 'x', W, (x) => x ** 2 + 1, O)],
  [
    'relation y > sin(x)',
    () => verifyRelationSamples('y > sin(x)', W, W, (x, y) => y - Math.sin(x), O),
  ],
  [
    'relation y > sin(x), flipped field',
    () => verifyRelationSamples('y > sin(x)', W, W, (x, y) => Math.sin(x) - y, O),
  ],
  ['derivative x^3 - 3*x^2', () => verifyDerivative('x^3 - 3*x^2', '3*x^2 - 6*x', 'x', O)],
  ['derivative sin(x)^2', () => verifyDerivative('sin(x)^2', '2*sin(x)*cos(x)', 'x', O)],
  ['derivative ln(x)', () => verifyDerivative('ln(x)', '1/x', 'x', O)],
  ['derivative ln(x + 2)', () => verifyDerivative('ln(x + 2)', '1/(x + 2)', 'x', O)],
  ['derivative sqrt(3 - x)', () => verifyDerivative('sqrt(3 - x)', '-1/(2*sqrt(3 - x))', 'x', O)],
  ['derivative sin(x) claimed -cos(x)', () => verifyDerivative('sin(x)', '-cos(x)', 'x', O)],
];

const isRecord = (v: unknown): v is Readonly<Record<string, unknown>> =>
  typeof v === 'object' && v !== null;

export function isRootsClaim(value: unknown): value is RootsClaim {
  if (!isRecord(value)) return false;
  if (value['kind'] === 'allReals' || value['kind'] === 'none') return true;
  return (
    value['kind'] === 'set' &&
    Array.isArray(value['roots']) &&
    typeof value['complete'] === 'boolean'
  );
}

const parts = (v: RootClaim['value']): { readonly re: number; readonly im: number } =>
  typeof v === 'number' ? { re: v, im: 0 } : { re: v.real, im: v.imag };
const claimedValues = (claim: RootsClaim) =>
  claim.kind === 'set' ? claim.roots.map((root) => parts(root.value)) : [];
/** The finite real claims (a complex value with imag 0 counts as its real part), as Task 10 reads them. */
const realClaims = (claim: RootsClaim): number[] =>
  claimedValues(claim)
    .filter((p) => p.im === 0 && Number.isFinite(p.re))
    .map((p) => p.re);
/** U of Task 10 step 6: pairwise different claimed values before any merging (exact (re, im) equality). */
const distinctClaimed = (claim: RootsClaim): number =>
  new Set(claimedValues(claim).map((p) => `${p.re}|${p.im}`)).size;
const h = (r: number): number => 1e-9 * Math.max(1, Math.abs(r));
const ladderTop = (r: number): number => 1e-4 * Math.max(1, Math.abs(r));
/** True for a claim that asserts completeness: none, or a set with complete. */
const assertsComplete = (claim: RootsClaim): boolean =>
  claim.kind === 'none' || (claim.kind === 'set' && claim.complete);
/**
 * The positions a sturmCount bracket must keep clear of: every finite real claim, plus Re z of every
 * finite non-real claim with abs(Im z) <= h(Re z) (rulings 60, 61, 69, 70).
 */
const claimedPositions = (claim: RootsClaim): { at: number; width: number }[] =>
  claimedValues(claim)
    .filter((p) => Number.isFinite(p.re) && Number.isFinite(p.im))
    .flatMap((p) => {
      // The ladder top about abs(z), never narrower than about Re z: a real claim, a claim within h
      // of the axis (ruling 61) and a non-real claim in the 1e-4 zone (controller ruling 84) alike.
      const width = ladderTop(Math.hypot(p.re, p.im));
      return Math.abs(p.im) <= Math.max(h(p.re), width) ? [{ at: p.re, width }] : [];
    });

/**
 * The functions of the parser's MathFunction union (parser/ast.ts) that jump inside their domain,
 * and `%` besides (spec 3.6.1 step 7, ruling 34). Listed here on purpose, not imported from
 * roots.ts: the re-check stays independent of the producer.
 */
const JUMPING_FUNCTIONS: ReadonlySet<string> = new Set([
  'floor',
  'ceil',
  'round',
  'factorial',
  'nCr',
  'nPr',
]);

const isFiniteEnclosure = (i: Interval): boolean => Number.isFinite(i.lo) && Number.isFinite(i.hi);
const holdsZero = (i: Interval): boolean => i.lo <= 0 && 0 <= i.hi;

/**
 * Re-certifies continuity of F over [lo, hi] as the step-7 producer does (rulings 34, 43, 57): F
 * calls no jumping function and has no `%`; every node's enclosure over the cell is finite and not
 * NaN; no `^` node has base and exponent enclosures that both hold 0 with a non-point exponent.
 */
function continuousOver(F: ExpressionNode, variable: string, lo: number, hi: number): boolean {
  const stack: ExpressionNode[] = [F];
  for (let node = stack.pop(); node !== undefined; node = stack.pop()) {
    if (isFunctionNode(node) && JUMPING_FUNCTIONS.has(node.fn)) return false;
    if (isOperatorNode(node) && node.op === '%') return false;
    stack.push(...(node.args ?? []));
  }
  const nodes = evalIntervalNodes(F, { vars: { [variable]: { lo, hi } }, angleUnit: 'rad' });
  for (const [node, enclosure] of nodes) {
    if (!isFiniteEnclosure(enclosure)) return false;
    if (isOperatorNode(node) && node.op === '^') {
      const base = nodes.get(node.args[0]);
      const exponent = nodes.get(node.args[1]);
      if (base === undefined || exponent === undefined) return false;
      if (holdsZero(base) && holdsZero(exponent) && exponent.lo !== exponent.hi) return false;
    }
  }
  return true;
}

/** C2: re-evaluate a fail's witness by its route (exact, interval or structural), against the claim it refutes. */
export function witnessReproduces(
  equation: string,
  variable: string,
  claim: RootsClaim,
  check: CheckOutcome,
): boolean {
  if (check.status !== 'fail') return false;
  const w = check.witness;
  const read = readEquation(equation);
  const poly = read === null ? null : polyFromAst(read.F);
  if (w.kind === 'value') {
    if (check.checkId === 'roots.finite') {
      // The claim must hold a non-finite part, and the witness must name a non-finite value.
      const holdsNonFinite = claimedValues(claim).some(
        (p) => !Number.isFinite(p.re) || !Number.isFinite(p.im),
      );
      return holdsNonFinite && !Number.isFinite(Number(w.actual));
    }
    if (check.checkId !== 'roots.sturmCount' || !assertsComplete(claim)) return false;
    // roots.sturmCount rule 1: re-derive D0 (the degree of the square-free part) through poly.ts,
    // never from the witness's own strings, so a wrong D0 cannot reproduce (P1, C2); `actual` must be
    // the claim's own U, so a miscounted claim cannot reproduce either.
    const dense = poly === null ? null : univariate(poly, variable);
    if (dense === null) return false;
    const g = polyGcd(dense, denseDerivative(dense), STURM_MAX_BITS);
    if (g === null) return false;
    const d0 = denseDegree(denseDivide(dense, g).q);
    const u = distinctClaimed(claim);
    return w.expected === String(d0) && w.actual === String(u) && u < d0;
  }
  if (read === null) return false;
  if (w.kind === 'point') {
    const x = w.at[variable];
    if (x === undefined) return false;
    if (check.checkId === 'roots.identicallyZero' || check.checkId === 'roots.allRealsProbe') {
      if (claim.kind !== 'allReals') return false; // the witness refutes an allReals claim only
    } else if (check.checkId === 'roots.substitute' || check.checkId === 'roots.exactIsolation') {
      // The witness must sit at one of this claim's own finite real values.
      if (claim.kind !== 'set' || !realClaims(claim).includes(x)) return false;
    } else {
      return false;
    }
    if (check.checkId === 'roots.identicallyZero' || check.checkId === 'roots.exactIsolation') {
      const r = rationalFromNumber(x);
      return poly !== null && r !== null && polyEval(poly, { [variable]: r }).n !== 0n;
    }
    const ctx = { vars: { [variable]: x }, angleUnit: 'rad' as const };
    const cause = nonFiniteCause(read.F, ctx);
    if (cause === 'domain' || cause === 'pole') return w.actual === 'undefined';
    return w.actual !== 'undefined' && excludesZero(evalInterval(read.F, ctx));
  }
  if (w.kind === 'bracket') {
    // Both bracket routes refute a completeness claim (a none claim or a complete set).
    if (!assertsComplete(claim)) return false;
    const reals = realClaims(claim);
    if (check.checkId === 'roots.sturmCount') {
      // Task 10 step 6 rule 2 (rulings 48, 60, 61, 69, 70): the producer drops an interval within its
      // claim's width of a claimed position, h(r) or up to the ladder top 1e-4*max(1, abs(r)). This
      // re-check uses the ladder top about abs(z) for every position (real claims, and the real part
      // of a non-real claim within h of the axis or inside the 1e-4 zone, controller ruling 84), so it
      // is at least as strict as the producer. The known cost: a
      // ruling-69 refute inside 1e-4 of a bracketed claim would not reproduce; S1 has none.
      const near = claimedPositions(claim).some(
        (p) => w.lo - p.width <= p.at && p.at <= w.hi + p.width,
      );
      if (near) return false;
      const dense = poly === null ? null : univariate(poly, variable);
      const lo = exactRational(w.lo);
      const hi = exactRational(w.hi);
      const seq = dense === null ? null : sturmSequence(dense, STURM_MAX_BITS);
      return seq !== null && lo !== null && hi !== null && countRealRoots(seq, lo, hi) === 1;
    }
    if (check.checkId !== 'roots.signScan') return false;
    // Task 10 step 7 rule 2: no real claim lies in [lo - h(lo), hi + h(hi)].
    if (!reals.every((r) => r < w.lo - h(w.lo) || r > w.hi + h(w.hi))) return false;
    if (!continuousOver(read.F, variable, w.lo, w.hi)) return false;
    const at = (x: number) => evalInterval(read.F, { vars: { [variable]: x }, angleUnit: 'rad' });
    const a = at(w.lo);
    const b = at(w.hi);
    return excludesZero(a) && excludesZero(b) && a.lo > 0 !== b.lo > 0;
  }
  return false; // 'bound' witnesses arrive with S4
}

/**
 * verifyGraphSamples and verifyRelationSamples (spec 3.6.2, 3.7): receipts for what a plot draws.
 * The plot's own closure is sampled at 64 points (8 fixed and 56 seeded for a curve, 64 seeded for a
 * relation) and compared with the interpreter. A check fails only where the interval enclosure at
 * that point excludes what the plot drew (C1); every other disagreement is `inconclusive`, and an
 * agreement counts only where the enclosure localizes the value and holds what was drawn within its
 * band (rulings 116, 120 and 122). Nothing here throws: unreadable input, a bad window and a closure
 * that throws give skipped checks or dropped points.
 */
import type { ExpressionNode, RelationalNode } from '../parser/ast';
import { isRelationalNode } from '../parser/ast';
import { extractVariables, parse, parseRelationSystem } from '../parser/parser';
import { createSeededRandom } from '../problems/templates/seeded-rng';
import {
  inexactLiteralsReceipt,
  isPlainVariable,
  isValidTolerance,
  isValidWindow,
  literalsAreExact,
  startVerifierBudget,
  toleranceOf,
  toleranceParam,
} from './entry';
import { formatAst, formatNumber } from './format';
import { containsFunction, evalInterval, evalReal } from './interp';
import { type CheckSpec, failed, passed, skipped } from './outcome';
import { nodeCountExceeds } from './poly';
import { approxEqual, deriveSeed, isClean } from './probe';
import { baseAssumptions, chainTerms, toAssumptions } from './scope';
import type {
  AngleUnit,
  CheckOutcome,
  ObligationId,
  Receipt,
  SkipReason,
  VerifyOptions,
} from './types';
import { combineVerdict } from './verdict';

const OBLIGATIONS: readonly ObligationId[] = ['graph.samples'];
const SAMPLES: CheckSpec = { id: 'graph.samples', obligations: OBLIGATIONS, strength: 'numeric' };
const RELATION_SIGNS: CheckSpec = {
  id: 'graph.relationSigns',
  obligations: OBLIGATIONS,
  strength: 'numeric',
};

const MAX_NODES = 1024;
const POINTS = 64;
const FIXED = 8;
const MIN_CLEAN = 8;
/** A fail needs a discrepancy 1e3 times the pass tolerance (spec 3.7). */
const FAIL_FACTOR = 1e3;
/** The relation's boundary band, and the band a sign fail must clear (spec:647). */
const BOUNDARY_BAND = 1e-9;
const FAIL_BAND = 1e-6;
const ERF: ReadonlySet<string> = new Set(['erf']);

type Window = readonly [number, number];

/** The claimed closure at a point; a throw reads as NaN, so the point is dropped (P3). */
function sample<A extends readonly number[]>(f: (...args: A) => number, ...args: A): number {
  try {
    return f(...args);
  } catch {
    return Number.NaN;
  }
}

/** The 64 abscissae of spec:646: 8 fixed at lo + j(hi - lo)/7, then 56 seeded draws. */
function abscissae([lo, hi]: Window, seed: string): number[] {
  const rng = createSeededRandom(`${seed}#graph.samples`);
  const xs: number[] = [];
  for (let j = 0; j < FIXED; j++)
    xs.push(j === FIXED - 1 ? hi : lo + (j * (hi - lo)) / (FIXED - 1));
  while (xs.length < POINTS) xs.push(lo + rng() * (hi - lo));
  return xs;
}

/** The term scale T at a point (spec 3.7): the sum of the absolute values of the additive terms. */
function termScale(
  ast: ExpressionNode,
  vars: Readonly<Record<string, number>>,
  angleUnit: AngleUnit,
) {
  let total = 0;
  for (const term of chainTerms(ast)) total += Math.abs(evalReal(term, { vars, angleUnit }));
  return total;
}

function samplesCheck(
  ast: ExpressionNode,
  variable: string,
  window: Window,
  claimed: (x: number) => number,
  angleUnit: AngleUnit,
  seed: string,
  options: VerifyOptions,
  exhausted: () => boolean,
): CheckOutcome {
  const bounds = { lo: formatNumber(window[0]), hi: formatNumber(window[1]) };
  const tol = toleranceOf(options);
  const evidence: (readonly [number, number])[] = [];
  let clean = 0;
  let disagreed = false;
  let fail: CheckOutcome | null = null;
  for (const x of abscissae(window, seed)) {
    if (exhausted()) return skipped(SAMPLES, { samples: clean, ...bounds }, 'budget');
    const c = sample(claimed, x);
    evidence.push([x, c]);
    const vars = { [variable]: x };
    const r = evalReal(ast, { vars, angleUnit });
    if (!isClean(c) || !isClean(r)) continue;
    clean++;
    const scale = termScale(ast, vars, angleUnit);
    // Rulings 116 and 120 G1: an agreement counts only where the enclosure is finite and localizes
    // the value (a width rule like value.dualEvaluation's, at FAIL_FACTOR times the tolerance and
    // relative with floor 1): an absorbed term (x + 10^20 - 10^20) makes both readings agree wrongly.
    const enclosure = evalInterval(ast, { vars, angleUnit });
    const band = FAIL_FACTOR * tol * Math.max(1, Math.abs(enclosure.lo), Math.abs(enclosure.hi));
    const localized =
      Number.isFinite(enclosure.lo) &&
      Number.isFinite(enclosure.hi) &&
      enclosure.hi - enclosure.lo <= band;
    // Ruling 122: the drawn value must also lie within the band of the enclosure, which holds the true
    // value; the term scale T alone admits a drawn value tol * T away (10^7*x - 10^7*x drawn as 0.01x).
    const withinBand = c >= enclosure.lo - band && c <= enclosure.hi + band;
    if (localized && withinBand && approxEqual(c, r, tol, scale)) continue;
    disagreed = true;
    if (fail !== null || approxEqual(c, r, FAIL_FACTOR * tol, scale)) continue;
    if (c >= enclosure.lo && c <= enclosure.hi) continue;
    fail = failed(
      SAMPLES,
      {
        samples: 0,
        ...bounds,
        x: formatNumber(x),
        actual: formatNumber(r),
        claimed: formatNumber(c),
      },
      { kind: 'point', at: { [variable]: x }, expected: formatNumber(r), actual: formatNumber(c) },
    );
  }
  evidence.sort((a, b) => a[0] - b[0]);
  const params = { samples: clean, ...bounds, ...toleranceParam(options) };
  if (fail !== null && fail.status === 'fail') {
    return { ...fail, params: { ...fail.params, samples: clean }, evidence };
  }
  if (clean < MIN_CLEAN) return { ...skipped(SAMPLES, params, 'insufficient-samples'), evidence };
  if (disagreed) return { ...skipped(SAMPLES, params, 'inconclusive'), evidence };
  return { ...passed(SAMPLES, params, clean), evidence };
}

function graphReceipt(
  input: Readonly<Record<string, string>>,
  claim: string,
  readAs: string,
  checks: readonly CheckOutcome[],
  assumptionsAst: ExpressionNode | null,
  angleUnit: AngleUnit,
  seed: string,
  elapsedMs: number,
): Receipt {
  const combined = combineVerdict(checks, OBLIGATIONS);
  return {
    v: 1,
    operation: 'graph',
    input,
    claim,
    readAs,
    verdict: combined.verdict,
    obligations: combined.obligations,
    checks: combined.checks,
    assumptions:
      assumptionsAst === null
        ? [{ id: 'domain.real', params: {} }]
        : toAssumptions(baseAssumptions(assumptionsAst, angleUnit, combined.checks)),
    seed,
    elapsedMs,
  };
}

/**
 * Checks the plot of `expression` in `variable` over `window` against the closure the plot sampled
 * (spec 3.6.2, `graph.samples`). `options.domain` is not read: the window is the domain.
 */
export function verifyGraphSamples(
  expression: string,
  variable: string,
  window: Window,
  claimed: (x: number) => number,
  options: VerifyOptions = {},
): Receipt {
  const clock = startVerifierBudget(options);
  const bounds = { lo: formatNumber(window[0]), hi: formatNumber(window[1]) };
  const claim = `[${bounds.lo}, ${bounds.hi}]`;
  const input = { expression, variable };
  const angleUnit = options.angleUnit ?? 'rad';
  const skip = (readAs: string, ast: ExpressionNode | null, reason: SkipReason, seed: string) =>
    graphReceipt(
      input,
      claim,
      readAs,
      [skipped(SAMPLES, { samples: 0, ...bounds }, reason)],
      ast,
      angleUnit,
      seed,
      clock.elapsed(),
    );
  const rawSeed = options.seed ?? `graph|${expression}|${claim}`;
  let ast: ExpressionNode;
  try {
    ast = parse(expression);
  } catch {
    return skip(expression, null, 'unsupported', rawSeed);
  }
  const seed = options.seed ?? deriveSeed('graph', ast, claim);
  const free = [...extractVariables(ast)];
  if (nodeCountExceeds(ast, MAX_NODES)) return skip(formatAst(ast), null, 'too-large', seed);
  if (
    isRelationalNode(ast) ||
    !isPlainVariable(variable) ||
    !isValidWindow(window) ||
    (options.tolerance !== undefined && !isValidTolerance(options.tolerance)) ||
    free.some((name) => name !== variable) ||
    containsFunction(ast, ERF)
  ) {
    return skip(formatAst(ast), null, 'unsupported', seed);
  }
  // Ruling 111: a literal the float cannot hold has no reading as typed, so no point is sampled.
  if (!literalsAreExact(expression)) {
    return inexactLiteralsReceipt(
      { v: 1, operation: 'graph', input, claim },
      expression,
      [SAMPLES],
      OBLIGATIONS,
      rawSeed,
      clock.elapsed(),
    );
  }
  const check = samplesCheck(ast, variable, window, claimed, angleUnit, seed, options, () =>
    clock.exhausted(),
  );
  return graphReceipt(input, claim, formatAst(ast), [check], ast, angleUnit, seed, clock.elapsed());
}

function relationSignsCheck(
  rel: RelationalNode,
  window: Window,
  yWindow: Window,
  claimed: (x: number, y: number) => number,
  angleUnit: AngleUnit,
  seed: string,
  exhausted: () => boolean,
): CheckOutcome {
  const [lo, hi] = window;
  const [ylo, yhi] = yWindow;
  const [lhs, rhs] = rel.args;
  const bounds = {
    lo: formatNumber(lo),
    hi: formatNumber(hi),
    ylo: formatNumber(ylo),
    yhi: formatNumber(yhi),
  };
  const rng = createSeededRandom(`${seed}#graph.relationSigns`);
  let clean = 0;
  let disagreed = false;
  for (let i = 0; i < POINTS; i++) {
    const x = lo + rng() * (hi - lo);
    const y = ylo + rng() * (yhi - ylo);
    const params = { samples: clean, ...bounds };
    if (exhausted()) return skipped(RELATION_SIGNS, params, 'budget');
    const c = sample(claimed, x, y);
    const ctx = { vars: { x, y }, angleUnit };
    const l = evalReal(lhs, ctx);
    const r = evalReal(rhs, ctx);
    const d = l - r;
    const size = Math.max(1, Math.abs(l), Math.abs(r));
    if (!isClean(c) || !isClean(d) || Math.abs(d) <= BOUNDARY_BAND * size) continue;
    clean++;
    // lhs - rhs > 0 for certain when lhs's enclosure lies above rhs's: an exact float comparison.
    const L = evalInterval(lhs, ctx);
    const R = evalInterval(rhs, ctx);
    const above = L.lo > R.hi;
    const below = L.hi < R.lo;
    // Ruling 116: a sign agreement counts only where the enclosures certify that sign (an absorbed
    // term makes the interpreter and the field agree on a wrong side).
    if (Math.sign(c) === Math.sign(d) && (d > 0 ? above : below)) continue;
    disagreed = true;
    if (Math.sign(c) === Math.sign(d) || Math.abs(d) <= FAIL_BAND * size) continue;
    const excludes = c <= 0 ? above : below;
    if (!excludes) continue;
    return failed(
      RELATION_SIGNS,
      { ...params, x: formatNumber(x), y: formatNumber(y) },
      { kind: 'point', at: { x, y }, expected: formatNumber(d), actual: formatNumber(c) },
    );
  }
  const params = { samples: clean, ...bounds };
  if (clean < MIN_CLEAN) return skipped(RELATION_SIGNS, params, 'insufficient-samples');
  if (disagreed) return skipped(RELATION_SIGNS, params, 'inconclusive');
  return passed(RELATION_SIGNS, params, clean);
}

/**
 * Checks the sign field a relation plot shades (`lhs op rhs` in exactly x and y) against the
 * closure it sampled (spec 3.6.2, `graph.relationSigns`; ruling 94). The bands are fixed:
 * `options.tolerance` is not read.
 */
export function verifyRelationSamples(
  relation: string,
  window: Window,
  yWindow: Window,
  claimed: (x: number, y: number) => number,
  options: VerifyOptions = {},
): Receipt {
  const clock = startVerifierBudget(options);
  const bounds = {
    lo: formatNumber(window[0]),
    hi: formatNumber(window[1]),
    ylo: formatNumber(yWindow[0]),
    yhi: formatNumber(yWindow[1]),
  };
  const claim = `[${bounds.lo}, ${bounds.hi}] × [${bounds.ylo}, ${bounds.yhi}]`;
  const input = { relation };
  const angleUnit = options.angleUnit ?? 'rad';
  const skip = (readAs: string, ast: ExpressionNode | null, reason: SkipReason, seed: string) =>
    graphReceipt(
      input,
      claim,
      readAs,
      [skipped(RELATION_SIGNS, { samples: 0, ...bounds }, reason)],
      ast,
      angleUnit,
      seed,
      clock.elapsed(),
    );
  const rawSeed = options.seed ?? `graph|${relation}|${claim}`;
  let rels: RelationalNode[];
  try {
    rels = parseRelationSystem(relation);
  } catch {
    return skip(relation, null, 'unsupported', rawSeed);
  }
  const [rel] = rels;
  if (rel === undefined || rels.length !== 1) return skip(relation, null, 'unsupported', rawSeed);
  const seed = options.seed ?? deriveSeed('graph', rel, claim);
  const readAs = formatAst(rel);
  const free = rel.args.flatMap((side) => [...extractVariables(side)]);
  if (nodeCountExceeds(rel, MAX_NODES)) return skip(readAs, null, 'too-large', seed);
  if (
    !isValidWindow(window) ||
    !isValidWindow(yWindow) ||
    free.some((name) => name !== 'x' && name !== 'y') ||
    containsFunction(rel, ERF)
  ) {
    return skip(readAs, null, 'unsupported', seed);
  }
  // Ruling 111: a literal the float cannot hold has no reading as typed, so no point is sampled.
  if (!literalsAreExact(relation)) {
    return inexactLiteralsReceipt(
      { v: 1, operation: 'graph', input, claim },
      relation,
      [RELATION_SIGNS],
      OBLIGATIONS,
      rawSeed,
      clock.elapsed(),
    );
  }
  const check = relationSignsCheck(rel, window, yWindow, claimed, angleUnit, seed, () =>
    clock.exhausted(),
  );
  return graphReceipt(input, claim, readAs, [check], rel, angleUnit, seed, clock.elapsed());
}

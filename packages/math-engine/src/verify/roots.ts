/**
 * verifyRoots (spec 3.6, 3.6.1, 3.7): a receipt for a root claim about one equation in one variable.
 * The claim type is declared here, not imported (P2): `SolveResult` (solver/solve.ts) is assignable to
 * it, and rootsClaimFromSolveResult is the only function that knows solve()'s output encoding. The
 * parser and the AST are the only inputs shared with the solver; the checks run in step order through
 * an ordered pipeline (ROOT_STEPS) so later steps insert after roots.substitute without touching it.
 * Nothing here throws: unreadable input, a variable that is not a plain symbol, an AST over the entry
 * cap, a bad tolerance and a bad probe window all give a receipt whose checks are skipped.
 */
import type { ExpressionNode } from '../parser/ast';
import {
  createConstantNode,
  createOperatorNode,
  isFunctionNode,
  isOperatorNode,
  isSymbolNode,
} from '../parser/ast';
import {
  extractVariables,
  isRelationalExpression,
  parse,
  parseRelationSystem,
} from '../parser/parser';
import type { TraceParams } from '../trace/step-trace'; // type-only, allowed by the import fence (P2)
import { formatAst, formatNumber, formatRational } from './format';
import {
  compileReal,
  containsFunction,
  evalInterval,
  evalIntervalNodes,
  excludesZero,
  type InterpContext,
  type Interval,
  nonFiniteCause,
  underflowsAnywhere,
} from './interp';
import {
  complexHorner,
  type Dense,
  findWitnessPoint,
  type Poly,
  polyEval,
  polyFromAstChecked,
  polyIsZero,
  univariate,
} from './poly';
import { deriveSeed, isClean, probePoints, startBudget } from './probe';
import { type Rational, rat, toNumber } from './rational';
import {
  type AngleUnit,
  ASSUMPTION_IDS,
  type Assumption,
  type AssumptionId,
  type CheckId,
  type CheckOutcome,
  DEFAULT_BUDGET_MS,
  DEFAULT_SAMPLES,
  MIN_CLEAN_SAMPLES,
  type ObligationId,
  type Receipt,
  type SkipReason,
  type Strength,
  type VerifyOptions,
  type Witness,
} from './types';
import { combineVerdict, skippedFrom } from './verdict';

export interface RootClaim {
  /** Structurally compatible with `Solution` from solver/solve.ts:64 (its `Complex` class has real and imag). */
  readonly value: number | { readonly real: number; readonly imag: number };
  readonly multiplicity?: number;
}

/** Structurally the same union as `SolveResult` (solver/solve.ts:79), so a SolveResult is assignable to it. */
export type RootsClaim =
  | { readonly kind: 'set'; readonly roots: readonly RootClaim[]; readonly complete: boolean }
  | { readonly kind: 'allReals' }
  | { readonly kind: 'none' };

/** The only function that knows solve()'s output encoding (solver/solve.ts:64-82). */
export function rootsClaimFromSolveResult(result: RootsClaim): RootsClaim {
  if (result.kind !== 'set') return { kind: result.kind };
  return {
    kind: 'set',
    roots: result.roots.map(({ value, multiplicity }) => ({
      value: typeof value === 'number' ? value : { real: value.real, imag: value.imag },
      ...(multiplicity === undefined ? {} : { multiplicity }),
    })),
    complete: result.complete,
  };
}

/** A value object with imag === 0 is the real claim `real`. */
function asParts(v: RootClaim['value']): { readonly re: number; readonly im: number } {
  return typeof v === 'number' ? { re: v, im: 0 } : { re: v.real, im: v.imag };
}

function formatClaimValue(v: RootClaim['value']): string {
  const { re, im } = asParts(v);
  if (im === 0) return formatNumber(re);
  const imag = `${formatNumber(Math.abs(im))}i`;
  if (re === 0) return im < 0 ? `-${imag}` : imag;
  return `${formatNumber(re)} ${im < 0 ? '-' : '+'} ${imag}`;
}

const claimValues = (claim: RootsClaim): readonly RootClaim['value'][] =>
  claim.kind === 'set' ? claim.roots.map((r) => r.value) : [];

const isComplexValue = (v: RootClaim['value']): boolean => asParts(v).im !== 0;

/** The label Task 17 and Plan 3 pick the claim's wording by (P15). */
export function claimKindLabel(
  claim: RootsClaim,
): 'complete' | 'completeComplex' | 'some' | 'allReals' | 'none' {
  if (claim.kind !== 'set') return claim.kind;
  if (!claim.complete) return 'some';
  return claim.roots.some((r) => isComplexValue(r.value)) ? 'completeComplex' : 'complete';
}

/** The claim in plain text (contract 4), with the actual variable name. */
function claimTextOf(claim: RootsClaim, variable: string): string {
  if (claim.kind === 'allReals') return `every real ${variable}`;
  if (claim.kind === 'none') return 'no real solution';
  if (claim.roots.length === 0) {
    return claim.complete
      ? `${variable}: no solution (all real solutions)`
      : `${variable}: none found (solutions found)`;
  }
  const suffix = !claim.complete
    ? ' (solutions found)'
    : claim.roots.some((r) => isComplexValue(r.value))
      ? ' (all solutions, complex included)'
      : ' (all real solutions)';
  return `${variable} = ${claim.roots.map((r) => formatClaimValue(r.value)).join(', ')}${suffix}`;
}

/** Spec 3.6.1: the obligations a claim kind asks for. */
function obligationsOf(claim: RootsClaim): readonly ObligationId[] {
  switch (claim.kind) {
    case 'set':
      return claim.complete
        ? ['roots.wellFormed', 'roots.members', 'roots.complete']
        : ['roots.wellFormed', 'roots.members'];
    case 'allReals':
      return ['roots.wellFormed', 'roots.identity'];
    case 'none':
      return ['roots.wellFormed', 'roots.complete'];
  }
}

/**
 * The input read as solve's toZeroForm reads it (solver/solve.ts): a single `=` relation gives
 * F = lhs - rhs; text without a relation is F with rhs 0. null (never a throw) when the text is
 * unreadable: empty or blank text (controller ruling 37), a parse error, an inequality, a chain or
 * several relations.
 */
export function readEquation(text: string): {
  readonly lhs: ExpressionNode;
  readonly rhs: ExpressionNode;
  readonly F: ExpressionNode;
} | null {
  if (text.trim() === '') return null;
  try {
    if (!isRelationalExpression(text)) {
      const F = parse(text);
      return { lhs: F, rhs: createConstantNode(0), F };
    }
    const relations = parseRelationSystem(text);
    const [relation] = relations;
    if (relations.length !== 1 || relation === undefined || relation.op !== '=') return null;
    const [lhs, rhs] = relation.args;
    return { lhs, rhs, F: createOperatorNode('-', 'subtract', [lhs, rhs]) };
  } catch {
    // The parser throws ParseError (and the math.js parser can throw on input it rejects); every
    // such input is unreadable, which the receipt reports instead of throwing.
    return null;
  }
}

/** The entry cap on F (revision ruling 32; the polyFromAst node cap). */
const MAX_NODES = 1024;

/** True when the AST has more than `limit` nodes. Explicit stack, no recursion; stops past the limit. */
function nodeCountExceeds(ast: ExpressionNode, limit: number): boolean {
  const stack: ExpressionNode[] = [ast];
  let count = 0;
  for (let node = stack.pop(); node !== undefined; node = stack.pop()) {
    if (++count > limit) return true;
    for (const child of node.args ?? []) stack.push(child);
  }
  return false;
}

/** The top-level `+` and binary `-` chain of `ast` as terms (no expansion; unary minus is a term). */
function chainTerms(ast: ExpressionNode): readonly ExpressionNode[] {
  const terms: ExpressionNode[] = [];
  const stack: ExpressionNode[] = [ast];
  for (let node = stack.pop(); node !== undefined; node = stack.pop()) {
    if (isOperatorNode(node) && (node.op === '+' || node.op === '-')) stack.push(...node.args);
    else terms.push(node);
  }
  return terms;
}

const TRIG: ReadonlySet<string> = new Set([
  'sin',
  'cos',
  'tan',
  'sec',
  'csc',
  'cot',
  'asin',
  'acos',
  'atan',
  'asec',
  'acsc',
  'acot',
]);
const LOG: ReadonlySet<string> = new Set(['log']);
const NON_ANALYTIC: ReadonlySet<string> = new Set(['floor', 'ceil', 'round']);

interface RootsContext {
  readonly F: ExpressionNode;
  readonly variable: string;
  readonly claim: RootsClaim;
  readonly options: VerifyOptions;
  readonly angleUnit: AngleUnit;
  readonly seed: string;
  readonly f: (x: number) => number; // compileReal(F, variable, { angleUnit })
  readonly termScale: (x: number) => number; // T
  readonly poly: Poly | null; // polyFromAstChecked(F).poly, or null
  readonly polyReason: 'not-polynomial' | 'too-large' | null; // its reason when poly is null (ruling 32)
  readonly dense: Dense | null; // univariate(poly, variable) when poly is univariate in variable
  readonly freeVariables: readonly string[]; // rule 6
  readonly claimText: string;
}

interface PipelineState {
  readonly outcomes: Map<CheckId, CheckOutcome>;
  /** Task 10: the chosen step-5 bracket per distinct real claim, keyed by the claim's index in claim order. */
  readonly brackets: Map<number, { readonly lo: Rational; readonly hi: Rational }>;
}

interface RootsStep {
  readonly id: CheckId;
  readonly obligations: readonly ObligationId[];
  readonly strength: Strength;
  readonly applies: (ctx: RootsContext, state: PipelineState) => boolean;
  readonly skipParams: (ctx: RootsContext) => TraceParams; // the params of a skipped outcome
  readonly run: (ctx: RootsContext, state: PipelineState) => CheckOutcome;
}

const base = (step: RootsStep, params: TraceParams, samples?: number) => ({
  checkId: step.id,
  obligations: step.obligations,
  strength: step.strength,
  params,
  ...(samples === undefined ? {} : { samples }),
});

const passed = (step: RootsStep, params: TraceParams, samples?: number): CheckOutcome => ({
  ...base(step, params, samples),
  status: 'pass',
});

const failed = (
  step: RootsStep,
  params: TraceParams,
  witness: Witness,
  samples?: number,
): CheckOutcome => ({ ...base(step, params, samples), status: 'fail', witness });

const skipped = (
  step: RootsStep,
  params: TraceParams,
  reason: SkipReason,
  samples?: number,
): CheckOutcome => ({ ...base(step, params, samples), status: 'skipped', reason });

const pointAt = (ctx: RootsContext, x: number): InterpContext => ({
  vars: { [ctx.variable]: x },
  angleUnit: ctx.angleUnit,
});

const tolOf = (ctx: RootsContext): number => ctx.options.tolerance ?? 1e-9;

/** A given options.tolerance is shown on the checks it governs (controller ruling 37, P5). */
const toleranceParam = (ctx: RootsContext): TraceParams =>
  ctx.options.tolerance === undefined ? {} : { tolerance: formatNumber(ctx.options.tolerance) };

/** 2^-1022, the smallest normal double (controller rulings 22 and 38). */
const MIN_NORMAL = 2 ** -1022;

const isFiniteInterval = (i: Interval): boolean => Number.isFinite(i.lo) && Number.isFinite(i.hi);

/**
 * Rule (ii) and step 3's pass (revision ruling 30, controller ruling 35): abs(F(x)) within the pass
 * tolerance passTol(x) = tol * T(x), no floor; the point enclosure of F at x finite and inside
 * [-passTol, passTol], so the true residual at the float x is within it, not only the rounded one
 * (`2*(x + 10^20 - 10^20)` at 5000 rounds to 0); and no operation of F underflowed at x. A
 * non-finite passTol (the term sum overflowed) is no evidence: Infinity would admit every residual.
 * The enclosure bound has a slack of 2^-1022 (controller ruling 38): evalInterval widens an exact 0
 * by a few subnormal ulps, and at an exact root F = T = 0 makes passTol 0 (`x^2 = 0` at 0).
 */
function withinPassTol(ctx: RootsContext, v: number, x: number): boolean {
  const passTol = tolOf(ctx) * ctx.termScale(x);
  if (!Number.isFinite(passTol) || Math.abs(v) > passTol) return false;
  const e = evalInterval(ctx.F, pointAt(ctx, x));
  return (
    isFiniteInterval(e) &&
    Math.max(Math.abs(e.lo), Math.abs(e.hi)) <= passTol + MIN_NORMAL &&
    !underflowsAnywhere(ctx.F, pointAt(ctx, x))
  );
}

/**
 * The functions of the parser's MathFunction union (parser/ast.ts) that jump inside their domain
 * (controller ruling 34): the step functions and the integer-domain ones. The operator `%` jumps too.
 * A finite enclosure does not reveal their jumps (`floor(x) - 0.5` over [1 - h, 1 + h] is [-0.5, 0.5]).
 */
const DISCONTINUOUS_FUNCTIONS: ReadonlySet<string> = new Set([
  'floor',
  'ceil',
  'round',
  'factorial',
  'nCr',
  'nPr',
]);

/**
 * The continuity certificate of a sign change over the cell [lo, hi] (controller ruling 34): F calls
 * none of DISCONTINUOUS_FUNCTIONS and has no `%`, and every node's evalInterval enclosure with the
 * variable bound to the cell is finite (not NaN), so every operation is defined and continuous on the
 * cell (evalInterval gives an infinite enclosure for an argument partly outside a domain, and for a
 * divisor or a tangent argument meeting a pole). A whole-F enclosure is not enough: atan(1/(x - 1))
 * is bounded over a cell around 1 while 1/(x - 1) is not. One post-order pass per cell
 * (evalIntervalNodes, controller ruling 40): O(n) interval operations, never O(n^2).
 */
function continuousOver(ctx: RootsContext, lo: number, hi: number): boolean {
  if (hasDiscontinuity(ctx.F)) return false;
  const cell: InterpContext = { vars: { [ctx.variable]: { lo, hi } }, angleUnit: ctx.angleUnit };
  for (const enclosure of evalIntervalNodes(ctx.F, cell).values()) {
    if (!isFiniteInterval(enclosure)) return false;
  }
  return true;
}

/** True when F calls one of DISCONTINUOUS_FUNCTIONS or uses `%` (iterative, O(n)). */
function hasDiscontinuity(F: ExpressionNode): boolean {
  const stack: ExpressionNode[] = [F];
  for (let node = stack.pop(); node !== undefined; node = stack.pop()) {
    if (isFunctionNode(node) && DISCONTINUOUS_FUNCTIONS.has(node.fn)) return true;
    if (isOperatorNode(node) && node.op === '%') return true;
    stack.push(...(node.args ?? []));
  }
  return false;
}

/** The residual scale of every fail precondition (controller ruling 21): tol * max(1, T(x)). */
const resScale = (ctx: RootsContext, x: number): number =>
  tolOf(ctx) * Math.max(1, ctx.termScale(x));

/** Step 1: every claimed value (both parts of a complex one) is a finite number. */
const finiteStep: RootsStep = {
  id: 'roots.finite',
  obligations: ['roots.wellFormed'],
  strength: 'exact',
  applies: () => true,
  skipParams: (ctx) => ({ count: claimValues(ctx.claim).length }),
  run(ctx) {
    const values = claimValues(ctx.claim);
    const count = values.length;
    for (const v of values) {
      const { re, im } = asParts(v);
      for (const part of [re, im]) {
        if (Number.isFinite(part)) continue;
        const actual = formatNumber(part);
        return failed(
          finiteStep,
          { count, value: actual },
          {
            kind: 'value',
            expected: 'a finite number',
            actual,
          },
        );
      }
    }
    return passed(finiteStep, { count });
  },
};

/** Step 2: F is the zero polynomial, or an integer point where it is not refutes allReals. */
const identicallyZeroStep: RootsStep = {
  id: 'roots.identicallyZero',
  obligations: ['roots.identity'],
  strength: 'exact',
  applies: (ctx) => ctx.claim.kind === 'allReals',
  skipParams: () => ({}),
  run(ctx) {
    const { poly } = ctx;
    if (poly === null) {
      return skipped(
        identicallyZeroStep,
        {},
        ctx.polyReason === 'too-large' ? 'too-large' : 'unsupported',
      );
    }
    if (polyIsZero(poly)) return passed(identicallyZeroStep, {});
    const at = findWitnessPoint([ctx.variable], (point) => polyEval(poly, point).n !== 0n);
    const k = at?.[ctx.variable];
    if (at === null || k === undefined) return skipped(identicallyZeroStep, {}, 'inconclusive');
    // k is an integer of absolute value at most 10^6 (findWitnessPoint), so BigInt(k) is exact.
    const actual = formatRational(polyEval(poly, { [ctx.variable]: rat(BigInt(k)) }));
    return failed(
      identicallyZeroStep,
      { x: formatNumber(k), actual },
      {
        kind: 'point',
        at,
        expected: '0',
        actual,
      },
    );
  },
};

/** The probe window of step 3 (3.7 "Windows"). */
const probeWindow = (ctx: RootsContext): readonly [number, number] => ctx.options.domain ?? [-5, 5];

/** Step 3: F vanishes at every clean probe point of the window. */
const allRealsProbeStep: RootsStep = {
  id: 'roots.allRealsProbe',
  obligations: ['roots.identity'],
  strength: 'numeric',
  applies: (ctx) => ctx.claim.kind === 'allReals',
  skipParams: (ctx) => {
    const [lo, hi] = probeWindow(ctx);
    return { samples: 0, lo: formatNumber(lo), hi: formatNumber(hi), ...toleranceParam(ctx) };
  },
  run(ctx) {
    const window = probeWindow(ctx);
    const lo = formatNumber(window[0]);
    const hi = formatNumber(window[1]);
    const tolerance = toleranceParam(ctx);
    const points = probePoints(
      { variables: [ctx.variable], count: ctx.options.samples ?? DEFAULT_SAMPLES, window },
      ctx.seed,
      allRealsProbeStep.id,
    );
    let clean = 0;
    let exceeded = false;
    for (const point of points) {
      const x = point[ctx.variable] ?? Number.NaN;
      const v = ctx.f(x);
      const fail = (actual: string): CheckOutcome =>
        failed(
          allRealsProbeStep,
          { samples: clean, lo, hi, ...tolerance, x: formatNumber(x), actual },
          { kind: 'point', at: { [ctx.variable]: x }, expected: '0', actual },
          clean,
        );
      if (!Number.isFinite(v)) {
        const cause = nonFiniteCause(ctx.F, pointAt(ctx, x));
        if (cause === 'domain' || cause === 'pole') return fail('undefined');
        continue; // 'overflow' and 'unresolved' are non-structural: the point is dropped
      }
      if (!isClean(v)) continue;
      clean++;
      if (
        Math.abs(v) > 1e3 * resScale(ctx, x) &&
        excludesZero(evalInterval(ctx.F, pointAt(ctx, x)))
      ) {
        return fail(formatNumber(v));
      }
      if (!withinPassTol(ctx, v, x)) exceeded = true;
    }
    const params = { samples: clean, lo, hi, ...tolerance };
    if (clean < MIN_CLEAN_SAMPLES)
      return skipped(allRealsProbeStep, params, 'insufficient-samples', clean);
    if (exceeded || containsFunction(ctx.F, NON_ANALYTIC)) {
      return skipped(allRealsProbeStep, params, 'inconclusive', clean);
    }
    return passed(allRealsProbeStep, params, clean);
  },
};

type Decision =
  | { readonly kind: 'pass' }
  | { readonly kind: 'undecided' }
  | { readonly kind: 'fail'; readonly actual: string };

const PASS: Decision = { kind: 'pass' };
const UNDECIDED: Decision = { kind: 'undecided' };

/** Step 4 rules (i) to (v) for a finite real claim r. */
function decideReal(ctx: RootsContext, r: number): Decision {
  const v = ctx.f(r);
  if (!Number.isFinite(v)) {
    // (i) Structural only with a domain error or a proved pole (ruling 31).
    const cause = nonFiniteCause(ctx.F, pointAt(ctx, r));
    return cause === 'domain' || cause === 'pole'
      ? { kind: 'fail', actual: 'undefined' }
      : UNDECIDED;
  }
  if (withinPassTol(ctx, v, r)) return PASS; // (ii)
  // (iii) A sign change within h on both sides, with abs(F) growing away from r, over a cell
  // [r - 4h, r + 4h] on which F is certified continuous (controller ruling 34).
  const h = 1e-9 * Math.max(1, Math.abs(r));
  const below = ctx.f(r - h);
  const above = ctx.f(r + h);
  if (
    Number.isFinite(below) &&
    Number.isFinite(above) &&
    Math.sign(below) * Math.sign(above) === -1 &&
    Math.max(Math.abs(below), Math.abs(above)) <=
      Math.min(Math.abs(ctx.f(r - 4 * h)), Math.abs(ctx.f(r + 4 * h))) &&
    continuousOver(ctx, r - 4 * h, r + 4 * h)
  ) {
    return PASS;
  }
  // (iv) Refute when abs(F(r)) is above 1e3 times the residual scale, the point enclosure excludes
  // 0, and the enclosure over the cell [r - h, r + h] excludes 0 (controller ruling 36) or is
  // unbounded with F finite at both r - h and r + h and largest in absolute value at r (rulings 39
  // and 41). An unbounded cell enclosure does not prove a pole: interval dependency overestimates
  // too. A domain edge leaves one end undefined (`sqrt(x - 1) = 0` at 1 + 1e-11), and dependency
  // with a root nearby leaves F smaller at r than at an end; both stay undecided. The float nearest
  // pi/2 for tan peaks at 1.6e16 against about 6e8 at the ends and is refuted.
  if (Math.abs(v) > 1e3 * resScale(ctx, r) && excludesZero(evalInterval(ctx.F, pointAt(ctx, r)))) {
    const near = evalInterval(ctx.F, {
      vars: { [ctx.variable]: { lo: r - h, hi: r + h } },
      angleUnit: ctx.angleUnit,
    });
    const peaksAtClaim =
      !isFiniteInterval(near) &&
      Number.isFinite(below) &&
      Number.isFinite(above) &&
      Math.abs(v) > Math.max(Math.abs(below), Math.abs(above));
    if (excludesZero(near) || peaksAtClaim) {
      return { kind: 'fail', actual: formatNumber(v) };
    }
  }
  return UNDECIDED; // (v)
}

/**
 * Step 4 for a complex claim z with F polynomial: the complex Horner residual within tol times the
 * term sum (tol = options.tolerance ?? 1e-9, controller ruling 37; no floor, ruling 30), every
 * nonzero term i >= 1 a normal float unless z = 0 (controller ruling 22), and both the residual and
 * the term sum finite (ruling 32).
 */
function decideComplex(dense: Dense, re: number, im: number, tol: number): Decision {
  const w = complexHorner(dense, { re, im });
  const residual = Math.hypot(w.re, w.im);
  const absZ = Math.hypot(re, im);
  let termSum = 0;
  for (const [i, a] of dense.entries()) {
    if (a.n === 0n) continue;
    const term = Math.abs(toNumber(a)) * absZ ** i;
    if (i >= 1 && absZ !== 0 && term < MIN_NORMAL) return UNDECIDED;
    termSum += term;
  }
  return Number.isFinite(residual) && Number.isFinite(termSum) && residual <= tol * termSum
    ? PASS
    : UNDECIDED;
}

/** Step 4: substitute each claimed root. */
const substituteStep: RootsStep = {
  id: 'roots.substitute',
  obligations: ['roots.members'],
  strength: 'numeric',
  applies: (ctx) => ctx.claim.kind === 'set',
  skipParams: (ctx) => ({ count: claimValues(ctx.claim).length, ...toleranceParam(ctx) }),
  run(ctx) {
    const values = claimValues(ctx.claim);
    const line = substituteStep.skipParams(ctx);
    if (values.length === 0) return skipped(substituteStep, line, 'unsupported');
    const { dense } = ctx;
    if (dense === null && values.some(isComplexValue)) {
      return skipped(
        substituteStep,
        line,
        ctx.polyReason === 'too-large' ? 'too-large' : 'unsupported',
      );
    }
    let undecided = false;
    for (const v of values) {
      const { re, im } = asParts(v);
      if (!Number.isFinite(re) || !Number.isFinite(im)) {
        undecided = true; // roots.finite already failed it
        continue;
      }
      const decision =
        im === 0
          ? decideReal(ctx, re)
          : dense === null
            ? UNDECIDED
            : decideComplex(dense, re, im, tolOf(ctx));
      if (decision.kind === 'fail') {
        return failed(
          substituteStep,
          { ...line, x: formatNumber(re), actual: decision.actual },
          {
            kind: 'point',
            at: { [ctx.variable]: re },
            expected: '0',
            actual: decision.actual,
          },
        );
      }
      if (decision.kind === 'undecided') undecided = true;
    }
    return undecided ? skipped(substituteStep, line, 'inconclusive') : passed(substituteStep, line);
  },
};

const ROOT_STEPS: readonly RootsStep[] = [
  finiteStep,
  identicallyZeroStep,
  allRealsProbeStep,
  substituteStep,
];

/** The skip reasons that mean a numeric check computed with float64 (contract 7). */
const RAN_REASONS: ReadonlySet<SkipReason> = new Set([
  'inconclusive',
  'insufficient-samples',
  'unstable',
]);

/** Contract 7: the assumptions of a computed receipt, in ASSUMPTION_IDS order. */
function assumptionsOf(
  F: ExpressionNode,
  claim: RootsClaim,
  options: VerifyOptions,
  checks: readonly CheckOutcome[],
): readonly Assumption[] {
  const present = new Set<AssumptionId>(['domain.real']);
  if (containsFunction(F, TRIG)) {
    present.add(options.angleUnit === 'deg' ? 'angle.degrees' : 'angle.radians');
  }
  if (containsFunction(F, LOG)) present.add('log.natural');
  const numericRan = checks.some(
    (c) =>
      c.strength === 'numeric' &&
      (c.status === 'pass' || c.status === 'fail' || RAN_REASONS.has(c.reason)),
  );
  if (numericRan) present.add('precision.float64');
  if (claim.kind === 'set' && !claim.complete) present.add('claim.some');
  return ASSUMPTION_IDS.filter((id) => present.has(id)).map((id) => ({ id, params: {} }));
}

/** A context for deciding which checks apply without evaluating F (contract 2a): poly and dense null. */
function inertContext(
  F: ExpressionNode,
  variable: string,
  claim: RootsClaim,
  options: VerifyOptions,
  seed: string,
  claimText: string,
): RootsContext {
  return {
    F,
    variable,
    claim,
    options,
    angleUnit: options.angleUnit ?? 'rad',
    seed,
    f: () => Number.NaN,
    termScale: () => Number.NaN,
    poly: null,
    polyReason: null,
    dense: null,
    freeVariables: [],
    claimText,
  };
}

const emptyState = (): PipelineState => ({ outcomes: new Map(), brackets: new Map() });

/** The variable reads back as itself: parse(variable) is a symbol of exactly that name (ruling 37). */
function isPlainVariable(variable: string): boolean {
  try {
    const node = parse(variable);
    return isSymbolNode(node) && node.name === variable;
  } catch {
    return false; // a ParseError: not a variable name
  }
}

/** The largest accepted options.tolerance (controller ruling 37): a looser pass is no evidence. */
const MAX_TOLERANCE = 1e-6;

const isValidTolerance = (t: number): boolean => Number.isFinite(t) && t > 0 && t <= MAX_TOLERANCE;

/** A probe window: finite ends, lo < hi and a finite width (controller ruling 37). */
const isValidWindow = ([lo, hi]: readonly [number, number]): boolean =>
  Number.isFinite(lo) && Number.isFinite(hi) && lo < hi && Number.isFinite(hi - lo);

export function verifyRoots(
  equation: string,
  variable: string,
  claim: RootsClaim,
  options: VerifyOptions = {},
): Receipt {
  const clock = startBudget(
    options.budgetMs ?? DEFAULT_BUDGET_MS,
    options.now ?? (() => performance.now()),
  );
  const claimText = claimTextOf(claim, variable);
  const obligations = obligationsOf(claim);
  const envelope: Pick<Receipt, 'v' | 'operation' | 'input' | 'claim'> = {
    v: 1,
    operation: 'solve',
    input: { equation, variable },
    claim: claimText,
  };
  const rawSeed = options.seed ?? `solve|${equation}|${claimText}`;

  /** A receipt in which nothing evaluated F: readAs is the raw text (contracts 2 and 2a). */
  const unevaluated = (checks: readonly CheckOutcome[]): Receipt => {
    const combined = combineVerdict(checks, obligations);
    return {
      ...envelope,
      readAs: equation,
      verdict: combined.verdict,
      obligations: combined.obligations,
      checks: combined.checks,
      assumptions: [{ id: 'domain.real', params: {} }],
      seed: rawSeed,
      elapsedMs: clock.elapsed(),
    };
  };

  const read = isPlainVariable(variable) ? readEquation(equation) : null;
  if (read === null) {
    return unevaluated([skipped(finiteStep, { count: claimValues(claim).length }, 'unsupported')]);
  }
  const { lhs, rhs, F } = read;

  // Entry gates (contract 2a): nothing below them evaluates F.
  const gate: SkipReason | null = nodeCountExceeds(F, MAX_NODES)
    ? 'too-large'
    : (options.tolerance !== undefined && !isValidTolerance(options.tolerance)) ||
        (options.domain !== undefined && !isValidWindow(options.domain))
      ? 'unsupported'
      : null;
  if (gate !== null) {
    const inert = inertContext(F, variable, claim, options, rawSeed, claimText);
    const state = emptyState();
    return unevaluated(
      ROOT_STEPS.filter((step) => step.applies(inert, state)).map((step) =>
        skipped(step, step.skipParams(inert), gate),
      ),
    );
  }

  const angleUnit = options.angleUnit ?? 'rad';
  const terms = [...chainTerms(lhs), ...chainTerms(rhs)].map((term) =>
    compileReal(term, variable, { angleUnit }),
  );
  const built = polyFromAstChecked(F);
  const poly = 'poly' in built ? built.poly : null;
  const ctx: RootsContext = {
    F,
    variable,
    claim,
    options,
    angleUnit,
    seed: options.seed ?? deriveSeed('solve', F, claimText),
    f: compileReal(F, variable, { angleUnit }),
    termScale: (x) => terms.reduce((sum, term) => sum + Math.abs(term(x)), 0),
    poly,
    polyReason: 'poly' in built ? null : built.reason,
    dense: poly === null ? null : univariate(poly, variable),
    freeVariables: [...extractVariables(F)].filter((name) => name !== variable),
    claimText,
  };

  const state = emptyState();
  const checks: CheckOutcome[] = [];
  let budgetHit = false;
  for (const step of ROOT_STEPS) {
    if (!step.applies(ctx, state)) continue;
    budgetHit ||= clock.exhausted();
    const outcome = budgetHit
      ? skipped(step, step.skipParams(ctx), 'budget')
      : ctx.freeVariables.length > 0 && step.id !== 'roots.finite'
        ? skipped(step, step.skipParams(ctx), 'unsupported')
        : step.run(ctx, state);
    state.outcomes.set(step.id, outcome);
    checks.push(outcome);
  }

  // P6: a budget skip may only lower a verdict, so a numeric fail on an obligation of a
  // budget-skipped exact check is no longer allowed to refute (combineVerdict rule 1a could not run).
  const cut = new Set<ObligationId>(
    checks
      .filter((c) => c.status === 'skipped' && c.reason === 'budget' && c.strength === 'exact')
      .flatMap((c) => c.obligations),
  );
  const settled = checks.map((c) =>
    c.status === 'fail' && c.strength === 'numeric' && c.obligations.some((id) => cut.has(id))
      ? skippedFrom(c, 'budget')
      : c,
  );

  const combined = combineVerdict(settled, obligations);
  return {
    ...envelope,
    readAs: `${formatAst(lhs)} = ${formatAst(rhs)}`,
    verdict: combined.verdict,
    obligations: combined.obligations,
    checks: combined.checks,
    assumptions: assumptionsOf(F, claim, options, combined.checks),
    seed: ctx.seed,
    elapsedMs: clock.elapsed(),
  };
}

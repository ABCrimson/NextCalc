/**
 * verifyRoots (spec 3.6, 3.6.1, 3.7): a receipt for a root claim about one equation in one variable.
 * The claim type is declared here, not imported (P2): `SolveResult` (solver/solve.ts) is assignable to
 * it, and rootsClaimFromSolveResult is the only function that knows solve()'s output encoding. The
 * parser and the AST are the only inputs shared with the solver; the checks run in step order through
 * an ordered pipeline (ROOT_STEPS): steps 1 to 4, then exact isolation, the Sturm count and the sign
 * scan (steps 5 to 7), after which certifiedRoots reads the step-5 brackets and the verdict.
 * Nothing here throws: unreadable input, a variable that is not a plain symbol, an AST over the entry
 * cap, a bad tolerance and a bad probe window all give a receipt whose checks are skipped.
 */
import type { ExpressionNode } from '../parser/ast';
import {
  createConstantNode,
  createOperatorNode,
  isConstantNode,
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
  MIN_NORMAL,
  nonFiniteCause,
  underflowsAnywhere,
} from './interp';
import {
  complexHorner,
  countRealRoots,
  type Dense,
  type DiskRadius,
  denseDegree,
  denseDerivative,
  denseDivide,
  denseEnclosure,
  denseEval,
  denseTrim,
  diskOffAxis,
  disksDisjoint,
  diskWithin,
  findWitnessPoint,
  type Gaussian,
  hornerEnclosure,
  nodeCountExceeds,
  type Poly,
  polyEval,
  polyFromAstChecked,
  polyGcd,
  polyIsZero,
  rootDisk,
  STURM_MAX_BITS,
  STURM_MAX_DEGREE,
  sturmSequence,
  univariate,
} from './poly';
import { deriveSeed, isClean, probePoints, startBudget } from './probe';
import {
  add,
  cmp,
  div,
  exactRational,
  mul,
  type Rational,
  rat,
  rationalFromNumber,
  sub,
  toNumber,
} from './rational';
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
  /** The exact kernel of steps 5 to 7, computed once on first use (one capped sturmSequence call). */
  readonly exact: () => ExactKernel;
  /**
   * G = F / gcd(F, F'), the square-free part, computed once on first use (controller ruling 62: step 4's
   * complex pass and step 6 share it). null when F is not a univariate polynomial, is the zero
   * polynomial, or the gcd stopped at STURM_MAX_BITS.
   */
  readonly squareFree: () => Dense | null;
  /** The budget clock (contract 9), read by step 4 before each exact disk (controller ruling 83). */
  readonly exhausted: () => boolean;
}

function squareFreeOf(dense: Dense | null): Dense | null {
  if (dense === null || denseDegree(dense) < 0) return null;
  const g = polyGcd(dense, denseDerivative(dense), STURM_MAX_BITS);
  return g === null ? null : denseDivide(dense, g).q;
}

/**
 * What the exact kernels of steps 5 and 6 may use (Task 10 shared rules). `zero`: F is the zero
 * polynomial, tested first so sturmSequence never sees it (its precondition). `skip`: F is not a
 * univariate polynomial (`unsupported`, or `too-large` when a polyFromAstChecked size cap made it
 * so, revision ruling 32), its degree is above STURM_MAX_DEGREE, or the Sturm sequence stopped at
 * STURM_MAX_BITS (controller ruling 33): never read as "no roots".
 */
type ExactKernel =
  | { readonly kind: 'ready'; readonly dense: Dense; readonly seq: readonly Dense[] }
  | { readonly kind: 'zero' }
  | { readonly kind: 'skip'; readonly reason: 'unsupported' | 'too-large' };

function exactKernelOf(dense: Dense | null, polyReason: RootsContext['polyReason']): ExactKernel {
  if (dense === null) {
    return { kind: 'skip', reason: polyReason === 'too-large' ? 'too-large' : 'unsupported' };
  }
  const degree = denseDegree(dense);
  if (degree < 0) return { kind: 'zero' };
  if (degree > STURM_MAX_DEGREE) return { kind: 'skip', reason: 'too-large' };
  const seq = sturmSequence(dense, STURM_MAX_BITS);
  return seq === null ? { kind: 'skip', reason: 'too-large' } : { kind: 'ready', dense, seq };
}

/** compute() on the first call only. */
function once<T>(compute: () => T): () => T {
  let cell: { readonly value: T } | undefined;
  return () => {
    cell ??= { value: compute() };
    return cell.value;
  };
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

const isFiniteInterval = (i: Interval): boolean => Number.isFinite(i.lo) && Number.isFinite(i.hi);

/**
 * The shared part of rule (ii) and step 3's pass (revision ruling 30, controller ruling 35, revision
 * ruling 36 (a)): abs(F(x)) within the pass tolerance passTol(x) = tol * T(x), no floor; the point
 * enclosure E of F at x finite, inside [-passTol, passTol], so the true residual at the float x is
 * within it, not only the rounded one (`2*(x + 10^20 - 10^20)` at 5000 rounds to 0), and holding 0
 * (revision ruling 36 (a): a residual certified away from 0 is no zero, however small against the
 * term scale: `sin(x) + 10^9 = 10^9` at 0.5); and no operation of F underflowed at x. A non-finite
 * passTol (the term sum overflowed) is no evidence: Infinity would admit every residual. The
 * enclosure bound has a slack of 2^-1022 (controller ruling 38): evalInterval widens an exact 0 by a
 * few subnormal ulps, and at an exact root F = T = 0 makes passTol 0 (`x^2 = 0` at 0). Returns E when
 * every condition holds, else null; rule (ii) adds the localization of revision ruling 36 (b).
 */
function withinPassTol(ctx: RootsContext, v: number, x: number): Interval | null {
  const passTol = tolOf(ctx) * ctx.termScale(x);
  if (!Number.isFinite(passTol) || Math.abs(v) > passTol) return null;
  const e = evalInterval(ctx.F, pointAt(ctx, x));
  return isFiniteInterval(e) &&
    Math.max(Math.abs(e.lo), Math.abs(e.hi)) <= passTol + MIN_NORMAL &&
    holdsZero(e) &&
    !underflowsAnywhere(ctx.F, pointAt(ctx, x))
    ? e
    : null;
}

/**
 * The localization of rule (ii) (revision ruling 36 (b), refined by controller rulings 76 and 80): a
 * pass at r locates a root only through a certified sign change of a continuous F within d = h(r) =
 * 1e-9·max(1, abs(r)), the width of rule (iii) and of a non-real claim's membership radius (the 1e-4
 * zone only keeps a claim from being refuted: `sin(x) + 10^11 - 10^11 = 0` at 1e-5 changes sign
 * across +-1e-4 and is no root): r - d and r + d are finite floats, the point
 * enclosures of F there are finite and exclude 0 with opposite signs, and F is certified continuous
 * on [r - d, r + d] (continuousOver, the cell certificate of rule (iii)). Same-sign sides locate
 * nothing (`x^2 + 10^-18 + 0.1*cos(x)^0 - 0.1 = 0` at 0 has a positive minimum below its enclosure
 * width), and a domain-edge side gives no sign (`sqrt(x) + 10^-18 + 0.1 - 0.1 = 0` at 0). A residual
 * that is small only against cancelling terms, or zero only because the floats cannot see F
 * (`sin(x) + 10^20 - 10^20 = 0`, `tanh(x) = 1` at 25.8), stays unsigned beside r too.
 */
function localized(ctx: RootsContext, r: number): boolean {
  const d = hOf(r);
  const lo = r - d;
  const hi = r + d;
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return false;
  const below = evalInterval(ctx.F, pointAt(ctx, lo));
  const above = evalInterval(ctx.F, pointAt(ctx, hi));
  if (!isFiniteInterval(below) || !isFiniteInterval(above)) return false;
  const signChange = (below.hi < 0 && above.lo > 0) || (below.lo > 0 && above.hi < 0);
  return signChange && continuousOver(ctx, lo, hi);
}

/**
 * Step 3's pass at a clean probe x: withinPassTol, and the point enclosure within the absolute
 * tolerance tol·min(1, T(x)) (controller ruling 81). An all-reals claim has no localization, so a
 * residual small only against large cancelling terms locates nothing: `sin(x) + 10^40 - 10^40 = 0`
 * rounds to 0 at every probe with an enclosure of about ±6e24, within 1e-9·T = 2e31. The slack of
 * 2^-1022 is controller ruling 38's.
 */
function identityPass(ctx: RootsContext, v: number, x: number): boolean {
  const e = withinPassTol(ctx, v, x);
  const cap = tolOf(ctx) * Math.min(1, ctx.termScale(x));
  return e !== null && Math.max(Math.abs(e.lo), Math.abs(e.hi)) <= cap + MIN_NORMAL;
}

/** E lies within the exact-zero slack [-2^-1022, 2^-1022] (controller ruling 38). */
const withinSlack = (e: Interval): boolean =>
  Math.max(Math.abs(e.lo), Math.abs(e.hi)) <= MIN_NORMAL;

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
 * is bounded over a cell around 1 while 1/(x - 1) is not. Nor is a finite `^` enough (controller
 * ruling 57): powI's corner hull encloses 0^0 = 1 and 0^e = 0, yet u^v jumps at u = 0, v = 0, so a
 * `^` whose base and exponent enclosures both contain 0 fails the certificate unless the exponent
 * enclosure is a single point (x^2 and x^0 stay certified). One post-order pass per cell
 * (evalIntervalNodes, controller ruling 40): O(n) interval operations, never O(n^2).
 */
function continuousOver(ctx: RootsContext, lo: number, hi: number): boolean {
  if (hasDiscontinuity(ctx.F)) return false;
  const cell: InterpContext = { vars: { [ctx.variable]: { lo, hi } }, angleUnit: ctx.angleUnit };
  const nodes = evalIntervalNodes(ctx.F, cell);
  for (const [node, enclosure] of nodes) {
    if (!isFiniteInterval(enclosure)) return false;
    if (isOperatorNode(node) && node.op === '^' && powerMayJump(nodes, node.args)) return false;
  }
  return true;
}

const holdsZero = (i: Interval): boolean => i.lo <= 0 && 0 <= i.hi;

/** Ruling 57: base and exponent enclosures both hold 0 and the exponent is not a point (or unknown). */
function powerMayJump(
  nodes: ReadonlyMap<ExpressionNode, Interval>,
  [base, exponent]: readonly ExpressionNode[],
): boolean {
  const b = base === undefined ? undefined : nodes.get(base);
  const e = exponent === undefined ? undefined : nodes.get(exponent);
  if (b === undefined || e === undefined) return true;
  return holdsZero(b) && holdsZero(e) && e.lo !== e.hi;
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

/**
 * Revision ruling 37: the fixed far abscissae +-10^k, k = 1, 2, 3, 4, 6, 9, 12, 15, that step 3 probes
 * besides its seeded window points (`abs(x-100) + x - 100 = 0` holds on [-5, 5] and fails at 1000).
 * They never count toward MIN_CLEAN_SAMPLES.
 */
const FAR_EXPONENTS = [1, 2, 3, 4, 6, 9, 12, 15] as const;
const FAR_PROBES: readonly number[] = FAR_EXPONENTS.flatMap((k) => [10 ** k, -(10 ** k)]);

/** The range line's name for the far probes (P5, P9: a plain string). */
const FAR_PARAM = FAR_EXPONENTS.map((k) => `±10^${k}`).join(', ');

/**
 * The functions of the parser's MathFunction union (parser/ast.ts) that interp.ts defines at every
 * real (orchestrator ruling 41). Every other one has a restricted real domain (tan, sec, csc, cot,
 * asin, acos, asec, acsc, sqrt, log, ln, log10, log2, factorial, nCr, nPr) or no real evaluation
 * here (Si, Ci, li).
 */
const TOTAL_FUNCTIONS: ReadonlySet<string> = new Set([
  'sin',
  'cos',
  'atan',
  'acot',
  'sinh',
  'cosh',
  'tanh',
  'cbrt',
  'exp',
  'abs',
  'ceil',
  'floor',
  'round',
  'erf',
]);

/** A constant node whose value is a non-negative integer (`2`, `0`); `-1` parses as a unary minus. */
function isNaturalLiteral(node: ExpressionNode): boolean {
  if (!isConstantNode(node)) return false;
  const { value } = node;
  if (typeof value === 'bigint') return value >= 0n;
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

/** A positive number literal (`2`, `0.5`) or the parser's constant symbol e or pi (ruling 48). */
function isPositiveConstant(node: ExpressionNode): boolean {
  if (isSymbolNode(node)) return node.name === 'e' || node.name === 'pi';
  if (!isConstantNode(node)) return false;
  const { value } = node;
  if (typeof value === 'bigint') return value > 0n;
  return typeof value === 'number' && value > 0;
}

/** The nodes of F whose subtree holds `variable`, from one post-order pass (iterative, O(n)). */
function nodesHolding(F: ExpressionNode, variable: string): ReadonlySet<ExpressionNode> {
  const preorder: ExpressionNode[] = [];
  const stack: ExpressionNode[] = [F];
  for (let node = stack.pop(); node !== undefined; node = stack.pop()) {
    preorder.push(node);
    stack.push(...(node.args ?? []));
  }
  const holding = new Set<ExpressionNode>();
  for (const node of preorder.toReversed()) {
    const named = isSymbolNode(node) && node.name === variable;
    if (named || (node.args ?? []).some((child) => holding.has(child))) holding.add(node);
  }
  return holding;
}

/**
 * Orchestrator ruling 41: F is total by construction, defined at every real, when no node restricts
 * the domain of the variable: no `/` or `%` whose divisor holds it, no `^` whose base holds it unless
 * the exponent is a non-negative integer literal (`x^2`, `x^0`; `(x^(-1))^0` is not total), no `^`
 * whose exponent holds it on a base that is not a positive constant (ruling 48: `2^x` and `e^x` are
 * total, `0^(abs(x) - 0^abs(x))` is 0^-1 at 0), and no function outside TOTAL_FUNCTIONS on an
 * argument that holds it. Sampling cannot see a hole of measure zero (`(1/x)^0 = 1` is undefined at
 * 0 only, which no probe reaches), so step 3 passes only a total F. abs and cbrt do not block a pass; `log(exp(x)) = x` and `sin(x)/cos(x) = tan(x)` are
 * true identities step 3 leaves unverified.
 */
function totalByConstruction(holding: ReadonlySet<ExpressionNode>): boolean {
  for (const node of holding) {
    if (isFunctionNode(node) && !TOTAL_FUNCTIONS.has(node.fn)) return false;
    if (!isOperatorNode(node)) continue;
    const [left, right] = node.args;
    if ((node.op === '/' || node.op === '%') && holding.has(right)) return false;
    if (node.op === '^' && holding.has(left) && !isNaturalLiteral(right)) return false;
    if (node.op === '^' && holding.has(right) && !holding.has(left) && !isPositiveConstant(left)) {
      return false;
    }
  }
  return true;
}

/**
 * Step 2 decided the claim exactly: roots.identicallyZero passed or failed. Orchestrator ruling 42: a
 * variable-free F it leaves open proves nothing by sampling, since every probe evaluates one constant
 * and an enclosure that holds 0 does not show the constant is 0 (`pi + 10^-15 = pi`, `sqrt(2)^2 = 2`).
 */
function decidedExactly(state: PipelineState): boolean {
  const status = state.outcomes.get('roots.identicallyZero')?.status;
  return status === 'pass' || status === 'fail';
}

/**
 * Step 3: F vanishes at every clean probe point of the window and at every clean far probe. A pass
 * needs F total by construction (orchestrator ruling 41) and, for a variable-free F, step 2's exact
 * decision (orchestrator ruling 42); otherwise, with no fail, the step is skipped `inconclusive`.
 */
const allRealsProbeStep: RootsStep = {
  id: 'roots.allRealsProbe',
  obligations: ['roots.identity'],
  strength: 'numeric',
  applies: (ctx) => ctx.claim.kind === 'allReals',
  skipParams: (ctx) => {
    const [lo, hi] = probeWindow(ctx);
    return {
      samples: 0,
      lo: formatNumber(lo),
      hi: formatNumber(hi),
      far: FAR_PARAM,
      ...toleranceParam(ctx),
    };
  },
  run(ctx, state) {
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
    /** One probe under step 3's rules: a fail, or null after counting a clean window probe. */
    const probe = (x: number, inWindow: boolean): CheckOutcome | null => {
      const v = ctx.f(x);
      const fail = (actual: string): CheckOutcome =>
        failed(
          allRealsProbeStep,
          { samples: clean, lo, hi, far: FAR_PARAM, ...tolerance, x: formatNumber(x), actual },
          { kind: 'point', at: { [ctx.variable]: x }, expected: '0', actual },
          clean,
        );
      if (!Number.isFinite(v)) {
        const cause = nonFiniteCause(ctx.F, pointAt(ctx, x));
        // 'overflow' and 'unresolved' are non-structural: the point is dropped
        return cause === 'domain' || cause === 'pole' ? fail('undefined') : null;
      }
      // Controller ruling 79: a certified non-zero fails at any finite magnitude, before the
      // cleanliness drop (`10^9*abs(x-100) + 10^9*x - 10^11` is 1.8e12 at 1000); only a non-finite
      // value is dropped. A clean window probe still counts before its fail, as it always did.
      const cleanValue = isClean(v);
      if (cleanValue && inWindow) clean++;
      if (
        Math.abs(v) > 1e3 * resScale(ctx, x) &&
        excludesZero(evalInterval(ctx.F, pointAt(ctx, x)))
      ) {
        return fail(formatNumber(v));
      }
      if (!cleanValue) return null;
      if (!identityPass(ctx, v, x)) exceeded = true;
      return null;
    };
    for (const point of points) {
      const failure = probe(point[ctx.variable] ?? Number.NaN, true);
      if (failure !== null) return failure;
    }
    for (const x of FAR_PROBES) {
      const failure = probe(x, false);
      if (failure !== null) return failure;
    }
    const params = { samples: clean, lo, hi, far: FAR_PARAM, ...tolerance };
    if (clean < MIN_CLEAN_SAMPLES)
      return skipped(allRealsProbeStep, params, 'insufficient-samples', clean);
    const holding = nodesHolding(ctx.F, ctx.variable);
    if (
      exceeded ||
      containsFunction(ctx.F, NON_ANALYTIC) ||
      !totalByConstruction(holding) ||
      (!holding.has(ctx.F) && !decidedExactly(state))
    ) {
      return skipped(allRealsProbeStep, params, 'inconclusive', clean);
    }
    return passed(allRealsProbeStep, params, clean);
  },
};

type Decision =
  | { readonly kind: 'pass' }
  | { readonly kind: 'undecided'; readonly reason: 'inconclusive' | 'too-large' }
  | { readonly kind: 'fail'; readonly actual: string };

const PASS: Decision = { kind: 'pass' };
const UNDECIDED: Decision = { kind: 'undecided', reason: 'inconclusive' };
/** Undecided because an exact value passed STURM_MAX_BITS (revision ruling 38, controller ruling 54). */
const TOO_LARGE: Decision = { kind: 'undecided', reason: 'too-large' };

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
  // (ii) The residual passes (withinPassTol, its enclosure holding 0: revision ruling 36 (a)) and
  // locates a root: an enclosure within the exact-zero slack, or a certified sign change of a
  // continuous F across [r - h, r + h] (revision ruling 36 (b), controller rulings 76 and 80). A
  // claim that misses it can still pass by (iii).
  const e = withinPassTol(ctx, v, r);
  if (e !== null && (withinSlack(e) || localized(ctx, r))) return PASS;
  // (iii) A certified sign change within h on both sides (the point enclosures at r - h and r + h
  // exclude 0 with opposite signs, controller ruling 58: a float sign change can be rounding noise),
  // with abs(F) growing away from r, over a cell [r - 4h, r + 4h] on which F is certified continuous
  // (controller ruling 34).
  const h = 1e-9 * Math.max(1, Math.abs(r));
  const below = ctx.f(r - h);
  const above = ctx.f(r + h);
  const eb = evalInterval(ctx.F, pointAt(ctx, r - h));
  const ea = evalInterval(ctx.F, pointAt(ctx, r + h));
  if (
    Number.isFinite(below) &&
    Number.isFinite(above) &&
    ((eb.hi < 0 && ea.lo > 0) || (eb.lo > 0 && ea.hi < 0)) &&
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
 * Step 4 for a non-real claim z with F polynomial (revision ruling 38): a member only by certificate.
 * The root disk of z about the square-free part G (rootDisk, shared with step 6) has radius
 * r(z) <= tol·max(1, abs(z)), tol = options.tolerance ?? 1e-9 (controller ruling 37) read as its exact
 * rational, compared cross-multiplied on squared magnitudes (diskWithin with scale2 = tol^2: no
 * quotient, no square root, every built value capped at STURM_MAX_BITS). A float residual is no
 * evidence: the complex Horner residual of `(x-10^6)^2 + 1` at 1000000.4 + i passed against a term
 * sum of 4e12. A zero derivative at a non-root (`zero-derivative`), a disk wider than the radius
 * (even inside the 1e-4 zone of a root, which only keeps a claim from being refuted or counted as a
 * missing root) and a part with no exact reading are undecided; a value over the cap is undecided
 * `too-large`. Never a fail.
 */
function decideComplex(squareFree: Dense | null, re: number, im: number, tol: number): Decision {
  const z = { re: exactRational(re), im: exactRational(im) };
  const t = exactRational(tol);
  if (squareFree === null || z.re === null || z.im === null || t === null) return UNDECIDED;
  const at = { re: z.re, im: z.im };
  const disk = rootDisk(squareFree, at, STURM_MAX_BITS);
  if (disk.kind === 'too-large') return TOO_LARGE;
  if (disk.kind !== 'radius') return UNDECIDED;
  const scale2 = mul(t, t);
  const member = diskWithin(at, disk, scale2, STURM_MAX_BITS);
  return member === null ? TOO_LARGE : member ? PASS : UNDECIDED;
}

/**
 * A float pre-filter that can only refuse (controller ruling 83 (b), with the bound of controller
 * ruling 86). With rho = tol·max(1, abs(z)), the membership radius, a non-real z is undecided without
 * its exact disk when its float complex Horner residual abs(F(z)) exceeds
 *   B(z) = 1e3·rho·D(abs(z) + rho) + 64·2^-52·Σ abs(a_i)·abs(z)^i,  D(s) = Σ i·abs(a_i)·s^(i-1),
 * or when the residual or B is not finite. It never refuses a member, except when the float term sum or B
 * is not finite (|z| around 1e15 or more at degree 21 and above), which refuses by design; the rounding
 * allowance is measured (worst 2.16·2^-53 over 60,167 roots up to degree 60), not proved beyond degree
 * about 22. A root ζ within rho of z gives
 * abs(F(z)) = abs(F(z) - F(ζ)) <= rho·max over the disk of abs(F') <= rho·D(abs(z) + rho), and the
 * factor 1e3 and the rounding term absorb the float error of computing the residual, D and B. (The
 * 1e-6·term-sum bound of ruling 83 refused members near the origin, `x^2 = 0` at 1e-9·i, because
 * the radius keeps an absolute floor while the term sum shrinks with abs(z).)
 */
function floatAdmits(dense: Dense, re: number, im: number, tol: number): boolean {
  const w = complexHorner(dense, { re, im });
  const modulus = Math.hypot(re, im);
  const rho = tol * Math.max(1, modulus);
  const reach = modulus + rho;
  let terms = 0;
  let slope = 0;
  dense.forEach((a, i) => {
    const size = Math.abs(toNumber(a));
    terms += size * modulus ** i;
    if (i > 0) slope += i * size * reach ** (i - 1);
  });
  const bound = 1e3 * rho * slope + 64 * Number.EPSILON * terms;
  const residual = Math.hypot(w.re, w.im);
  return Number.isFinite(residual) && Number.isFinite(bound) && residual <= bound;
}

/** 1e-8 = (1e-4)^2, the squared top relative half-width of the step-5 ladder. */
const LADDER_TOP_SQUARED = rat(1n, 100_000_000n);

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
    let inconclusive = false;
    let tooLarge = false;
    for (const v of values) {
      const { re, im } = asParts(v);
      if (!Number.isFinite(re) || !Number.isFinite(im)) {
        inconclusive = true; // roots.finite already failed it
        continue;
      }
      // Controller ruling 83 (a): the exact disk of a non-real claim is the costly part (about 15 ms
      // at degree 24), so the budget clock is read before each one; an exhausted budget skips the
      // check `budget`, which only lowers the verdict (P6).
      const admitted = im !== 0 && dense !== null && floatAdmits(dense, re, im, tolOf(ctx));
      if (admitted && ctx.exhausted()) return skipped(substituteStep, line, 'budget');
      const decision =
        im === 0
          ? decideReal(ctx, re)
          : admitted
            ? decideComplex(ctx.squareFree(), re, im, tolOf(ctx))
            : UNDECIDED;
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
      if (decision.kind === 'undecided') {
        if (decision.reason === 'too-large') tooLarge = true;
        else inconclusive = true;
      }
    }
    // An undecided claim reads `inconclusive`. `too-large` only when every undecided claim hit the cap
    // and every claim is non-real, so nothing here computed in floats (contract 7: precision.float64
    // follows a check that ran).
    if (inconclusive || (tooLarge && !values.every(isComplexValue))) {
      return skipped(substituteStep, line, 'inconclusive');
    }
    return tooLarge ? skipped(substituteStep, line, 'too-large') : passed(substituteStep, line);
  },
};

/** h(r) = 1e-9 * max(1, abs(r)) (3.6.1 notation). */
const hOf = (r: number): number => 1e-9 * Math.max(1, Math.abs(r));

/** The finite real claims in claim order (a non-finite value or part is undecided, never a root). */
const realClaims = (claim: RootsClaim): readonly number[] =>
  claimValues(claim).flatMap((v) => {
    const { re, im } = asParts(v);
    return im === 0 && Number.isFinite(re) ? [re] : [];
  });

/** True when a claimed value or part is not finite: such a claim is undecided in steps 5 to 7. */
const hasUndecided = (claim: RootsClaim): boolean =>
  claimValues(claim).some((v) => {
    const { re, im } = asParts(v);
    return !Number.isFinite(re) || !Number.isFinite(im);
  });

/** A distinct real claim: the first claim of its group (its index in claim order and its value). */
interface RealGroup {
  readonly index: number;
  readonly value: number;
}

/**
 * The distinct real claims (3.6.1 "Merge claims within h of each other"): walking the finite real
 * claims in order, a claim within h(r) of an earlier distinct claim joins it. O(n log n) (controller
 * ruling 65): the earlier distinct claims are marked in a Fenwick tree over the claims sorted by value,
 * and only the nearest marked one below and above r is tested. That is exact: for g <= g' <= r the
 * rounded r - g' is at most the rounded r - g (rounding is monotone), so if any earlier distinct claim
 * is within h(r), the nearest one on its side is too (and symmetrically above r).
 */
function distinctReals(claim: RootsClaim): readonly RealGroup[] {
  return realGroups(claim).groups;
}

/**
 * distinctReals with each finite real claim's group: `ownerOf[i]` is the first claim index of the group
 * that claim i joined (i itself for a distinct claim), -1 for a claim that is not a finite real.
 */
function realGroups(claim: RootsClaim): {
  readonly groups: readonly RealGroup[];
  readonly ownerOf: readonly number[];
} {
  const ownerOf = claimValues(claim).map(() => -1);
  const reals: RealGroup[] = [];
  claimValues(claim).forEach((v, index) => {
    const { re, im } = asParts(v);
    if (im === 0 && Number.isFinite(re)) reals.push({ index, value: re });
  });
  const n = reals.length;
  const claimAt = (k: number): number => reals[k]?.value ?? Number.NaN;
  const sorted = reals.map((_, k) => k).sort((a, b) => claimAt(a) - claimAt(b) || a - b);
  const position: number[] = new Array<number>(n).fill(0);
  sorted.forEach((k, p) => {
    position[k] = p;
  });
  const tree: number[] = new Array<number>(n + 1).fill(0); // tree[i] counts marked positions
  let top = 1;
  while (top * 2 <= n) top *= 2;
  const mark = (p: number): void => {
    for (let i = p + 1; i <= n; i += i & -i) tree[i] = (tree[i] ?? 0) + 1;
  };
  const markedBelow = (p: number): number => {
    let count = 0;
    for (let i = p; i > 0; i -= i & -i) count += tree[i] ?? 0;
    return count;
  };
  /** The sorted position of the k-th marked position (k >= 1), by binary lifting. */
  const kth = (k: number): number => {
    let at = 0;
    let rest = k;
    for (let step = top; step > 0; step >>= 1) {
      const next = at + step;
      if (next <= n && (tree[next] ?? 0) < rest) {
        at = next;
        rest -= tree[next] ?? 0;
      }
    }
    return at;
  };
  const groups: RealGroup[] = [];
  reals.forEach((r, k) => {
    const p = position[k] ?? 0;
    const below = markedBelow(p);
    const near = (q: number): boolean =>
      Math.abs(r.value - claimAt(sorted[q] ?? 0)) <= hOf(r.value);
    // A merged claim joins the nearest earlier distinct claim it is within h of (below first).
    const into =
      below > 0 && near(kth(below))
        ? kth(below)
        : below < groups.length && near(kth(below + 1))
          ? kth(below + 1)
          : -1;
    if (into >= 0) {
      ownerOf[r.index] = reals[sorted[into] ?? 0]?.index ?? -1;
      return;
    }
    mark(p);
    ownerOf[r.index] = r.index;
    groups.push(r);
  });
  return { groups, ownerOf };
}

/** The exact-equality key of a claimed value: String(-0) is '0', as -0 === 0. */
function valueKey(v: RootClaim['value']): string {
  const { re, im } = asParts(v);
  return `${String(re)},${String(im)}`;
}

/** U of step 6: pairwise different claimed values (exact equality of (re, im)); nothing is merged. */
const differentValueCount = (claim: RootsClaim): number =>
  new Set(claimValues(claim).map(valueKey)).size;

/**
 * The finite non-real claims as exact Gaussian rationals (each part read by exactRational, the core's
 * single reading of a point: ledger Ruling 28), an exactly repeated (re, im) kept once (controller
 * ruling 52: it names one point). Nothing else is merged (revision ruling 33).
 */
function nonRealPoints(claim: RootsClaim): readonly Gaussian[] {
  const points = new Map<string, Gaussian>();
  for (const v of claimValues(claim)) {
    const { re, im } = asParts(v);
    const z = { re: exactRational(re), im: exactRational(im) };
    if (im === 0 || z.re === null || z.im === null) continue; // real, or undecided (hasUndecided)
    points.set(valueKey(v), { re: z.re, im: z.im });
  }
  return [...points.values()];
}

/**
 * Revision ruling 33: the non-real claims cover every non-real root of G (the square-free part, of
 * degree D0, with N distinct real roots) when their root disks (rootDisk, controller ruling 54) are each
 * certified off the real axis, are pairwise certified disjoint, and number D0 - N: each disk then holds
 * its own non-real root, and there are D0 - N of them. `inconclusive` for a count other than D0 - N (a
 * count below may hide a disk holding two roots; a count above cannot happen; the count is checked
 * before any disk is built), a zero derivative, a disk wider than the step-5 ladder's top relative
 * width (diskWithin at 1e-8 = (1e-4)^2, controller ruling 62: a far claim's disk can be certified off
 * the axis and disjoint while it names no root to 1e-4), or a failed off-axis or disjointness test (an
 * overlap does not prove two claims are one root); `too-large` as soon as a built value exceeds
 * STURM_MAX_BITS. Every comparison is cross-multiplied on the disk's top and bottom (revision ruling
 * 38, ledger minor M5: no r^2 quotient, whose bit growth lost `x^n - 1` at the cos/sin floats). Never
 * a fail.
 */
function complexCover(
  g: Dense,
  points: readonly Gaussian[],
  nonRealRoots: number,
): 'certified' | 'inconclusive' | 'too-large' {
  if (points.length !== nonRealRoots) return 'inconclusive';
  const disks: { readonly z: Gaussian; readonly disk: DiskRadius }[] = [];
  for (const z of points) {
    const disk = rootDisk(g, z, STURM_MAX_BITS);
    if (disk.kind !== 'radius') return disk.kind === 'too-large' ? 'too-large' : 'inconclusive';
    const width = diskWithin(z, disk, LADDER_TOP_SQUARED, STURM_MAX_BITS);
    if (width === null) return 'too-large';
    if (!width) return 'inconclusive';
    const off = diskOffAxis(z, disk, STURM_MAX_BITS);
    if (off === null) return 'too-large';
    if (!off) return 'inconclusive';
    for (const other of disks) {
      const apart = disksDisjoint(z, disk, other.z, other.disk, STURM_MAX_BITS);
      if (apart === null) return 'too-large';
      if (!apart) return 'inconclusive';
    }
    disks.push({ z, disk });
  }
  return 'certified';
}

/** The Cauchy bound B = 1 + max over i < n of abs(a_i / a_n), exact; 1 for a constant. */
function cauchyBound(dense: Dense): Rational {
  const t = denseTrim(dense);
  const lead = t.at(-1);
  let max = rat(0n);
  if (lead === undefined) return rat(1n);
  for (const a of t.slice(0, -1)) {
    const q = div(rat(a.n < 0n ? -a.n : a.n, a.d), rat(lead.n < 0n ? -lead.n : lead.n, lead.d));
    if (q !== null && cmp(q, max) > 0) max = q;
  }
  return add(rat(1n), max);
}

/** Step 5: the half-width ladder h_j = 10^j * h(r), j = 0..5 (3.6.1). */
const LADDER = [0, 1, 2, 3, 4, 5] as const;

/** An exact bracket (lo, hi] with exactly one root (step 5). */
export interface Bracket {
  readonly lo: Rational;
  readonly hi: Rational;
}

/**
 * Step 5's ladder over the distinct real claims (controller ruling 46: steps 5 and 6 share it). For
 * each group in order, the first j whose (r - h_j, r + h_j] holds exactly one root (Sturm count) and
 * is disjoint from every bracket already chosen; `brackets` is keyed by the group's first claim
 * index. `empty` is the first group whose j = 5 bracket counts 0 (no root within 1e-4 relative);
 * `widest` the largest h_j chosen.
 */
function isolateGroups(
  groups: readonly RealGroup[],
  seq: readonly Dense[],
): {
  readonly brackets: ReadonlyMap<number, Bracket>;
  readonly widest: number;
  readonly empty: { readonly r: number; readonly at: Rational } | null;
} {
  const brackets = new Map<number, Bracket>();
  let widest = 0;
  let empty: { readonly r: number; readonly at: Rational } | null = null;
  for (const { index, value: r } of groups) {
    const at = rationalFromNumber(r);
    if (at === null) continue; // unreachable: r is finite
    for (const j of LADDER) {
      const h = 10 ** j * 1e-9 * Math.max(1, Math.abs(r));
      const lo = rationalFromNumber(r - h);
      const hi = rationalFromNumber(r + h);
      if (lo === null || hi === null) continue; // r +- h overflowed: no bracket at this width
      const count = countRealRoots(seq, lo, hi);
      if (j === 5 && count === 0 && empty === null) empty = { r, at };
      const disjoint = [...brackets.values()].every(
        (o) => cmp(hi, o.lo) <= 0 || cmp(lo, o.hi) >= 0,
      );
      if (count === 1 && disjoint) {
        brackets.set(index, { lo, hi });
        widest = Math.max(widest, h);
        break;
      }
    }
  }
  return { brackets, widest, empty };
}

/** Step 5: each distinct real claim gets an exact bracket holding exactly one root. */
const exactIsolationStep: RootsStep = {
  id: 'roots.exactIsolation',
  obligations: ['roots.members'],
  strength: 'exact',
  applies: (ctx) => ctx.claim.kind === 'set',
  skipParams: (ctx) => ({ count: claimValues(ctx.claim).length, halfWidth: '0' }),
  run(ctx, state) {
    const values = claimValues(ctx.claim);
    const line = exactIsolationStep.skipParams(ctx);
    if (values.length === 0 || values.some(isComplexValue)) {
      return skipped(exactIsolationStep, line, 'unsupported');
    }
    const kernel = ctx.exact();
    if (kernel.kind === 'zero') return skipped(exactIsolationStep, line, 'unsupported');
    if (kernel.kind === 'skip') return skipped(exactIsolationStep, line, kernel.reason);
    const { dense, seq } = kernel;
    const groups = distinctReals(ctx.claim);
    const { brackets, widest, empty } = isolateGroups(groups, seq);
    for (const [index, bracket] of brackets) state.brackets.set(index, bracket);
    const params = { count: groups.length, halfWidth: formatNumber(widest) };
    if (state.brackets.size === groups.length && !hasUndecided(ctx.claim)) {
      return passed(exactIsolationStep, params);
    }
    if (empty !== null) {
      const actual = formatRational(denseEval(dense, empty.at));
      return failed(
        exactIsolationStep,
        { ...params, x: formatNumber(empty.r), actual },
        { kind: 'point', at: { [ctx.variable]: empty.r }, expected: '0', actual },
      );
    }
    return skipped(exactIsolationStep, params, 'inconclusive');
  },
};

/** 1e-6, the widest witness interval of the step-6 bisection. */
const BISECTION_WIDTH = rat(1n, 1_000_000n);

/** The most intervals the step-6 bisection visits before it gives up (3.7: every check is bounded). */
export const MAX_BISECTION_INTERVALS = 4096;

/** 1e-4·max(1, abs(r)), the step-5 ladder's top half-width h_5 (controller ruling 60). */
const ladderTop = (r: number): number => 1e-4 * Math.max(1, Math.abs(r));

/** A claimed real position of step 6 rule 2's drop test and the width around it that it claims. */
export interface ClaimedPosition {
  readonly at: number;
  readonly width: number;
}

/**
 * True when a claimed position p lies in [lo - p.width, hi + p.width] (the widths are claimedPositions':
 * h(r) or the ladder's top half-width, controller rulings 60, 69 and 70), compared in floats. It only
 * drops candidates, so it can only turn a fail into skipped `inconclusive`. The ends are dyadic, but
 * toNumber rounds them once they need more than 53 bits (an interval far out, about 2^33 and beyond), so
 * this drop decision may use rounded ends; a fail never does, because isFloatExact gates the witness.
 */
const holdsClaim = (positions: readonly ClaimedPosition[], lo: Rational, hi: Rational): boolean =>
  positions.some(({ at, width }) => toNumber(lo) - width <= at && at <= toNumber(hi) + width);

/**
 * True when (lo, hi] meets a step-5 bracket b in a part that holds a root (controller ruling 48):
 * with lo2 = max(lo, b.lo) and hi2 = min(hi, b.hi), lo2 < hi2 and the Sturm count of (lo2, hi2] is
 * at least 1. For a count-1 interval that root is the one b isolates for its claim.
 */
function meetsBracketRoot(
  seq: readonly Dense[],
  brackets: readonly Bracket[],
  lo: Rational,
  hi: Rational,
): boolean {
  return brackets.some((b) => {
    const lo2 = cmp(lo, b.lo) >= 0 ? lo : b.lo;
    const hi2 = cmp(hi, b.hi) <= 0 ? hi : b.hi;
    return cmp(lo2, hi2) < 0 && countRealRoots(seq, lo2, hi2) >= 1;
  });
}

/**
 * Step 6 rule 2: a bisection of (-2^k, 2^k] (2^k at least the Cauchy bound, so it holds every real
 * root) with Sturm counts, depth-first and left half first, for an interval of width at most 1e-6
 * that holds exactly one root, no claimed position p with p.at in [lo − p.width, hi + p.width]
 * (holdsClaim, controller rulings 60, 69 and 70; `positions` is claimedPositions: every real claim
 * with its width, and the real part of every non-real claim
 * whose imaginary part is within h of it, controller ruling 61), and no root that a step-5 bracket
 * isolates (controller ruling 48). null when there is none or the search visits more than
 * `maxIntervals` intervals (exported for the cap test).
 */
export function findUnclaimedRoot(
  dense: Dense,
  seq: readonly Dense[],
  positions: readonly ClaimedPosition[],
  brackets: readonly Bracket[],
  maxIntervals = MAX_BISECTION_INTERVALS,
): { readonly lo: Rational; readonly hi: Rational } | null {
  const claimed = (lo: Rational, hi: Rational): boolean =>
    holdsClaim(positions, lo, hi) || meetsBracketRoot(seq, brackets, lo, hi);
  const bound = cauchyBound(dense);
  let edge = rat(1n);
  while (cmp(edge, bound) < 0) edge = mul(edge, rat(2n));
  const stack = [{ lo: rat(-edge.n, edge.d), hi: edge }];
  let visits = 0;
  for (let top = stack.pop(); top !== undefined; top = stack.pop()) {
    if (++visits > maxIntervals) return null;
    const { lo, hi } = top;
    const count = countRealRoots(seq, lo, hi);
    if (count === 0) continue;
    const width = sub(hi, lo);
    if (count === 1 && cmp(width, BISECTION_WIDTH) <= 0) {
      if (claimed(lo, hi)) continue; // the root beside a claim, or in its bracket, is that claim's
      if (denseEval(dense, hi).n !== 0n) return { lo, hi };
      // The root is the end hi: centre the interval on it so the root lies strictly inside.
      const centred = { lo: sub(hi, width), hi: add(hi, width) };
      if (countRealRoots(seq, centred.lo, centred.hi) === 1 && !claimed(centred.lo, centred.hi)) {
        return centred;
      }
      continue;
    }
    const mid = mul(add(lo, hi), rat(1n, 2n));
    stack.push({ lo: mid, hi }, { lo, hi: mid }); // the left half pops first
  }
  return null;
}

/** True when the rational survives a round trip through a float: exactRational(toNumber(q)) is q. */
function isFloatExact(q: Rational): boolean {
  const back = exactRational(toNumber(q));
  return back !== null && cmp(back, q) === 0;
}

/**
 * The positions rule 2's drop test reads (the fail path only). Every finite real claim r, merged or
 * not, claims h(r) (3.6.1 step 6: "no claim within h"; controller ruling 70: a merged claim can sit up
 * to h from its group's first claim, outside that claim's rung-0 bracket); a claim whose group has no
 * step-5 bracket claims the ladder's top half-width 1e-4·max(1, abs(r)) instead (controller ruling 60:
 * close roots can merge into one group without a bracket), which a bracketed group never gets
 * (controller ruling 69: a claim certified to isolate its own root never stands for a second root).
 * The real part of every finite non-real claim z with abs(Im z) <= h(Re z), a real root claimed with a
 * negligible imaginary part (controller ruling 61), has no group and so no bracket, and claims the
 * ladder's top half-width like any unbracketed claim. R, the brackets and every pass rule still read
 * the real claims alone.
 */
function claimedPositions(
  claim: RootsClaim,
  brackets: ReadonlyMap<number, Bracket>,
): readonly ClaimedPosition[] {
  const { ownerOf } = realGroups(claim);
  return claimValues(claim).flatMap((v, index) => {
    const { re, im } = asParts(v);
    if (!Number.isFinite(re) || !Number.isFinite(im)) return [];
    if (im === 0) {
      const bracketed = brackets.has(ownerOf[index] ?? -1);
      return [{ at: re, width: bracketed ? hOf(re) : ladderTop(re) }];
    }
    if (Math.abs(im) <= hOf(re)) return [{ at: re, width: ladderTop(re) }];
    // Controller ruling 84: a claim in the 1e-4 zone of a real root, w(z) = 1e-4·max(1, abs(z)), is
    // near it, so it is not counted as missing (revision ruling 38: "for real and non-real claims
    // alike"). The drop test only, never a pass.
    const w = ladderTop(Math.hypot(re, im));
    return Math.abs(im) <= w ? [{ at: re, width: w }] : [];
  });
}

const completeClaim = (claim: RootsClaim): boolean =>
  claim.kind === 'none' || (claim.kind === 'set' && claim.complete);

/**
 * Step 6: the Sturm count of real roots against the distinct real claims and, for non-real claims,
 * the disjoint root disks of revision ruling 33 against the D0 - N non-real roots.
 */
const sturmCountStep: RootsStep = {
  id: 'roots.sturmCount',
  obligations: ['roots.complete'],
  strength: 'exact',
  applies: (ctx) => completeClaim(ctx.claim),
  skipParams: (ctx) => ({ roots: 0, claims: distinctReals(ctx.claim).length }),
  run(ctx, state) {
    const line = sturmCountStep.skipParams(ctx);
    const kernel = ctx.exact();
    if (kernel.kind === 'zero') return skipped(sturmCountStep, line, 'unsupported');
    if (kernel.kind === 'skip') return skipped(sturmCountStep, line, kernel.reason);
    const { dense, seq } = kernel;
    const N = countRealRoots(seq, null, null);
    const groups = distinctReals(ctx.claim);
    const R = groups.length;
    const params = { roots: N, claims: R };
    // Controller ruling 46: step 5's ladder (also when complex claims made step 5 skip), so rule 4
    // knows the R groups sit at R different roots and rule 2 skips their roots. When step 5 ran
    // its ladder (it passed, failed or was skipped `inconclusive`, its only outcomes after the
    // ladder), state.brackets holds this same result (isolateGroups on the same groups and seq).
    const isolation = state.outcomes.get('roots.exactIsolation');
    const ranLadder =
      isolation !== undefined &&
      (isolation.status !== 'skipped' || isolation.reason === 'inconclusive');
    const brackets = ranLadder ? state.brackets : isolateGroups(groups, seq).brackets;
    const squareFree = ctx.squareFree(); // null here only when the gcd stopped at STURM_MAX_BITS
    if (squareFree === null) return skipped(sturmCountStep, params, 'too-large');
    const D0 = denseDegree(squareFree);
    const complex = claimValues(ctx.claim).some(isComplexValue);
    const U = differentValueCount(ctx.claim);
    if (complex && U < D0) {
      return failed(sturmCountStep, params, {
        kind: 'value',
        expected: String(D0),
        actual: String(U),
      });
    }
    if (R < N) {
      const found = findUnclaimedRoot(dense, seq, claimedPositions(ctx.claim, brackets), [
        ...brackets.values(),
      ]);
      if (found === null || !isFloatExact(found.lo) || !isFloatExact(found.hi)) {
        return skipped(sturmCountStep, params, 'inconclusive');
      }
      return failed(sturmCountStep, params, {
        kind: 'bracket',
        variable: ctx.variable,
        lo: toNumber(found.lo),
        hi: toNumber(found.hi),
        fLo: formatRational(denseEval(dense, found.lo)),
        fHi: formatRational(denseEval(dense, found.hi)),
      });
    }
    if (hasUndecided(ctx.claim)) return skipped(sturmCountStep, params, 'inconclusive');
    // Rule 4 (ruling 46): R = N counts, and every real group has its own isolating bracket, so the R
    // groups sit at R different roots (two claims h apart around one root do not cover two roots).
    if (R !== N || brackets.size !== R) return skipped(sturmCountStep, params, 'inconclusive');
    if (!complex) return passed(sturmCountStep, params);
    // With non-real claims, the disk certificate of revision ruling 33 must cover the D0 - N
    // non-real roots; it never fails, so a claim it cannot certify is skipped.
    const cover = complexCover(squareFree, nonRealPoints(ctx.claim), D0 - N);
    return cover === 'certified'
      ? passed(sturmCountStep, params)
      : skipped(sturmCountStep, params, cover);
  },
};

/** The float at or above the positive B (a Cauchy bound is at least 1). */
function floatAtLeast(bound: Rational): number {
  const b = toNumber(bound);
  const back = exactRational(b);
  return back !== null && cmp(back, bound) < 0 ? b * (1 + 2 ** -52) : b;
}

/**
 * Step 7's window D (3.6.1, 3.7): options.domain; else the Cauchy bound [-B, B] for polynomial F;
 * else [-10, 10], widened to [-1.1m, 1.1m] when the largest claimed absolute real root m exceeds 10.
 */
function scanWindow(ctx: RootsContext): readonly [number, number] {
  if (ctx.options.domain !== undefined) return ctx.options.domain;
  if (ctx.dense !== null) {
    const b = floatAtLeast(cauchyBound(ctx.dense));
    return [-b, b];
  }
  // A loop, not Math.max(...spread): a spread of 130000 claims overflows the stack (controller ruling 65).
  let m = 0;
  for (const r of realClaims(ctx.claim)) m = Math.max(m, Math.abs(r));
  return m > 10 ? [-1.1 * m, 1.1 * m] : [-10, 10];
}

/** True when F is a univariate polynomial and [lo, hi] contains its Cauchy window [-B, B]. */
function holdsEveryRealRoot(ctx: RootsContext, lo: number, hi: number): boolean {
  if (ctx.dense === null) return false;
  const b = floatAtLeast(cauchyBound(ctx.dense));
  return lo <= -b && b <= hi;
}

/** The window as the `domain.window` assumption and the scan's line params write it. */
const windowParams = (ctx: RootsContext): { readonly lo: string; readonly hi: string } => {
  const [lo, hi] = scanWindow(ctx);
  return { lo: formatNumber(lo), hi: formatNumber(hi) };
};

const scanParams = (ctx: RootsContext, samples: number): TraceParams => ({
  samples,
  ...windowParams(ctx),
});

/** Step 7 rule 3: the minimum of abs(F) on [lo, hi] by 30 golden-section steps (a non-finite F is +Infinity). */
function goldenMinimum(
  f: (x: number) => number,
  lo: number,
  hi: number,
): { readonly x: number; readonly v: number } {
  const g = (x: number): number => {
    const v = Math.abs(f(x));
    return Number.isNaN(v) ? Number.POSITIVE_INFINITY : v;
  };
  const ratio = (Math.sqrt(5) - 1) / 2;
  let a = lo;
  let b = hi;
  let c = b - ratio * (b - a);
  let d = a + ratio * (b - a);
  let fc = g(c);
  let fd = g(d);
  let best = fc <= fd ? { x: c, v: fc } : { x: d, v: fd };
  for (let step = 0; step < 30; step++) {
    if (fc <= fd) {
      b = d;
      d = c;
      fd = fc;
      c = b - ratio * (b - a);
      fc = g(c);
      if (fc < best.v) best = { x: c, v: fc };
    } else {
      a = c;
      c = d;
      fc = fd;
      d = a + ratio * (b - a);
      fd = g(d);
      if (fd < best.v) best = { x: d, v: fd };
    }
  }
  return best;
}

/**
 * The most local minima step 7 rule 3 refines (controller ruling 49): 2001 grid evaluations plus 32
 * golden-section evaluations per minimum stay within 4001 interpreter evaluations.
 */
export const MAX_SCAN_MINIMA = 62;

/**
 * Step 7 rule 3's candidates, as index runs: a maximal run [from, to] of clean grid values with equal
 * abs(F) whose clean neighbours from - 1 and to + 1 both have larger abs(F) and do not change sign.
 * A single point is the rule's "abs F(x_i) <= both clean neighbours"; a plateau of ties (abs F = 1
 * around 0 for x^25 - 1, whose float values tie there) is one candidate refined over its span, and
 * a run whose abs(F) falls on one side is no minimum. Exported for the bound test.
 */
export function scanMinima(
  values: readonly number[],
  clean: readonly boolean[],
): readonly { readonly from: number; readonly to: number }[] {
  const out: { readonly from: number; readonly to: number }[] = [];
  const abs = (i: number): number => Math.abs(values[i] ?? Number.NaN);
  const last = values.length - 1;
  for (let from = 1; from < last; ) {
    if (clean[from] !== true) {
      from++;
      continue;
    }
    let to = from;
    while (to + 1 < last && clean[to + 1] === true && abs(to + 1) === abs(from)) to++;
    const [left, right] = [from - 1, to + 1];
    if (
      clean[left] === true &&
      clean[right] === true &&
      abs(left) > abs(from) &&
      abs(right) > abs(from) &&
      Math.sign(values[left] ?? Number.NaN) * Math.sign(values[right] ?? Number.NaN) !== -1
    ) {
      out.push({ from, to });
    }
    from = to + 1;
  }
  return out;
}

/** The sign of an enclosure: -1 or 1 when it excludes 0, 0 when it holds 0. */
const signOfEnclosure = (e: Interval): -1 | 0 | 1 => (e.lo > 0 ? 1 : e.hi < 0 ? -1 : 0);

/**
 * Step 7's cell certificate for polynomial F (controller ruling 59): a pass needs every cell [a, b]
 * between neighbouring grid points certified, with outward-rounded interval Horner on the exact
 * coefficients of F and F' (hornerEnclosure): (A) the enclosure of F over [a, b] excludes 0, so the
 * cell holds no root; or (B) the enclosure of F' over [a, b] excludes 0, so F is strictly monotone on
 * it and holds at most one root, and then the point enclosures at a and b decide: certified opposite
 * signs hold exactly one root, which needs a real claim in [a - h(a), b + h(b)] (step 7's claim
 * exemption, valid only here); certified equal signs hold none; an end whose enclosure holds 0 needs a
 * real claim within h of that end. The grid must reach [-B, B] at both ends, so the cells cover every
 * real root. Any other cell leaves the scan inconclusive. Rules 2a and 3 are searches; this is the
 * certificate (it answers the step-7 polynomial question Ruling 51 left open). 2000 cells, each one or
 * two Horner passes of degree at most 64 (the polyFromAst cap), plus at most 2001 point passes (3.7).
 */
function cellsCertified(dense: Dense, xs: readonly number[], reals: readonly number[]): boolean {
  const b = floatAtLeast(cauchyBound(dense));
  const first = xs[0];
  const last = xs.at(-1);
  if (first === undefined || last === undefined || first > -b || last < b) return false;
  const f = denseEnclosure(dense);
  const df = denseEnclosure(denseDerivative(dense));
  const ends = new Map<number, Interval>();
  const endSign = (i: number, x: number): -1 | 0 | 1 => {
    let e = ends.get(i);
    if (e === undefined) {
      e = hornerEnclosure(f, { lo: x, hi: x });
      ends.set(i, e);
    }
    return signOfEnclosure(e);
  };
  const claimNear = (x: number): boolean => reals.some((r) => Math.abs(r - x) <= hOf(x));
  for (let i = 0; i + 1 < xs.length; i++) {
    const a = xs[i] ?? Number.NaN;
    const z = xs[i + 1] ?? Number.NaN;
    const cell = { lo: a, hi: z };
    if (excludesZero(hornerEnclosure(f, cell))) continue; // (A)
    if (!excludesZero(hornerEnclosure(df, cell))) return false; // neither (A) nor (B)
    const sa = endSign(i, a);
    const sz = endSign(i + 1, z);
    if (sa !== 0 && sz !== 0) {
      if (sa === sz) continue; // monotone, same sign at both ends: no root
      if (reals.some((r) => a - hOf(a) <= r && r <= z + hOf(z))) continue; // its one root is claimed
      return false;
    }
    if ((sa === 0 && !claimNear(a)) || (sz === 0 && !claimNear(z))) return false;
  }
  return true;
}

/** Step 7: a 2001-point sign scan of the window, where step 6 cannot run. */
const signScanStep: RootsStep = {
  id: 'roots.signScan',
  obligations: ['roots.complete'],
  strength: 'numeric',
  // Static (a budget skip never changes it): the claim kind matches and the exact kernel cannot run
  // for a reason other than F = 0 (3.6.1: "runs only when step 6 cannot").
  applies: (ctx) => completeClaim(ctx.claim) && ctx.exact().kind === 'skip',
  skipParams: (ctx) => scanParams(ctx, 0),
  run(ctx) {
    // Controller ruling 56: a real-axis scan is no evidence about non-real roots, and a complete claim
    // with a non-real value needs the disk certificate of revision ruling 33, which only step 6 has.
    if (claimValues(ctx.claim).some(isComplexValue)) {
      return skipped(signScanStep, signScanStep.skipParams(ctx), 'unsupported');
    }
    const [lo, hi] = scanWindow(ctx);
    const step = (hi - lo) / 2000;
    const xs = Array.from({ length: 2001 }, (_, i) => lo + (i * (hi - lo)) / 2000);
    const vs = xs.map((x) => ctx.f(x));
    const clean = vs.map(isClean);
    const cleanCount = clean.filter(Boolean).length;
    const params = scanParams(ctx, cleanCount);
    if (cleanCount < MIN_CLEAN_SAMPLES) {
      return skipped(signScanStep, params, 'insufficient-samples', cleanCount);
    }
    const reals = realClaims(ctx.claim);
    const at = (i: number): number => xs[i] ?? Number.NaN;
    const val = (i: number): number => vs[i] ?? Number.NaN;
    const cleanIndices = clean.flatMap((ok, i) => (ok ? [i] : []));
    let marked = false;

    // Rule 2: a sign change between neighbouring clean values with no real claim in [a - h(a), b + h(b)].
    for (let p = 0; p + 1 < cleanIndices.length; p++) {
      const i = cleanIndices[p] ?? 0;
      const j = cleanIndices[p + 1] ?? 0;
      const [a, b, fa, fb] = [at(i), at(j), val(i), val(j)];
      if (Math.sign(fa) * Math.sign(fb) !== -1) continue;
      if (reals.some((r) => a - hOf(a) <= r && r <= b + hOf(b))) continue;
      const ea = evalInterval(ctx.F, pointAt(ctx, a));
      const eb = evalInterval(ctx.F, pointAt(ctx, b));
      const certified =
        Math.abs(fa) > 1e3 * resScale(ctx, a) &&
        Math.abs(fb) > 1e3 * resScale(ctx, b) &&
        ((ea.lo > 0 && eb.hi < 0) || (ea.hi < 0 && eb.lo > 0)) &&
        continuousOver(ctx, a, b);
      if (certified) {
        return failed(
          signScanStep,
          { ...params, a: formatNumber(a), b: formatNumber(b) },
          {
            kind: 'bracket',
            variable: ctx.variable,
            lo: a,
            hi: b,
            fLo: formatNumber(fa),
            fHi: formatNumber(fb),
          },
          cleanCount,
        );
      }
      // An uncertified pair marks the scan inconclusive (D2). The pole exemption of 3.6.1 (abs F
      // rising toward the gap) could only matter for a polynomial, the one F that can pass, and a
      // polynomial has no pole (controller ruling 49).
      marked = true;
    }

    // Rules 2a, 3 and the pass concern polynomial F only: rule 4 makes any other F inconclusive, so
    // they could not change its outcome (controller ruling 49, 3.7 bound). A polynomial passes only
    // when every sample is clean (controller ruling 47: a root can hide where abs F > 1e12), and its
    // window holds [-B, B], so an options.domain narrower than the Cauchy bound (3.7) cannot turn a
    // scan of part of R into a completeness pass (D4).
    if (ctx.poly === null || cleanCount < xs.length || !holdsEveryRealRoot(ctx, lo, hi)) {
      return skipped(signScanStep, params, 'inconclusive', cleanCount);
    }

    // Rule 2a: a clean grid point within the residual scale and no real claim within step + h of it.
    for (const i of cleanIndices) {
      if (marked) break;
      const x = at(i);
      if (
        Math.abs(val(i)) <= resScale(ctx, x) &&
        !reals.some((r) => Math.abs(r - x) <= step + hOf(x))
      ) {
        marked = true;
      }
    }

    // Rule 3: a local minimum of abs(F) without a sign change that refines to within the residual
    // scale marks the scan, whether or not a claim lies near it (controller ruling 51: one refined
    // minimum per span can land on a claimed root while a second root in the same span is missing).
    // More than MAX_SCAN_MINIMA minima would pass the 3.7 bound: inconclusive (ruling 49).
    const minima = marked ? [] : scanMinima(vs, clean);
    if (minima.length > MAX_SCAN_MINIMA) marked = true;
    for (const { from, to } of minima) {
      if (marked) break;
      const min = goldenMinimum(ctx.f, at(from - 1), at(to + 1));
      if (min.v <= resScale(ctx, min.x)) marked = true;
    }

    // Rule 4: F is a polynomial here (non-polynomial F returned inconclusive above: 3.6.1 (c)). Rules
    // 2a and 3 are searches; the pass also needs every grid cell certified (controller ruling 59).
    if (marked || ctx.dense === null || !cellsCertified(ctx.dense, xs, reals)) {
      return skipped(signScanStep, params, 'inconclusive', cleanCount);
    }
    return passed(signScanStep, params, cleanCount);
  },
};

const ROOT_STEPS: readonly RootsStep[] = [
  finiteStep,
  identicallyZeroStep,
  allRealsProbeStep,
  substituteStep,
  exactIsolationStep,
  sturmCountStep,
  signScanStep,
];

/**
 * Spec 3.6.1 "Displayed digits": the decimal both ends of a bracket agree on. The largest d <= 17
 * at which both ends round to the same d-significant-digit decimal (never across 0); else fixed
 * point with the largest f <= 17 fractional digits at which both agree (a negative zero reads as
 * zero); else the bracket itself.
 */
export function certifiedDecimal(lo: Rational, hi: Rational): string {
  const a = toNumber(lo);
  const b = toNumber(hi);
  for (let d = 17; d >= 1; d--) {
    const s = a.toPrecision(d);
    if (s === b.toPrecision(d) && !(a < 0 && 0 < b)) return s;
  }
  const unsign = (s: string): string => (/^-0[.]?0*$/.test(s) ? s.slice(1) : s);
  for (let f = 17; f >= 0; f--) {
    const s = unsign(a.toFixed(f));
    if (s === unsign(b.toFixed(f))) return s;
  }
  return `[${formatNumber(a)}, ${formatNumber(b)}]`;
}

/**
 * The Sturm sequences of g_1, g_2, ... with g_0 = F and g_i = gcd(g_(i-1), g_(i-1)'), stopping at
 * degree < 1 (3.6.1 "Multiplicity"). null when a gcd or a sequence stops at STURM_MAX_BITS.
 */
function multiplicityChain(dense: Dense): readonly (readonly Dense[])[] | null {
  const chain: (readonly Dense[])[] = [];
  for (let g = dense; denseDegree(g) >= 1; ) {
    const next = polyGcd(g, denseDerivative(g), STURM_MAX_BITS);
    if (next === null) return null;
    if (denseDegree(next) < 1) break;
    const seq = sturmSequence(next, STURM_MAX_BITS);
    if (seq === null) return null;
    chain.push(seq);
    g = next;
  }
  return chain;
}

/**
 * Receipt.certifiedRoots (3.6.1): for a set claim with F a univariate polynomial, one entry per
 * distinct real claim. The decimal needs a proved receipt and a passed roots.exactIsolation; the
 * multiplicity needs only the step-5 bracket, and is shown only when the claim's equals the
 * certified 1 + #{i >= 1 : g_i has a root in the bracket}.
 */
function certifiedRootsOf(
  ctx: RootsContext,
  state: PipelineState,
  verdict: Receipt['verdict'],
): Receipt['certifiedRoots'] {
  const { claim, dense } = ctx;
  if (claim.kind !== 'set' || dense === null) return undefined;
  const isolated = state.outcomes.get('roots.exactIsolation')?.status === 'pass';
  const chain = once(() => multiplicityChain(dense));
  return distinctReals(claim).map(({ index, value }) => {
    const bracket = isolated ? state.brackets.get(index) : undefined;
    if (bracket === undefined) return { value, decimal: null, multiplicity: null };
    const seqs = chain();
    const certified =
      seqs === null
        ? null
        : 1 + seqs.filter((seq) => countRealRoots(seq, bracket.lo, bracket.hi) >= 1).length;
    const claimed = claim.roots[index]?.multiplicity;
    return {
      value,
      decimal: verdict === 'proved' ? certifiedDecimal(bracket.lo, bracket.hi) : null,
      multiplicity: certified !== null && claimed === certified ? certified : null,
    };
  });
}

/** The skip reasons that mean a numeric check computed with float64 (contract 7). */
const RAN_REASONS: ReadonlySet<SkipReason> = new Set([
  'inconclusive',
  'insufficient-samples',
  'unstable',
]);

/** A check that computed: it passed, failed, or was skipped for a reason reached by computing. */
const ran = (c: CheckOutcome): boolean =>
  c.status === 'pass' || c.status === 'fail' || RAN_REASONS.has(c.reason);

/**
 * Contract 7: the assumptions of a computed receipt, in ASSUMPTION_IDS order. `domain.window`
 * records step 7's window D (`window()`, its `{ lo, hi }`) when roots.signScan ran;
 * `precision.float64` records a numeric check that computed in floats.
 */
function assumptionsOf(
  F: ExpressionNode,
  claim: RootsClaim,
  options: VerifyOptions,
  checks: readonly CheckOutcome[],
  window: () => TraceParams,
): readonly Assumption[] {
  const present = new Map<AssumptionId, TraceParams>([['domain.real', {}]]);
  if (containsFunction(F, TRIG)) {
    present.set(options.angleUnit === 'deg' ? 'angle.degrees' : 'angle.radians', {});
  }
  if (containsFunction(F, LOG)) present.set('log.natural', {});
  if (checks.some((c) => c.checkId === 'roots.signScan' && ran(c))) {
    present.set('domain.window', window());
  }
  // roots.substitute passing over non-real claims only was decided by the exact root disk (the float
  // pre-filter only refuses), so it records no float computation; any other numeric check that ran does.
  const exactDiskOnly = (c: CheckOutcome): boolean =>
    c.checkId === 'roots.substitute' &&
    c.status === 'pass' &&
    claimValues(claim).every(isComplexValue);
  if (checks.some((c) => c.strength === 'numeric' && ran(c) && !exactDiskOnly(c))) {
    present.set('precision.float64', {});
  }
  if (claim.kind === 'set' && !claim.complete) present.set('claim.some', {});
  return ASSUMPTION_IDS.flatMap((id) => {
    const params = present.get(id);
    return params === undefined ? [] : [{ id, params }];
  });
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
    exact: () => ({ kind: 'skip', reason: 'unsupported' }),
    squareFree: () => null,
    exhausted: () => true,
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

/**
 * The most claimed values verifyRoots checks (controller ruling 65; spec 3.7): above it every step
 * after roots.finite is skipped `too-large`, so the receipt is never stronger than unverified and every
 * check stays bounded.
 */
export const MAX_CLAIMS = 1024;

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
  // A NaN budgetMs would never be reached (every comparison with NaN is false): it reads as the default.
  const { budgetMs = DEFAULT_BUDGET_MS } = options;
  const clock = startBudget(
    Number.isNaN(budgetMs) ? DEFAULT_BUDGET_MS : budgetMs,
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
  const polyReason = 'poly' in built ? null : built.reason;
  const dense = poly === null ? null : univariate(poly, variable);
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
    polyReason,
    dense,
    freeVariables: [...extractVariables(F)].filter((name) => name !== variable),
    claimText,
    exact: once(() => exactKernelOf(dense, polyReason)),
    squareFree: once(() => squareFreeOf(dense)),
    exhausted: () => clock.exhausted(),
  };

  const state = emptyState();
  const checks: CheckOutcome[] = [];
  // Every step after roots.finite (which is O(n)) is skipped `too-large` above MAX_CLAIMS claims.
  const tooMany = claimValues(claim).length > MAX_CLAIMS;
  let budgetHit = false;
  for (const step of ROOT_STEPS) {
    if (!step.applies(ctx, state)) continue;
    budgetHit ||= clock.exhausted();
    const outcome = budgetHit
      ? skipped(step, step.skipParams(ctx), 'budget')
      : step.id === 'roots.finite'
        ? step.run(ctx, state)
        : ctx.freeVariables.length > 0
          ? skipped(step, step.skipParams(ctx), 'unsupported')
          : tooMany
            ? skipped(step, step.skipParams(ctx), 'too-large')
            : step.run(ctx, state);
    state.outcomes.set(step.id, outcome);
    checks.push(outcome);
  }

  // P6: a budget skip may only lower a verdict. A numeric check on an obligation of a budget-skipped
  // exact check is re-emitted as skipped `budget`: a fail, because combineVerdict rule 1a could not
  // weigh it against the exact check, and a pass (controller ruling 63), because the exact check could
  // have refuted the obligation (x^3 - 3x^2 + 3x - 1 = 0 claimed {1.001} passes step 4 by the term
  // scale and is refuted by step 5).
  const cut = new Set<ObligationId>(
    checks
      .filter((c) => c.status === 'skipped' && c.reason === 'budget' && c.strength === 'exact')
      .flatMap((c) => c.obligations),
  );
  const settled = checks.map((c) =>
    c.status !== 'skipped' && c.strength === 'numeric' && c.obligations.some((id) => cut.has(id))
      ? skippedFrom(c, 'budget')
      : c,
  );

  const combined = combineVerdict(settled, obligations);
  // After combineVerdict: a certified decimal needs the verdict (3.6.1).
  const certifiedRoots = certifiedRootsOf(ctx, state, combined.verdict);
  return {
    ...envelope,
    readAs: `${formatAst(lhs)} = ${formatAst(rhs)}`,
    verdict: combined.verdict,
    obligations: combined.obligations,
    checks: combined.checks,
    assumptions: assumptionsOf(F, claim, options, combined.checks, () => windowParams(ctx)),
    seed: ctx.seed,
    elapsedMs: clock.elapsed(),
    ...(certifiedRoots === undefined ? {} : { certifiedRoots }),
  };
}

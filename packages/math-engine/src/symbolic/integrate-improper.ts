/**
 * Improper Integrals Handler
 *
 * Handles integration with:
 * - Infinite limits (∫[a,∞] or ∫[-∞,b] or ∫[-∞,∞])
 * - Singularities at endpoints or interior points, taken as limits
 * - Divergence detection, with Cauchy principal values labelled as such
 *
 * @module @nextcalc/math-engine/symbolic/integrate-improper
 */

import type { ExpressionNode } from '../parser/ast';
import {
  createConstantNode,
  createFunctionNode,
  createOperatorNode,
  createSymbolNode,
  createUnaryOperatorNode,
  type FunctionNode,
  NodeType,
  type OperatorNode,
  type UnaryOperatorNode,
} from '../parser/ast';
import { evaluate } from '../parser/evaluator';
import { parse } from '../parser/parser';
import {
  IntegrationError,
  type IntegrationResult,
  integrateNumerical,
  type NumericalIntegrationConfig,
} from './integrate-numerical';

/**
 * Improper integral configuration
 */
export interface ImproperIntegralConfig extends NumericalIntegrationConfig {
  /** Strategy for infinite limits */
  infiniteStrategy?: 'substitution' | 'truncation';

  /** Singularity handling */
  singularityStrategy?: 'subtraction' | 'transformation' | 'adaptive';

  /** Detect oscillatory behavior */
  detectOscillation?: boolean;

  /** Truncation point for infinite integrals (default: based on decay) */
  truncationPoint?: number;
}

/**
 * Substitute a variable in an expression with another expression
 * Creates a deep copy with the substitution applied
 */
function substituteVariable(
  expr: ExpressionNode,
  variable: string,
  replacement: ExpressionNode,
): ExpressionNode {
  switch (expr.type) {
    case NodeType.ConstantNode:
      return expr;

    case NodeType.SymbolNode:
      if (expr.name === variable) {
        return replacement;
      }
      return expr;

    case NodeType.OperatorNode: {
      const opNode = expr as OperatorNode;
      return createOperatorNode(opNode.op, opNode.fn, [
        substituteVariable(opNode.args[0], variable, replacement),
        substituteVariable(opNode.args[1], variable, replacement),
      ] as const);
    }

    case NodeType.UnaryOperatorNode: {
      const unaryNode = expr as UnaryOperatorNode;
      return createUnaryOperatorNode(unaryNode.op, unaryNode.fn, [
        substituteVariable(unaryNode.args[0], variable, replacement),
      ] as const);
    }

    case NodeType.FunctionNode: {
      const fnNode = expr as FunctionNode;
      return createFunctionNode(
        fnNode.fn,
        fnNode.args.map((arg) => substituteVariable(arg, variable, replacement)),
      );
    }

    default:
      // For any other node type (ParenthesisNode, AccessorNode), return as-is
      return expr;
  }
}

/**
 * Check if function appears to decay exponentially
 * Planned: optimize infinite integrals by detecting exponential decay in the integrand
 */
// function hasExponentialDecay(
//   expr: ExpressionNode,
//   variable: string,
//   x: number
// ): boolean {
//   const testPoints = [x, x * 2, x * 4];
//   const values: number[] = [];
//
//   for (const point of testPoints) {
//     const result = evaluate(expr, { variables: { [variable]: point } });
//     if (!result.success) return false;
//
//     const value = Math.abs(Number(result.value));
//     if (!Number.isFinite(value)) return false;
//
//     values.push(value);
//   }
//
//   // Check if values decrease exponentially
//   const val0 = values[0];
//   const val1 = values[1];
//   const val2 = values[2];
//   if (val0 === undefined || val1 === undefined || val2 === undefined) return false;
//   const ratio1 = val1 / val0;
//   const ratio2 = val2 / val1;
//
//   return ratio1 < 0.5 && ratio2 < 0.5 && Math.abs(ratio1 - ratio2) < 0.1;
// }

/** Default absolute tolerance, matching `integrateNumerical`. */
const DEFAULT_TOLERANCE = 1e-10;

/** Each excision step shrinks the excised gap by this factor. */
const SCALE_FACTOR = 100;

/** Number of excision widths: L/100, L/10^4, …, L/10^10 for an interval of length L. */
const EXCISION_STEPS = 5;

/**
 * Truncation starts this far past the lower bound, grows the cut-off tenfold per step and stops
 * beyond `TRUNCATION_MAX`.
 */
const TRUNCATION_START = 10;
const TRUNCATION_FACTOR = 10;
const TRUNCATION_MAX = 1e12;

/**
 * Divergence threshold: same-sign tail pieces whose successive ratios stay at or above this value
 * are treated as divergent unless `judgeTail` has already accepted them as a geometric tail.
 */
const CONVERGENT_RATIO = 0.9;
/**
 * Largest piece ratio `judgeTail` accepts as a geometric tail; nearer 1 the Aitken remainder
 * s·r/(1 − r) is too sensitive to the ratio for any estimate to be trusted.
 */
const GEOMETRIC_RATIO_MAX = 0.99;

/** Grid used to look for interior singularities. */
const INTERIOR_GRID = 64;
const MAX_INTERIOR_SINGULARITIES = 16;

/** A value this many times larger than its surroundings marks a pole. */
const BLOW_UP_FACTOR = 1e6;

/**
 * Default `maxIterations` for the pieces of an improper integral. Pieces next to a singularity
 * or over a long truncated range need deeper adaptive refinement than the `integrateNumerical`
 * default of 1000 (nine levels) to meet an absolute tolerance.
 */
const IMPROPER_MAX_ITERATIONS = 2 ** 16;

/**
 * Evaluate the integrand, returning `null` where it is undefined or non-finite.
 */
function sample(expr: ExpressionNode, variable: string, x: number): number | null {
  const result = evaluate(expr, { variables: { [variable]: x } });
  if (!result.success || result.value === null || result.value === undefined) return null;
  const value = Number(result.value);
  return Number.isFinite(value) ? value : null;
}

/**
 * True when the integrand cannot be evaluated at `endpoint` or blows up there relative to a
 * point just inside the interval (towards `other`).
 */
function isSingularEndpoint(
  expr: ExpressionNode,
  variable: string,
  endpoint: number,
  other: number,
): boolean {
  const atEndpoint = sample(expr, variable, endpoint);
  if (atEndpoint === null) return true;
  const inside = sample(expr, variable, endpoint + (other - endpoint) * 1e-3);
  return inside !== null && Math.abs(atEndpoint) > BLOW_UP_FACTOR * Math.max(1, Math.abs(inside));
}

/**
 * Locate the maximum of |f| on [lo, hi] by ternary search (|f| is unimodal near a pole).
 * Returns the first point where f is undefined, if the search meets one.
 */
function locatePeak(expr: ExpressionNode, variable: string, lo: number, hi: number): number {
  const magnitude = (x: number): number => {
    const value = sample(expr, variable, x);
    return value === null ? Infinity : Math.abs(value);
  };

  let left = lo;
  let right = hi;
  for (let i = 0; i < 200; i++) {
    if (right - left <= Number.EPSILON * Math.max(Math.abs(left), Math.abs(right), 1)) break;
    const m1 = left + (right - left) / 3;
    const m2 = right - (right - left) / 3;
    const f1 = magnitude(m1);
    const f2 = magnitude(m2);
    if (f1 === Infinity) return m1;
    if (f2 === Infinity) return m2;
    if (f1 < f2) left = m1;
    else right = m2;
  }
  return (left + right) / 2;
}

/**
 * Find interior singularities of the integrand on (a, b): grid points where it is undefined,
 * and poles between grid points, found by refining every pronounced local maximum of |f| and
 * keeping those where |f| blows up.
 */
function findInteriorSingularities(
  expr: ExpressionNode,
  variable: string,
  a: number,
  b: number,
): number[] {
  const h = (b - a) / INTERIOR_GRID;
  const xs = Array.from({ length: INTERIOR_GRID + 1 }, (_, i) => a + i * h);
  const magnitudes = xs.map((x) => {
    const value = sample(expr, variable, x);
    return value === null ? Infinity : Math.abs(value);
  });

  const finite = magnitudes.filter(Number.isFinite).sort((p, q) => p - q);
  const typical = Math.max(1, finite[Math.floor(finite.length / 2)] ?? 1);
  const minSeparation = (b - a) * 1e-12;

  const found: number[] = [];
  const add = (x: number): void => {
    if (x - a <= minSeparation || b - x <= minSeparation) return;
    if (found.some((y) => Math.abs(y - x) <= minSeparation)) return;
    found.push(x);
  };

  for (let i = 0; i <= INTERIOR_GRID; i++) {
    const m = magnitudes[i] ?? 0;
    if (m === Infinity) {
      add(xs[i] ?? a);
      continue;
    }
    const before = magnitudes[i - 1] ?? 0;
    const after = magnitudes[i + 1] ?? 0;
    if (m < before || m < after || m <= 4 * typical) continue;

    const peak = locatePeak(
      expr,
      variable,
      xs[Math.max(0, i - 1)] ?? a,
      xs[Math.min(INTERIOR_GRID, i + 1)] ?? b,
    );
    const atPeak = sample(expr, variable, peak);
    if (atPeak === null || Math.abs(atPeak) > BLOW_UP_FACTOR * typical) add(peak);
  }

  if (found.length > MAX_INTERIOR_SINGULARITIES) {
    throw new IntegrationError(
      `Integrand is undefined at more than ${MAX_INTERIOR_SINGULARITIES} points of [${a}, ${b}]`,
    );
  }

  return found.sort((p, q) => p - q);
}

/** Verdict on a sequence of tail pieces (excision strips or truncation strips). */
type TailVerdict =
  | { kind: 'convergent'; remainder: number }
  | { kind: 'divergent'; sign: number }
  | { kind: 'unsettled' };

/**
 * Judge whether successive tail pieces s_k = I(ε_{k+1}) − I(ε_k) settle.
 *
 * - The last two pieces are negligible: convergent.
 * - The last three pieces share a sign, both ratios r1, r2 are below 0.99, and the Aitken
 *   remainder s·r2/(1 − r2) is insensitive to the ratio drift — |s|·|r2 − r1|/(1 − max r)² is
 *   within max(10·tolerance, 1e-6·|total + remainder|): convergent, with that geometric remainder.
 * - Otherwise, the last pieces (up to four) share a sign and the last two ratios do not shrink
 *   (r ≥ 0.9): divergent to ±∞. Bounded oscillating pieces rarely pass this, so they stay
 *   unsettled.
 * - Anything else (oscillating pieces, erratic ratios) is unsettled.
 */
function judgeTail(pieces: readonly number[], total: number, tolerance: number): TailVerdict {
  const negligible = (s: number): boolean =>
    Math.abs(s) <= Math.max(10 * tolerance, 1e-12 * Math.abs(total));
  const last = pieces.at(-1) ?? 0;
  const prev = pieces.at(-2) ?? 0;
  const before = pieces.at(-3) ?? 0;

  if (pieces.length >= 2 && negligible(last) && negligible(prev)) {
    return { kind: 'convergent', remainder: 0 };
  }

  const sameSign = (p: number, q: number): boolean => p !== 0 && Math.sign(p) === Math.sign(q);
  if (pieces.length >= 3 && sameSign(last, prev) && sameSign(prev, before)) {
    const r1 = prev / before;
    const r2 = last / prev;
    const remainder = (last * r2) / (1 - r2);
    const drift = (Math.abs(last) * Math.abs(r2 - r1)) / (1 - Math.max(r1, r2)) ** 2;
    if (
      Math.max(r1, r2) < GEOMETRIC_RATIO_MAX &&
      drift <= Math.max(10 * tolerance, 1e-6 * Math.abs(total + remainder))
    ) {
      return { kind: 'convergent', remainder };
    }
  }

  const recent = pieces.slice(-4);
  const growing = recent.every((p, i) => {
    const next = recent[i + 1];
    if (next === undefined) return true;
    if (!sameSign(next, p)) return false;
    return i < recent.length - 3 || next / p >= CONVERGENT_RATIO;
  });
  if (recent.length >= 2 && growing) {
    return { kind: 'divergent', sign: Math.sign(last) };
  }

  return { kind: 'unsettled' };
}

/**
 * `integrateNumerical` on one piece. A piece whose own error estimate meets the tolerance counts
 * as converged even when a sub-interval hit the depth cap.
 */
function integratePiece(
  expr: ExpressionNode,
  variable: string,
  lo: number,
  hi: number,
  config: ImproperIntegralConfig,
): IntegrationResult {
  const result = integrateNumerical(expr, variable, lo, hi, config);
  const tolerance = config.tolerance ?? DEFAULT_TOLERANCE;
  return result.converged || result.error > tolerance ? result : { ...result, converged: true };
}

/**
 * Integrate successive tail pieces until one fails because the integrand overflows or is
 * undefined there; `failed` reports whether that happened.
 */
function collectPieces(
  count: number,
  piece: (k: number) => IntegrationResult,
): { pieces: IntegrationResult[]; failed: boolean } {
  const pieces: IntegrationResult[] = [];
  for (let k = 0; k < count; k++) {
    try {
      pieces.push(piece(k));
    } catch (error) {
      if (!(error instanceof IntegrationError)) throw error;
      return { pieces, failed: true };
    }
  }
  return { pieces, failed: false };
}

/**
 * Verdict when the integrand overflows or is undefined further along the tail: divergent with
 * the sign of the last finite piece, or unsettled when that sign is unknown.
 */
function overflowVerdict(lastValue: number): TailVerdict {
  return lastValue === 0
    ? { kind: 'unsettled' }
    : { kind: 'divergent', sign: Math.sign(lastValue) };
}

/**
 * Sum the results of adjacent pieces of one integral.
 */
function combine(
  parts: readonly IntegrationResult[],
  warnings: readonly string[] = [],
): IntegrationResult {
  return {
    value: parts.reduce((sum, p) => sum + p.value, 0),
    error: parts.reduce((sum, p) => sum + p.error, 0),
    evaluations: parts.reduce((sum, p) => sum + p.evaluations, 0),
    subdivisions: parts.reduce((sum, p) => sum + p.subdivisions, 0),
    converged: parts.every((p) => p.converged),
    warnings: [...parts.flatMap((p) => p.warnings), ...warnings],
  };
}

/**
 * A divergence verdict built on pieces that missed both their tolerance and a relative accuracy
 * of 1e-6 (for example a long truncation piece of an oscillating integrand, which adaptive
 * sampling aliases) is not trusted: it becomes unsettled.
 */
function trusted(verdict: TailVerdict, pieces: readonly IntegrationResult[]): TailVerdict {
  return verdict.kind === 'divergent' &&
    pieces.some((p) => !p.converged && p.error > 1e-6 * Math.abs(p.value))
    ? { kind: 'unsettled' }
    : verdict;
}

/**
 * Close a limit process: add the extrapolated remainder for a convergent tail, or return a
 * flagged result (value ±∞ or NaN, `converged: false`) for a divergent or unsettled one.
 */
function settle(
  parts: readonly IntegrationResult[],
  verdict: TailVerdict,
  where: string,
  warnings: readonly string[] = [],
): IntegrationResult {
  const combined = combine(parts, warnings);

  switch (verdict.kind) {
    case 'convergent':
      return {
        ...combined,
        value: combined.value + verdict.remainder,
        error: combined.error + Math.abs(verdict.remainder),
      };
    case 'divergent':
      return {
        ...combined,
        value: verdict.sign * Infinity,
        error: Infinity,
        converged: false,
        warnings: [...combined.warnings, `Integral diverges ${where}`],
      };
    case 'unsettled':
      return {
        ...combined,
        value: Number.NaN,
        error: Infinity,
        converged: false,
        warnings: [
          ...combined.warnings,
          `Integral does not settle ${where}: it diverges or oscillates without converging`,
        ],
      };
  }
}

/**
 * ∫[lo, hi] f with a singularity at one end, as the limit over excision widths
 * ε_k = L/100^k (k = 1…5): I(ε_1) plus strips I(ε_{k+1}) − I(ε_k), judged by `judgeTail`.
 */
function integrateExcised(
  expr: ExpressionNode,
  variable: string,
  lo: number,
  hi: number,
  singularAt: 'lo' | 'hi',
  config: ImproperIntegralConfig,
  where: string,
): IntegrationResult {
  const tolerance = config.tolerance ?? DEFAULT_TOLERANCE;
  const length = hi - lo;
  const widths = Array.from({ length: EXCISION_STEPS }, (_, k) => length / SCALE_FACTOR ** (k + 1));
  const near = (w: number): number => (singularAt === 'lo' ? lo + w : hi - w);
  const oriented = (from: number, to: number): IntegrationResult =>
    singularAt === 'lo'
      ? integratePiece(expr, variable, from, to, config)
      : integratePiece(expr, variable, to, from, config);

  const first = widths[0] ?? length;
  const base = singularAt === 'lo' ? oriented(near(first), hi) : oriented(near(first), lo);
  const { pieces: strips, failed } = collectPieces(EXCISION_STEPS - 1, (k) =>
    oriented(near(widths[k + 1] ?? first), near(widths[k] ?? first)),
  );

  const verdict = failed
    ? overflowVerdict((strips.at(-1) ?? base).value)
    : trusted(
        judgeTail(
          strips.map((s) => s.value),
          base.value + strips.reduce((sum, s) => sum + s.value, 0),
          tolerance,
        ),
        strips,
      );

  const smallest = widths.at(-1) ?? first;
  return settle([base, ...strips], verdict, where, [
    `Singularity at ${variable} = ${singularAt === 'lo' ? lo : hi} handled as a limit (ε down to ${smallest.toExponential(1)})`,
  ]);
}

/**
 * ∫[lo, hi] f where the only possible singularities are at the ends; both singular ends are
 * handled by splitting at the midpoint.
 */
function integrateSegment(
  expr: ExpressionNode,
  variable: string,
  lo: number,
  hi: number,
  config: ImproperIntegralConfig,
): IntegrationResult {
  const loSingular = isSingularEndpoint(expr, variable, lo, hi);
  const hiSingular = isSingularEndpoint(expr, variable, hi, lo);

  if (loSingular && hiSingular) {
    const mid = (lo + hi) / 2;
    return combine([
      integrateExcised(expr, variable, lo, mid, 'lo', config, `at ${variable} = ${lo}`),
      integrateExcised(expr, variable, mid, hi, 'hi', config, `at ${variable} = ${hi}`),
    ]);
  }
  if (loSingular)
    return integrateExcised(expr, variable, lo, hi, 'lo', config, `at ${variable} = ${lo}`);
  if (hiSingular)
    return integrateExcised(expr, variable, lo, hi, 'hi', config, `at ${variable} = ${hi}`);
  return integratePiece(expr, variable, lo, hi, config);
}

/**
 * Cauchy principal value of ∫[a, b] f around an interior singularity c: the limit of
 * ∫[a, c−δ] + ∫[c+δ, b] as δ → 0 over δ_k = min(c−a, b−c)/100^k.
 */
function principalValue(
  expr: ExpressionNode,
  variable: string,
  a: number,
  b: number,
  c: number,
  config: ImproperIntegralConfig,
): IntegrationResult {
  const tolerance = config.tolerance ?? DEFAULT_TOLERANCE;
  const half = Math.min(c - a, b - c);
  const deltas = Array.from({ length: EXCISION_STEPS }, (_, k) => half / SCALE_FACTOR ** (k + 1));
  const first = deltas[0] ?? half;

  const base = combine([
    integratePiece(expr, variable, a, c - first, config),
    integratePiece(expr, variable, c + first, b, config),
  ]);
  const strips = deltas.slice(1).map((d, k) => {
    const outer = deltas[k] ?? first;
    return combine([
      integratePiece(expr, variable, c - outer, c - d, config),
      integratePiece(expr, variable, c + d, c + outer, config),
    ]);
  });

  const verdict = judgeTail(
    strips.map((s) => s.value),
    base.value + strips.reduce((sum, s) => sum + s.value, 0),
    tolerance,
  );
  return settle([base, ...strips], verdict, `at ${variable} = ${c}, even as a principal value`);
}

/**
 * Finite-interval integral with singularity handling: interior singularities split the
 * interval, singular ends are integrated as limits, and a divergent integral around a single
 * interior pole falls back to its Cauchy principal value, labelled as such.
 */
function integrateFinite(
  expr: ExpressionNode,
  variable: string,
  a: number,
  b: number,
  config: ImproperIntegralConfig,
): IntegrationResult {
  if (config.detectSingularities === false || a === b) {
    return integratePiece(expr, variable, a, b, config);
  }
  if (a > b) {
    const flipped = integrateFinite(expr, variable, b, a, config);
    return { ...flipped, value: -flipped.value };
  }

  const interior = findInteriorSingularities(expr, variable, a, b);
  const points = [a, ...interior, b];
  const pieces = points
    .slice(0, -1)
    .map((lo, i) => integrateSegment(expr, variable, lo, points[i + 1] ?? b, config));
  const total = combine(
    pieces,
    interior.map((c) => `Split at singularity ${variable} = ${c}`),
  );

  const [left, right] = pieces;
  const [pole] = interior;
  if (
    Number.isFinite(total.value) ||
    pole === undefined ||
    interior.length !== 1 ||
    left === undefined ||
    right === undefined ||
    isSingularEndpoint(expr, variable, a, b) ||
    isSingularEndpoint(expr, variable, b, a) ||
    left.value !== -right.value
  ) {
    return total;
  }

  // ∞ − ∞ across one interior pole: the integral diverges; report its principal value.
  const pv = principalValue(expr, variable, a, b, pole, config);
  if (!Number.isFinite(pv.value)) return total;
  return {
    ...pv,
    converged: false,
    warnings: [
      ...total.warnings,
      ...pv.warnings,
      `Integral diverges at ${variable} = ${pole}; the value is its Cauchy principal value`,
    ],
  };
}

/**
 * ∫[a, ∞) f.
 *
 * - `substitution` (default): split at c = max(a, 1); integrate [a, c] directly and [c, ∞)
 *   through u = 1/x, which maps it onto u ∈ (0, 1/c] with integrand f(1/u)/u², taken as a
 *   limit as u → 0⁺.
 * - `truncation`: integrate [a, X] and add pieces [X, 10X] until they settle; an explicit
 *   `truncationPoint` cuts the integral there without estimating the tail.
 */
function integrateToInfinity(
  expr: ExpressionNode,
  variable: string,
  a: number,
  config: ImproperIntegralConfig,
  mirrored = false,
): IntegrationResult {
  const where = `as ${variable} → ${mirrored ? '−∞' : '∞'}`;
  const shown = (x: number): string => (mirrored ? -x : x).toExponential(2);

  if (config.infiniteStrategy === 'truncation') {
    if (config.truncationPoint !== undefined) {
      const cut = integrateFinite(expr, variable, a, config.truncationPoint, config);
      cut.warnings.push(
        `Infinite integral truncated at ${shown(config.truncationPoint)}; the tail is not estimated`,
      );
      return cut;
    }

    const tolerance = config.tolerance ?? DEFAULT_TOLERANCE;
    let x = Math.max(a, 0) + TRUNCATION_START;
    const head = integrateFinite(expr, variable, a, x, config);
    if (!Number.isFinite(head.value)) return head;

    const strips: IntegrationResult[] = [];
    let total = head.value;
    let verdict: TailVerdict = { kind: 'unsettled' };
    while (x < TRUNCATION_MAX) {
      const { pieces, failed } = collectPieces(1, () =>
        integratePiece(expr, variable, x, x * TRUNCATION_FACTOR, config),
      );
      const [strip] = pieces;
      if (failed || strip === undefined) {
        verdict = overflowVerdict((strips.at(-1) ?? head).value);
        break;
      }
      strips.push(strip);
      total += strip.value;
      x *= TRUNCATION_FACTOR;
      verdict = trusted(
        judgeTail(
          strips.map((s) => s.value),
          total,
          tolerance,
        ),
        strips,
      );
      if (verdict.kind === 'convergent') break;
    }

    return settle([head, ...strips], verdict, where, [
      `Infinite integral truncated at ${shown(x)}`,
    ]);
  }

  const c = Math.max(a, 1);
  const parts: IntegrationResult[] = [];
  if (a < c) parts.push(integrateFinite(expr, variable, a, c, config));

  // u = 1/x, dx = −du/u²: ∫[c, ∞) f(x) dx = ∫(0, 1/c] f(1/u)/u² du
  const u = createSymbolNode('u');
  const transformed: ExpressionNode = createOperatorNode('*', 'multiply', [
    substituteVariable(
      expr,
      variable,
      createOperatorNode('/', 'divide', [createConstantNode(1), u] as const),
    ),
    createOperatorNode('/', 'divide', [
      createConstantNode(1),
      createOperatorNode('^', 'pow', [u, createConstantNode(2)] as const),
    ] as const),
  ] as const);

  const tail = integrateExcised(transformed, 'u', 0, 1 / c, 'lo', config, where);
  tail.warnings.push(
    mirrored
      ? `Used substitution u = −1/${variable} on (−∞, ${-c}]`
      : `Used substitution u = 1/${variable} on [${c}, ∞)`,
  );
  parts.push(tail);

  return combine(parts);
}

/**
 * ∫(−∞, b] f(x) dx = ∫[−b, ∞) f(−t) dt, so the tail is sampled on the negative side.
 */
function integrateFromNegInfinity(
  expr: ExpressionNode,
  variable: string,
  b: number,
  config: ImproperIntegralConfig,
): IntegrationResult {
  const reflected = substituteVariable(
    expr,
    variable,
    createUnaryOperatorNode('-', 'unaryMinus', [createSymbolNode(variable)] as const),
  );
  return integrateToInfinity(
    reflected,
    variable,
    -b,
    {
      ...config,
      ...(config.truncationPoint !== undefined && { truncationPoint: -config.truncationPoint }),
    },
    true,
  );
}

/**
 * ∫(−∞, ∞) f = ∫(−∞, 0] f + ∫[0, ∞) f
 */
function integrateOverRealLine(
  expr: ExpressionNode,
  variable: string,
  config: ImproperIntegralConfig,
): IntegrationResult {
  return combine([
    integrateFromNegInfinity(expr, variable, 0, config),
    integrateToInfinity(expr, variable, 0, config),
  ]);
}

/**
 * Filon's method for oscillatory integrals
 *
 * Efficient for integrals of the form: ∫ f(x) * sin(ωx) dx or ∫ f(x) * cos(ωx) dx
 * Planned: automatic detection and handling of oscillatory integrals using Filon's method
 */
// function integrateOscillatory(
//   expr: ExpressionNode,
//   variable: string,
//   a: number,
//   b: number,
//   omega: number,
//   config: ImproperIntegralConfig
// ): IntegrationResult {
//   // For high-frequency oscillation, use adaptive method with careful subdivision
//   const n = Math.max(100, Math.ceil(Math.abs(omega * (b - a)) / Math.PI));
//
//   const result = integratePiece(expr, variable, a, b, {
//     ...config,
//     subdivisions: n,
//   });
//
//   result.warnings.push(
//     `Oscillatory integral with ω ≈ ${omega.toFixed(2)}, used ${n} subdivisions`
//   );
//
//   return result;
// }

/**
 * Main improper integral function
 *
 * A divergent integral is flagged rather than given a finite value: `value` is ±Infinity when
 * the pieces grow with one sign and NaN when they oscillate, `converged` is false and a warning
 * names where it diverges. Around a single interior pole the Cauchy principal value is returned
 * when it exists, with `converged: false` and a warning that says so.
 *
 * @param expression - Expression to integrate
 * @param variable - Variable of integration
 * @param a - Lower bound (use -Infinity for -∞)
 * @param b - Upper bound (use Infinity for ∞)
 * @param config - Configuration options
 * @returns Integration result
 *
 * @example
 * ```ts
 * // Integrate 1/x² from 1 to infinity
 * const result = integrateImproper(
 *   parse('1/x^2'),
 *   'x',
 *   1,
 *   Infinity,
 *   { infiniteStrategy: 'substitution' }
 * );
 *
 * console.log(result.value); // Should be close to 1
 * ```
 */
export function integrateImproper(
  expression: string | ExpressionNode,
  variable: string,
  a: number,
  b: number,
  config: ImproperIntegralConfig = {},
): IntegrationResult {
  const expr = typeof expression === 'string' ? parse(expression) : expression;
  const settings: ImproperIntegralConfig = {
    ...config,
    maxIterations: config.maxIterations ?? IMPROPER_MAX_ITERATIONS,
  };

  if (a === b) {
    return { value: 0, error: 0, evaluations: 0, subdivisions: 0, converged: true, warnings: [] };
  }

  if (a > b) {
    const flipped = integrateImproper(expr, variable, b, a, settings);
    return { ...flipped, value: -flipped.value };
  }

  if (a === -Infinity && b === Infinity) {
    return integrateOverRealLine(expr, variable, settings);
  }

  if (a === -Infinity) {
    return integrateFromNegInfinity(expr, variable, b, settings);
  }

  if (b === Infinity) {
    return integrateToInfinity(expr, variable, a, settings);
  }

  if (!Number.isFinite(a) || !Number.isFinite(b)) {
    throw new IntegrationError(`Invalid integration bounds [${a}, ${b}]`);
  }

  return integrateFinite(expr, variable, a, b, settings);
}

/**
 * Integrate with automatic singularity detection
 *
 * Convenience function that automatically handles improper integrals
 */
export function integrateAuto(
  expression: string | ExpressionNode,
  variable: string,
  a: number,
  b: number,
  config: ImproperIntegralConfig = {},
): IntegrationResult {
  // Enable singularity detection by default
  const autoConfig = {
    ...config,
    detectSingularities: config.detectSingularities ?? true,
  };

  return integrateImproper(expression, variable, a, b, autoConfig);
}

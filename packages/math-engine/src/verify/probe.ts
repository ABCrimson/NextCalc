/**
 * Probing, tolerance and seeds (spec 3.7). The point layout re-implements the one checkEquivalence
 * uses (equivalence.ts); it is not imported (P2). `seeded-rng` is the one runtime import outside
 * verify/ besides the parser and the AST: a dependency-free leaf that imports nothing, so it brings
 * in no code from a forbidden source (the import fence allows exactly it).
 */
import type { ExpressionNode } from '../parser/ast';
import { createSeededRandom } from '../problems/templates/seeded-rng';
import { formatAst } from './format';
import type { CheckId, Operation } from './types';

export interface ProbePlan {
  readonly variables: readonly string[];
  readonly count: number;
  readonly window: readonly [number, number];
}

/**
 * Per-check bound on probe points: spec 3.7 bounds one check at 4001 interpreter evaluations, so a
 * larger `count` (or Infinity) is clamped instead of looping without end.
 */
const MAX_PROBE_POINTS = 4000;

/** Orders strings by code point (not by locale), so probe and polynomial variable order is stable. */
export const byCodePoint = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

export function probePoints(
  plan: ProbePlan,
  seed: string,
  checkId: CheckId,
): ReadonlyArray<Readonly<Record<string, number>>> {
  const rng = createSeededRandom(`${seed}#${checkId}`);
  const variables = [...plan.variables].sort(byCodePoint);
  const n = Math.min(MAX_PROBE_POINTS, Math.max(0, Math.floor(plan.count)));
  const tail = Math.min(6, Math.max(1, Math.floor(n / 4)));
  const [lo, hi] = plan.window;
  const points: Array<Readonly<Record<string, number>>> = [];
  for (let i = 0; i < n; i++) {
    const isTail = i >= n - tail;
    // Own data properties via fromEntries: assigning `point['__proto__']` would run the setter and drop the variable.
    const entries: Array<[string, number]> = [];
    for (const v of variables) {
      const u = rng();
      entries.push([v, isTail ? 0.1 + u * 2.9 : lo + u * (hi - lo)]);
    }
    points.push(Object.fromEntries(entries));
  }
  return points;
}

/**
 * Scaled comparison: abs(a - b) <= tol * max(abs(a), abs(b), scale, Number.MIN_VALUE). Non-finite
 * inputs never match; a false result is the safe one (C1).
 */
export function approxEqual(a: number, b: number, tol: number, scale: number): boolean {
  if (!Number.isFinite(a) || !Number.isFinite(b) || !Number.isFinite(scale)) return false;
  const s = Math.max(Math.abs(a), Math.abs(b), scale, Number.MIN_VALUE);
  return Math.abs(a - b) <= tol * s;
}

export function isClean(v: number): boolean {
  return Number.isFinite(v) && Math.abs(v) <= 1e12;
}

export function deriveSeed(operation: Operation, inputAst: ExpressionNode, claim: string): string {
  return `${operation}|${formatAst(inputAst)}|${claim}`;
}

export interface BudgetClock {
  exhausted(): boolean;
  elapsed(): number;
}

/**
 * The latency budget of spec 3.7. A reading that is not finite, or that is earlier than the
 * entry reading, counts as an exhausted budget (a clock that cannot be trusted never grants more
 * time), and `elapsed()` reports 0 for such a reading, so `elapsedMs` is always a finite
 * non-negative number.
 */
export function startBudget(budgetMs: number, now: () => number): BudgetClock {
  const start = now();
  let spent = false; // latched: once the budget is hit, it stays hit (spec 3.7)
  return {
    exhausted: () => {
      const t = now(); // read once per call, even when already latched
      spent ||=
        !Number.isFinite(start) || !Number.isFinite(t) || t < start || t - start >= budgetMs;
      return spent;
    },
    elapsed: () => {
      const spentMs = now() - start;
      return Number.isFinite(spentMs) && spentMs >= 0 ? spentMs : 0;
    },
  };
}

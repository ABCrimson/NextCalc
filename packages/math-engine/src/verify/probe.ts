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

const byCodePoint = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

export function probePoints(
  plan: ProbePlan,
  seed: string,
  checkId: CheckId,
): ReadonlyArray<Readonly<Record<string, number>>> {
  const rng = createSeededRandom(`${seed}#${checkId}`);
  const variables = [...plan.variables].sort(byCodePoint);
  const n = Math.max(0, Math.floor(plan.count));
  const tail = Math.min(6, Math.max(1, Math.floor(n / 4)));
  const [lo, hi] = plan.window;
  const points: Array<Readonly<Record<string, number>>> = [];
  for (let i = 0; i < n; i++) {
    const isTail = i >= n - tail;
    const point: Record<string, number> = {};
    for (const v of variables) {
      const u = rng();
      point[v] = isTail ? 0.1 + u * 2.9 : lo + u * (hi - lo);
    }
    points.push(point);
  }
  return points;
}

export function approxEqual(a: number, b: number, tol: number, scale: number): boolean {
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

export function startBudget(budgetMs: number, now: () => number): BudgetClock {
  const start = now();
  return {
    exhausted: () => now() - start >= budgetMs,
    elapsed: () => now() - start,
  };
}

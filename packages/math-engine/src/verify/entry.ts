/**
 * The entry rules every verifier applies before it evaluates anything (ruling 95): the variable
 * gate, the tolerance and window gates, the default tolerance and its P5 param, and the budget
 * clock of 3.7. Moved out of verifyRoots with no behaviour change.
 */
import { isSymbolNode } from '../parser/ast';
import { parse } from '../parser/parser';
import type { TraceParams } from '../trace/step-trace'; // type-only, allowed by the import fence (P2)
import { formatNumber } from './format';
import { type BudgetClock, startBudget } from './probe';
import { DEFAULT_BUDGET_MS, type VerifyOptions } from './types';

/** The variable reads back as itself: parse(variable) is a symbol of exactly that name (ruling 37). */
export function isPlainVariable(variable: string): boolean {
  try {
    const node = parse(variable);
    return isSymbolNode(node) && node.name === variable;
  } catch {
    return false; // a ParseError: not a variable name
  }
}

/** The largest accepted options.tolerance (controller ruling 37): a looser pass is no evidence. */
export const MAX_TOLERANCE = 1e-6;

export const isValidTolerance = (t: number): boolean =>
  Number.isFinite(t) && t > 0 && t <= MAX_TOLERANCE;

/** A probe window: finite ends, lo < hi and a finite width (controller ruling 37). */
export const isValidWindow = ([lo, hi]: readonly [number, number]): boolean =>
  Number.isFinite(lo) && Number.isFinite(hi) && lo < hi && Number.isFinite(hi - lo);

/** The relative tolerance a check uses when options.tolerance is absent. */
export const DEFAULT_TOLERANCE = 1e-9;

export const toleranceOf = (options: VerifyOptions): number =>
  options.tolerance ?? DEFAULT_TOLERANCE;

/** A given options.tolerance is shown on the checks it governs (controller ruling 37, P5). */
export const toleranceParam = (options: VerifyOptions): TraceParams =>
  options.tolerance === undefined ? {} : { tolerance: formatNumber(options.tolerance) };

/**
 * The budget clock of 3.7 for one verifier call. A NaN budgetMs would never be reached (every
 * comparison with NaN is false): it reads as DEFAULT_BUDGET_MS. The clock is options.now, else
 * performance.now (the WebWorker lib).
 */
export function startVerifierBudget(options: VerifyOptions): BudgetClock {
  const { budgetMs = DEFAULT_BUDGET_MS } = options;
  return startBudget(
    Number.isNaN(budgetMs) ? DEFAULT_BUDGET_MS : budgetMs,
    options.now ?? (() => performance.now()),
  );
}

/**
 * What a verifier reads off the parsed input (ruling 95): the top-level term chain, the function
 * classes, and the assumptions of contract 7 every receipt records. Moved out of verifyRoots with no
 * behaviour change; a verifier adds its own assumptions to the map baseAssumptions returns.
 */
import type { ExpressionNode } from '../parser/ast';
import { isOperatorNode } from '../parser/ast';
import type { TraceParams } from '../trace/step-trace'; // type-only, allowed by the import fence (P2)
import { containsFunction } from './interp';
import { ran } from './outcome';
import {
  type AngleUnit,
  ASSUMPTION_IDS,
  type Assumption,
  type AssumptionId,
  type CheckOutcome,
} from './types';

/** The top-level `+` and binary `-` chain of `ast` as terms (no expansion; unary minus is a term). */
export function chainTerms(ast: ExpressionNode): readonly ExpressionNode[] {
  const terms: ExpressionNode[] = [];
  const stack: ExpressionNode[] = [ast];
  for (let node = stack.pop(); node !== undefined; node = stack.pop()) {
    if (isOperatorNode(node) && (node.op === '+' || node.op === '-')) stack.push(...node.args);
    else terms.push(node);
  }
  return terms;
}

/** The functions whose argument or value is an angle: their presence records angle.* (contract 7). */
export const TRIG_FUNCTIONS: ReadonlySet<string> = new Set([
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

/** `log` is the natural logarithm: its presence records log.natural (contract 7). */
export const LOG_FUNCTIONS: ReadonlySet<string> = new Set(['log']);

/** Piecewise-constant functions: a numeric identity check over them can fail but never pass (3.7). */
export const NON_ANALYTIC_FUNCTIONS: ReadonlySet<string> = new Set(['floor', 'ceil', 'round']);

/**
 * The assumptions every verifier records (contract 7): domain.real always, angle.degrees or
 * angle.radians when `ast` has a trig function, log.natural when it has log, precision.float64 when
 * a numeric check in `checks` ran. Returned mutable so a verifier adds its own (roots: domain.window,
 * claim.some; derivative: domain.common) before toAssumptions orders them.
 */
export function baseAssumptions(
  ast: ExpressionNode,
  angleUnit: AngleUnit,
  checks: readonly CheckOutcome[],
): Map<AssumptionId, TraceParams> {
  const present = new Map<AssumptionId, TraceParams>([['domain.real', {}]]);
  if (containsFunction(ast, TRIG_FUNCTIONS)) {
    present.set(angleUnit === 'deg' ? 'angle.degrees' : 'angle.radians', {});
  }
  if (containsFunction(ast, LOG_FUNCTIONS)) present.set('log.natural', {});
  if (checks.some((c) => c.strength === 'numeric' && ran(c))) {
    present.set('precision.float64', {});
  }
  return present;
}

/** The present assumptions as a receipt lists them, in ASSUMPTION_IDS order. */
export function toAssumptions(
  present: ReadonlyMap<AssumptionId, TraceParams>,
): readonly Assumption[] {
  return ASSUMPTION_IDS.flatMap((id) => {
    const params = present.get(id);
    return params === undefined ? [] : [{ id, params }];
  });
}

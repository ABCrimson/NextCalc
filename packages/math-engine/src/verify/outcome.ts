/**
 * Check outcomes shared by every verifier (ruling 95): the builders, the "computed" test of
 * contract 7 and the budget re-emission of P6, moved out of verifyRoots with no behaviour change.
 */
import type { TraceParams } from '../trace/step-trace'; // type-only, allowed by the import fence (P2)
import type { CheckId, CheckOutcome, ObligationId, SkipReason, Strength, Witness } from './types';
import { skippedFrom } from './verdict';

/** What an outcome builder reads from a check: its id, the obligations a pass discharges, its strength. */
export interface CheckSpec {
  readonly id: CheckId;
  readonly obligations: readonly ObligationId[];
  readonly strength: Strength;
}

const base = (spec: CheckSpec, params: TraceParams, samples?: number) => ({
  checkId: spec.id,
  obligations: spec.obligations,
  strength: spec.strength,
  params,
  ...(samples === undefined ? {} : { samples }),
});

export const passed = (spec: CheckSpec, params: TraceParams, samples?: number): CheckOutcome => ({
  ...base(spec, params, samples),
  status: 'pass',
});

export const failed = (
  spec: CheckSpec,
  params: TraceParams,
  witness: Witness,
  samples?: number,
): CheckOutcome => ({ ...base(spec, params, samples), status: 'fail', witness });

export const skipped = (
  spec: CheckSpec,
  params: TraceParams,
  reason: SkipReason,
  samples?: number,
): CheckOutcome => ({ ...base(spec, params, samples), status: 'skipped', reason });

/** The skip reasons that mean a numeric check computed with float64 (contract 7). */
export const RAN_REASONS: ReadonlySet<SkipReason> = new Set([
  'inconclusive',
  'insufficient-samples',
  'unstable',
]);

/** A check that computed: it passed, failed, or was skipped for a reason reached by computing. */
export const ran = (c: CheckOutcome): boolean =>
  c.status === 'pass' || c.status === 'fail' || RAN_REASONS.has(c.reason);

/**
 * P6: a budget skip may only lower a verdict. A numeric check on an obligation of a budget-skipped
 * exact check is re-emitted as skipped `budget`: a fail, because combineVerdict rule 1a could not
 * weigh it against the exact check, and a pass (controller ruling 63), because the exact check could
 * have refuted the obligation (x^3 - 3x^2 + 3x - 1 = 0 claimed {1.001} passes roots step 4 by the
 * term scale and is refuted by step 5). Call it before combineVerdict.
 */
export function reemitAfterBudget(checks: readonly CheckOutcome[]): CheckOutcome[] {
  const cut = new Set<ObligationId>(
    checks
      .filter((c) => c.status === 'skipped' && c.reason === 'budget' && c.strength === 'exact')
      .flatMap((c) => c.obligations),
  );
  return checks.map((c) =>
    c.status !== 'skipped' && c.strength === 'numeric' && c.obligations.some((id) => cut.has(id))
      ? skippedFrom(c, 'budget')
      : c,
  );
}

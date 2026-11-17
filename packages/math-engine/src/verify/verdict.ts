/**
 * combineVerdict (spec 3.5): the only place verdicts are computed.
 */
import type { CheckOutcome, ObligationId, ObligationOutcome, SkipReason, Verdict } from './types';

/** Re-emit `check` as skipped with `reason`, keeping id, obligations, strength, params, samples and evidence. */
export function skippedFrom(check: CheckOutcome, reason: SkipReason): CheckOutcome {
  return {
    checkId: check.checkId,
    obligations: check.obligations,
    strength: check.strength,
    params: check.params,
    ...(check.samples === undefined ? {} : { samples: check.samples }),
    ...(check.evidence === undefined ? {} : { evidence: check.evidence }),
    status: 'skipped',
    reason,
  };
}

const RANK: Readonly<Record<Exclude<Verdict, 'refuted'>, number>> = {
  proved: 2,
  checked: 1,
  unverified: 0,
};

export function combineVerdict(
  checks: readonly CheckOutcome[],
  obligations: readonly ObligationId[],
): {
  readonly verdict: Verdict;
  readonly obligations: readonly ObligationOutcome[];
  readonly checks: readonly CheckOutcome[];
} {
  const hasExactPass = (id: ObligationId): boolean =>
    checks.some((c) => c.status === 'pass' && c.strength === 'exact' && c.obligations.includes(id));

  // Rule 1a: a numeric fail on an obligation that also has an exact pass is re-emitted as skipped
  // `unstable`, and that obligation becomes unverified.
  const disputed = new Set<ObligationId>();
  const settled = checks.map((c) => {
    if (c.status !== 'fail' || c.strength !== 'numeric') return c;
    const shadowed = c.obligations.filter(hasExactPass);
    if (shadowed.length === 0) return c;
    for (const id of shadowed) disputed.add(id);
    return skippedFrom(c, 'unstable');
  });

  const outcomes = obligations.map((id): ObligationOutcome => {
    const covering = settled.filter((c) => c.obligations.includes(id));
    if (covering.some((c) => c.status === 'fail')) return { id, verdict: 'refuted' };
    if (disputed.has(id)) return { id, verdict: 'unverified' };
    if (covering.some((c) => c.status === 'pass' && c.strength === 'exact')) {
      return { id, verdict: 'proved' };
    }
    if (covering.some((c) => c.status === 'pass')) return { id, verdict: 'checked' };
    return { id, verdict: 'unverified' };
  });

  if (outcomes.some((o) => o.verdict === 'refuted')) {
    return { verdict: 'refuted', obligations: outcomes, checks: settled };
  }
  let verdict: Exclude<Verdict, 'refuted'> = outcomes.length === 0 ? 'unverified' : 'proved';
  for (const o of outcomes) {
    if (o.verdict !== 'refuted' && RANK[o.verdict] < RANK[verdict]) verdict = o.verdict;
  }
  return { verdict, obligations: outcomes, checks: settled };
}

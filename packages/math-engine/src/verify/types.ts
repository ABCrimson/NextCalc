/**
 * Exported types and id lists of the verify layer (spec 3.4). Each list holds the ids of the slices
 * that have shipped; a later slice appends its own ids, never earlier, so each slice's i18n coverage
 * test covers exactly what that slice ships.
 */
import type { TraceParams } from '../trace/step-trace'; // type-only, allowed by the import fence (P2)

export const VERDICTS = ['proved', 'checked', 'unverified', 'refuted'] as const;
export type Verdict = (typeof VERDICTS)[number];
export type Strength = 'exact' | 'numeric';
export type AngleUnit = 'rad' | 'deg';

export const OPERATIONS = [
  'solve',
  'evaluate',
  'graph',
  'differentiate',
  'integrate',
  'integrateDefinite',
  'limit',
  'factor',
  'identity',
] as const;
export type Operation = (typeof OPERATIONS)[number];

export const OBLIGATION_IDS = [
  // S1
  'roots.wellFormed',
  'roots.members',
  'roots.complete',
  'roots.identity',
  // S3
  'value.equals',
  'graph.samples',
  'derivative.equals',
] as const;
export type ObligationId = (typeof OBLIGATION_IDS)[number];

export const CHECK_IDS = [
  // S1
  'roots.finite',
  'roots.substitute',
  'roots.exactIsolation',
  'roots.signScan',
  'roots.sturmCount',
  'roots.allRealsProbe',
  'roots.identicallyZero',
  // S3
  'value.exactRational',
  'value.specialAngle',
  'value.dualEvaluation',
  'graph.samples',
  'graph.relationSigns',
  'derivative.polynomialIdentity',
  'derivative.dualNumber',
] as const;
export type CheckId = (typeof CHECK_IDS)[number];

export const SKIP_REASONS = [
  'insufficient-samples', // fewer than MIN_CLEAN_SAMPLES clean probe points
  'domain-mismatch', // an equality claim whose sides are defined on different probe points (3.7)
  'budget', // budgetMs was exhausted before this check ran
  'unsupported', // the method does not apply (e.g. non-polynomial input to an exact check)
  'too-large', // degree or coefficient size beyond the exact kernel's limits (3.8)
  'inconclusive', // the method ran and could neither pass nor fail
  'unstable', // an exact pass outranks this numeric check's fail on the same obligation (3.5 rule 1a)
] as const;
export type SkipReason = (typeof SKIP_REASONS)[number];

export const ASSUMPTION_IDS = [
  'angle.radians',
  'angle.degrees',
  'log.natural',
  'domain.real',
  'domain.window',
  'domain.common',
  'precision.float64',
  'constant.integration',
  'claim.some',
] as const; // domain.common: compared only where both sides are defined (3.7)
export type AssumptionId = (typeof ASSUMPTION_IDS)[number];

export interface Assumption {
  readonly id: AssumptionId;
  readonly params: TraceParams; // e.g. domain.window: { lo: '-10', hi: '10' }
}

export const WITNESS_KINDS = ['point', 'bracket', 'value', 'bound'] as const;

/** Evidence that a claim is false. Every field is a plain, pre-formatted value (P9). */
export type Witness =
  | {
      /** The claim fails at this point: re-evaluate both sides there. */
      readonly kind: 'point';
      readonly at: Readonly<Record<string, number>>;
      readonly expected: string;
      readonly actual: string;
    }
  | {
      /** A root lies strictly inside (lo, hi) and no claim does. */
      readonly kind: 'bracket';
      readonly variable: string;
      readonly lo: number;
      readonly hi: number;
      readonly fLo: string;
      readonly fHi: string;
    }
  | {
      /** The claim is wrong as a value, independent of any point (a NaN root, a wrong count). */
      readonly kind: 'value';
      readonly expected: string;
      readonly actual: string;
    }
  | {
      /** Interval enclosures contradict the claim (3.6.3; produced from S4 on). */
      readonly kind: 'bound';
      readonly samples: number;
      readonly min: string;
      readonly max: string;
      readonly claim: string;
    };

interface CheckBase {
  readonly checkId: CheckId;
  readonly obligations: readonly ObligationId[]; // what a pass discharges
  readonly strength: Strength;
  readonly params: TraceParams; // ICU arguments for witness.checks.<checkId>.line, .summary and .fail
  readonly samples?: number; // clean probe count; numeric checks only
  /** Sparkline series, at most 512 [x, y] pairs; numeric checks only. */
  readonly evidence?: ReadonlyArray<readonly [number, number]>;
}

export type CheckOutcome =
  | (CheckBase & { readonly status: 'pass' })
  | (CheckBase & { readonly status: 'fail'; readonly witness: Witness })
  | (CheckBase & { readonly status: 'skipped'; readonly reason: SkipReason });

export interface ObligationOutcome {
  readonly id: ObligationId;
  readonly verdict: Verdict;
}

export interface Receipt {
  readonly v: 1;
  readonly operation: Operation;
  /** What was checked, as plain values, e.g. { equation: 'x^3 - 3*x^2 + 2*x = 0', variable: 'x' }. */
  readonly input: Readonly<Record<string, string | number>>;
  /** The claim in plain text, e.g. 'x = 0, 1, 2 (all real solutions)'. */
  readonly claim: string;
  /** The parsed input as the verifier read it, plain text: the "Read as" line. */
  readonly readAs: string;
  readonly verdict: Verdict;
  readonly obligations: readonly ObligationOutcome[];
  readonly checks: readonly CheckOutcome[];
  readonly assumptions: readonly Assumption[];
  readonly seed: string;
  readonly elapsedMs: number;
  /** Operation 'solve' with F polynomial only: per distinct real claim, in claim order, what may be displayed (3.6.1). */
  readonly certifiedRoots?: ReadonlyArray<{
    readonly value: number;
    /** The certified decimal to display; null when the receipt is not proved or roots.exactIsolation found no bracket for this claim. */
    readonly decimal: string | null;
    /** The claim's multiplicity when it equals the certified one; null (show none) otherwise, and whenever roots.exactIsolation did not pass for this claim. */
    readonly multiplicity: number | null;
  }>;
}

export interface VerifyOptions {
  /** Base seed. Default `${operation}|${formatAst(inputAst)}|${claim}` (3.7). */
  readonly seed?: string;
  /** Probe count for numeric identity checks. Default DEFAULT_SAMPLES. */
  readonly samples?: number;
  /** Probe window for every free variable. Per-check defaults in 3.7. */
  readonly domain?: readonly [number, number];
  /** Override the scaled tolerance (`approxEqual`) of numeric comparisons. Per-check defaults in 3.7. */
  readonly tolerance?: number;
  /** Wall-clock budget for the whole call, in ms. Default DEFAULT_BUDGET_MS (also for NaN). */
  readonly budgetMs?: number;
  /** Must equal the angle unit the producer used. Default 'rad'. */
  readonly angleUnit?: AngleUnit;
  /**
   * Clock injection for tests. Default performance.now. Never sent to the worker (4.1). A reading
   * that is not finite or runs backwards exhausts the budget (3.7).
   */
  readonly now?: () => number;
}

export const MIN_CLEAN_SAMPLES = 8;
export const DEFAULT_SAMPLES = 24;
export const DEFAULT_BUDGET_MS = 40;

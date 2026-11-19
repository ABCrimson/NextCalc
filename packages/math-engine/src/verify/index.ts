/**
 * @nextcalc/math-engine/verify: independent checks of engine results (spec section 3).
 * Not re-exported from the package root (see the tree-shaking note in src/index.ts). Each name
 * lands with the slice that adds it; nothing else is exported from here (spec 3.1).
 */
export { verifyDerivative } from './calculus';
export { verifyEvaluation } from './evaluation';
export { formatAst } from './format';
export { verifyGraphSamples, verifyRelationSamples } from './graph';
export type { RootClaim, RootsClaim } from './roots';
export { claimKindLabel, rootsClaimFromSolveResult, verifyRoots } from './roots';
export type {
  AngleUnit,
  Assumption,
  AssumptionId,
  CheckId,
  CheckOutcome,
  ObligationId,
  ObligationOutcome,
  Operation,
  Receipt,
  SkipReason,
  Strength,
  Verdict,
  VerifyOptions,
  Witness,
} from './types';
export {
  ASSUMPTION_IDS,
  CHECK_IDS,
  OBLIGATION_IDS,
  OPERATIONS,
  SKIP_REASONS,
  VERDICTS,
  WITNESS_KINDS,
} from './types';
export { combineVerdict } from './verdict';

/**
 * Maps math-engine regression failures to translation keys, so the UI never
 * shows an engine message (always English) as primary text.
 *
 * @module components/plots/regression/regression-errors
 */

import type { FitFailure, TildeModelErrorCode } from '@nextcalc/math-engine/stats';

/** Issue code the data tab attaches when two columns share a name. */
export const DUPLICATE_COLUMNS_ISSUE = 'duplicate-columns';

/** Translation key (under `plots.regression`) for each tilde-model parse failure. */
export const PARSE_ERROR_KEYS = {
  'no-tilde': 'errors.noTilde',
  'multiple-tildes': 'errors.multipleTildes',
  'invalid-dependent': 'errors.invalidDependent',
  'parse-error': 'errors.parseError',
  'no-parameters': 'errors.noParameters',
  'reserved-name-collision': 'errors.reservedNameCollision',
} as const satisfies Record<TildeModelErrorCode, string>;

/** Narrows an issue string to a tilde-model parse code. */
export function isParseErrorCode(value: string): value is TildeModelErrorCode {
  return Object.hasOwn(PARSE_ERROR_KEYS, value);
}

/**
 * Reason key for an `invalid-model` fit failure, or `null` for other statuses.
 *
 * `fitModel` reports a parse failure with the parse code in `issues[0]`; its
 * only other `invalid-model` failure (a non-differentiable model) carries no
 * issues. The data tab adds {@link DUPLICATE_COLUMNS_ISSUE}.
 */
export function invalidModelReasonKey(
  fit: Pick<FitFailure, 'status' | 'issues'>,
):
  | (typeof PARSE_ERROR_KEYS)[TildeModelErrorCode]
  | 'errors.duplicateColumns'
  | 'errors.notDifferentiable'
  | null {
  if (fit.status !== 'invalid-model') return null;
  const issue = fit.issues?.[0];
  if (issue === DUPLICATE_COLUMNS_ISSUE) return 'errors.duplicateColumns';
  if (issue !== undefined && isParseErrorCode(issue)) return PARSE_ERROR_KEYS[issue];
  return 'errors.notDifferentiable';
}

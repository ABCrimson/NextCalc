/**
 * Pure mapping from verify receipts to witness.* message keys and plain ICU values (spec 4.2, P5).
 * In components `t` is useWitnessTranslator() (./use-witness-translator).
 */
import type { Assumption, CheckOutcome, Receipt, Witness } from '@nextcalc/math-engine/verify';

export type WitnessTranslator = (
  key: string,
  values?: Readonly<Record<string, string | number>>,
) => string;

export interface ReceiptLineText {
  readonly title: string;
  readonly text: string;
}

export interface VerdictText {
  readonly word: string;
  readonly summary: string;
  readonly points: string | null;
}

type Failed = Extract<CheckOutcome, { status: 'fail' }>;
type Skipped = Extract<CheckOutcome, { status: 'skipped' }>;
const isFail = (c: CheckOutcome): c is Failed => c.status === 'fail';
const isSkipped = (c: CheckOutcome): c is Skipped => c.status === 'skipped';

/**
 * The `expected` text of the engine's roots.finite witness (packages/math-engine/src/verify/roots.ts),
 * an English constant that must not reach the user (controller ruling 88). messages.test.ts builds the
 * witness with verifyRoots, so a change of the engine constant breaks the test.
 */
const FINITE_EXPECTED = 'a finite number';

/**
 * The `actual` text of a point the expression is not defined at (roots.ts, roots.allRealsProbe and
 * roots.substitute), the sibling English constant of FINITE_EXPECTED (controller ruling 90).
 * messages.test.ts builds receipts with verifyRoots that carry it.
 */
const UNDEFINED_ACTUAL = 'undefined';

/**
 * The engine writes an infinite float as the JS literals `Infinity` and `-Infinity` (WI-8); a message
 * shows the symbols. `NaN` stays: it is IEEE notation and reads the same in every locale.
 */
const INFINITY_SYMBOLS: Readonly<Record<string, string>> = { Infinity: '∞', '-Infinity': '−∞' };

/** The checks whose fail line has a sentence of its own for a point the expression is not defined at (WI-3). */
const UNDEFINED_FAIL_CHECKS: ReadonlySet<string> = new Set([
  'roots.substitute',
  'roots.allRealsProbe',
]);

/** The variable a receipt solves for (`Receipt.input.variable`, roots.ts); x when a hand-built receipt has none. */
export const receiptVariable = (receipt: Receipt): string =>
  String(receipt.input['variable'] ?? 'x');

/** The one place an `actual` string reaches a message: the engine's English literals become keys and symbols. */
function actualText(actual: string, t: WitnessTranslator): string {
  return actual === UNDEFINED_ACTUAL
    ? t('witnessKind.undefinedValue')
    : (INFINITY_SYMBOLS[actual] ?? actual);
}

/**
 * A fail line's params with `actual` localized (Ruling 90) and an infinite `value`, `actual` or `claimed`
 * written as its symbol (WI-8, spec 4.4); every other param is passed as it is.
 */
function failParams(
  params: Readonly<Record<string, string | number>>,
  t: WitnessTranslator,
): Readonly<Record<string, string | number>> {
  const actual = params['actual'];
  const value = params['value'];
  const claimed = params['claimed'];
  return {
    ...params,
    ...(typeof actual === 'string' ? { actual: actualText(actual, t) } : {}),
    ...(typeof value === 'string' ? { value: INFINITY_SYMBOLS[value] ?? value } : {}),
    ...(typeof claimed === 'string' ? { claimed: INFINITY_SYMBOLS[claimed] ?? claimed } : {}),
  };
}

/** The message of a failed check: its `failUndefined` sentence when the point was undefined (WI-3), else `fail`. */
function failMessage(check: Failed, variable: string, t: WitnessTranslator): string {
  const params = { ...failParams(check.params, t), variable };
  return check.params['actual'] === UNDEFINED_ACTUAL && UNDEFINED_FAIL_CHECKS.has(check.checkId)
    ? t(`checks.${check.checkId}.failUndefined`, params)
    : t(`checks.${check.checkId}.fail`, params);
}

/**
 * The title and sentence of one receipt line. `variable` names the variable of the equation in the
 * messages that quote a point (`Receipt.input.variable`; the engine emits no such param, ruling 45 d).
 */
export function receiptLineMessage(
  check: CheckOutcome,
  t: WitnessTranslator,
  variable = 'x',
): ReceiptLineText {
  const title = t(`checks.${check.checkId}.title`);
  switch (check.status) {
    case 'pass':
      return { title, text: t(`checks.${check.checkId}.line`, { ...check.params, variable }) };
    case 'fail':
      return { title, text: failMessage(check, variable, t) };
    case 'skipped':
      return { title, text: t(`skip.${check.reason}`) };
  }
}

export function verdictLabel(receipt: Receipt, t: WitnessTranslator): VerdictText {
  const word = t(`verdict.${receipt.verdict}.label`);
  const variable = receiptVariable(receipt);
  const withVerdict = (v: string) =>
    new Set(receipt.obligations.filter((o) => o.verdict === v).map((o) => o.id));
  switch (receipt.verdict) {
    case 'refuted': {
      const failing = receipt.checks.find(isFail);
      const summary = failing ? failMessage(failing, variable, t) : t('verdict.refuted.summary');
      return { word, summary, points: null };
    }
    case 'checked': {
      const ids = withVerdict('checked');
      const deciding = receipt.checks.find(
        (c) =>
          c.status === 'pass' && c.strength === 'numeric' && c.obligations.some((o) => ids.has(o)),
      );
      if (deciding === undefined) return { word, summary: word, points: null };
      return {
        word,
        summary: t(`checks.${deciding.checkId}.summary`, { ...deciding.params, variable }),
        points:
          deciding.samples === undefined
            ? null
            : t('verdict.checked.summary', { samples: deciding.samples }),
      };
    }
    case 'unverified': {
      const ids = withVerdict('unverified');
      const covering = receipt.checks
        .filter(isSkipped)
        .filter((c) => c.obligations.some((o) => ids.has(o)));
      // Controller ruling 89 (P4): name the reason a check that applied could not decide; 'unsupported'
      // only when no covering check applied, since an exact check that never applied says nothing.
      const skipped = covering.find((c) => c.reason !== 'unsupported') ?? covering[0];
      return {
        word,
        summary: skipped ? t(`skip.${skipped.reason}`) : t('verdict.unverified.summary'),
        points: null,
      };
    }
    case 'proved':
      return { word, summary: t('verdict.proved.summary'), points: null };
  }
}

export function witnessMessage(witness: Witness, t: WitnessTranslator): string {
  switch (witness.kind) {
    case 'point': {
      const at = Object.entries(witness.at)
        .map(([name, value]) => `${name} = ${String(value)}`)
        .join(', ');
      return t('witnessKind.point', {
        at,
        expected: witness.expected,
        actual: actualText(witness.actual, t),
      });
    }
    case 'bracket':
      return t('witnessKind.bracket', {
        variable: witness.variable,
        lo: String(witness.lo),
        hi: String(witness.hi),
        fLo: witness.fLo,
        fHi: witness.fHi,
      });
    case 'value':
      return witness.expected === FINITE_EXPECTED
        ? t('witnessKind.notFinite', { actual: actualText(witness.actual, t) })
        : t('witnessKind.value', {
            expected: witness.expected,
            actual: actualText(witness.actual, t),
          });
    case 'bound':
      return t('witnessKind.bound', {
        samples: witness.samples,
        min: witness.min,
        max: witness.max,
        claim: witness.claim,
      });
  }
}

export function assumptionMessage(assumption: Assumption, t: WitnessTranslator): string {
  return t(`assumptions.${assumption.id}`, assumption.params);
}

/**
 * The English constants claimTextOf (packages/math-engine/src/verify/roots.ts) puts in `Receipt.claim`
 * (controller ruling 92), which must not reach the user. The maths between them ("x = 0, 1") is
 * notation and stays as it is. messages.test.ts builds one receipt per claim form with verifyRoots,
 * so a change of the engine's wording breaks the test.
 */
const EVERY_REAL = 'every real ';
const NO_REAL_SOLUTION = 'no real solution';
const NO_SOLUTION = ': no solution';
const NONE_FOUND = ': none found';
const CLAIM_SUFFIXES = [
  [' (all real solutions)', 'complete'],
  [' (all solutions, complex included)', 'completeComplex'],
  [' (solutions found)', 'some'],
] as const;

/** `receipt.claim` with the engine's English wording replaced by witness.claim.* messages. */
export function claimMessage(receipt: Receipt, t: WitnessTranslator): string {
  const text = receipt.claim;
  if (text.startsWith(EVERY_REAL)) {
    return t('claim.allReals', { variable: text.slice(EVERY_REAL.length) });
  }
  if (text === NO_REAL_SOLUTION) return t('claim.none');
  const found = CLAIM_SUFFIXES.find(([suffix]) => text.endsWith(suffix));
  if (found === undefined) return text;
  const [suffix, kind] = found;
  const head = text.slice(0, -suffix.length);
  const variableBefore = (marker: string) => head.slice(0, -marker.length);
  const maths = head.endsWith(NO_SOLUTION)
    ? t('claim.noSolution', { variable: variableBefore(NO_SOLUTION) })
    : head.endsWith(NONE_FOUND)
      ? t('claim.noneFound', { variable: variableBefore(NONE_FOUND) })
      : head;
  // Ruling 96: an empty incomplete set claims nothing, so "none found" carries no 'Solutions found'.
  if (kind === 'some' && head.endsWith(NONE_FOUND)) return maths;
  return t('claim.qualified', { maths, kind: t(`claim.inline.${kind}`) });
}

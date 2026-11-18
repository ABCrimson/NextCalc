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

export function receiptLineMessage(check: CheckOutcome, t: WitnessTranslator): ReceiptLineText {
  const title = t(`checks.${check.checkId}.title`);
  switch (check.status) {
    case 'pass':
      return { title, text: t(`checks.${check.checkId}.line`, check.params) };
    case 'fail':
      return { title, text: t(`checks.${check.checkId}.fail`, check.params) };
    case 'skipped':
      return { title, text: t(`skip.${check.reason}`) };
  }
}

export function verdictLabel(receipt: Receipt, t: WitnessTranslator): VerdictText {
  const word = t(`verdict.${receipt.verdict}.label`);
  const withVerdict = (v: string) =>
    new Set(receipt.obligations.filter((o) => o.verdict === v).map((o) => o.id));
  switch (receipt.verdict) {
    case 'refuted': {
      const failing = receipt.checks.find(isFail);
      const summary = failing
        ? t(`checks.${failing.checkId}.fail`, failing.params)
        : t('verdict.refuted.summary');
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
        summary: t(`checks.${deciding.checkId}.summary`, deciding.params),
        points:
          deciding.samples === undefined
            ? null
            : t('verdict.checked.summary', { samples: deciding.samples }),
      };
    }
    case 'unverified': {
      const ids = withVerdict('unverified');
      const skipped = receipt.checks
        .filter(isSkipped)
        .find((c) => c.obligations.some((o) => ids.has(o)));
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
      return t('witnessKind.point', { at, expected: witness.expected, actual: witness.actual });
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
        ? t('witnessKind.notFinite', { actual: witness.actual })
        : t('witnessKind.value', { expected: witness.expected, actual: witness.actual });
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

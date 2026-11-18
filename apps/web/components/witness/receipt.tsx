'use client';

/**
 * S1 receipt (spec 4.2, 4.5): a <details> whose <summary> names the verdict and the claim. A refuted
 * receipt opens by default; the engine output it rejected appears only here, struck through (P7),
 * and so does the refuted claim in the summary.
 */
import type { CheckOutcome, Receipt } from '@nextcalc/math-engine/verify';
import { type ReactNode, useState } from 'react';
import {
  assumptionMessage,
  claimMessage,
  receiptLineMessage,
  receiptVariable,
  witnessMessage,
} from '@/lib/witness/messages';
import { useWitnessTranslator } from '@/lib/witness/use-witness-translator';
import { Check, Cross, DottedRing } from './glyphs';

/**
 * The strike of the rejected engine output (P7, ruling 45 b). KaTeX lays its bases out as inline-blocks,
 * which text-decoration does not reach, so each `.katex-base` (already position: relative in katex.css)
 * draws a 1.5 px line across its middle, which survives a wrapped line; plain text keeps the native
 * line-through of `<s>`. The colour is that of a failed line (see LineGlyph).
 */
const STRIKE =
  "relative text-red-700 dark:text-red-400 [&_.katex-base]:after:pointer-events-none [&_.katex-base]:after:absolute [&_.katex-base]:after:inset-x-0 [&_.katex-base]:after:top-1/2 [&_.katex-base]:after:h-[1.5px] [&_.katex-base]:after:bg-current [&_.katex-base]:after:content-['']";

/** The repo's focus ring (components/ui/button.tsx): 2 px --color-ring outline at 2 px offset (4.5). */
const FOCUS_RING =
  'rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

export interface ReceiptProps {
  /** The open state is initial only: callers key the component by receipt identity (React's reset-by-key idiom). */
  readonly receipt: Receipt;
  readonly rejectedOutput?: ReactNode;
  /** Initial open state; default: open when the receipt is refuted. */
  readonly defaultOpen?: boolean;
  readonly onWitness?: (at: Readonly<Record<string, number>>) => void;
}

function LineGlyph({ check }: { readonly check: CheckOutcome }) {
  if (check.status === 'pass')
    return <Check className="mt-0.5 shrink-0 text-green-700 dark:text-green-400" />;
  if (check.status === 'fail')
    return <Cross className="mt-0.5 shrink-0 text-red-700 dark:text-red-400" />;
  return <DottedRing className="mt-0.5 shrink-0 text-muted-foreground" />;
}

export function ReceiptView({ receipt, rejectedOutput, defaultOpen, onWitness }: ReceiptProps) {
  const t = useWitnessTranslator();
  const [open, setOpen] = useState(defaultOpen ?? receipt.verdict === 'refuted');
  const separator = t('receipt.separator');
  const claim = claimMessage(receipt, t);
  const variable = receiptVariable(receipt);

  return (
    <details
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
      className="rounded-lg border border-border bg-muted/30 p-3 text-sm"
    >
      <summary className={`cursor-pointer select-none ${FOCUS_RING}`}>
        <span className="font-medium">{t(`verdict.${receipt.verdict}.label`)}</span>
        <span className="text-muted-foreground">
          {separator}
          {receipt.verdict === 'refuted' ? <s>{claim}</s> : claim}
        </span>{' '}
        <span className="ml-2 text-xs text-muted-foreground">
          {open ? t('receipt.close') : t('receipt.open')}
        </span>
      </summary>
      {rejectedOutput === undefined ? null : (
        <p className="mt-2">
          {t('receipt.rejectedOutput')}
          {separator}
          <s className={STRIKE}>{rejectedOutput}</s>
        </p>
      )}
      <ul className="mt-2 space-y-1.5">
        {receipt.checks.map((check) => {
          const line = receiptLineMessage(check, t, variable);
          const witness = check.status === 'fail' ? check.witness : null;
          return (
            <li key={check.checkId} data-check={check.checkId} className="flex gap-2">
              <LineGlyph check={check} />
              <div className="min-w-0 wrap-anywhere">
                <span className="font-medium">{line.title}</span>
                {separator}
                <span>{line.text}</span>
                {witness === null ? null : witness.kind === 'point' && onWitness ? (
                  <button
                    type="button"
                    className={`block underline ${FOCUS_RING}`}
                    onClick={() => onWitness(witness.at)}
                  >
                    {witnessMessage(witness, t)}
                  </button>
                ) : (
                  <p>{witnessMessage(witness, t)}</p>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <ul className="mt-2 text-xs text-muted-foreground">
        {receipt.assumptions.map((a) => (
          <li key={a.id}>{assumptionMessage(a, t)}</li>
        ))}
      </ul>
      <p className="mt-1 text-xs text-muted-foreground">
        {t('receipt.seed')}
        {separator}
        {/* The seed is the engine's reproduction key, an identifier and not prose (ruling 93). */}
        <code translate="no" className="font-mono">
          {receipt.seed}
        </code>
      </p>
    </details>
  );
}

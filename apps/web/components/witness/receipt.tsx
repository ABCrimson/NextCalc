'use client';

/**
 * S1 receipt (spec 4.2, 4.5): a <details> whose <summary> names the verdict and the claim. A refuted
 * receipt opens by default; the engine output it rejected appears only here, struck through (P7).
 */
import type { CheckOutcome, Receipt } from '@nextcalc/math-engine/verify';
import { type ReactNode, useState } from 'react';
import { assumptionMessage, receiptLineMessage, witnessMessage } from '@/lib/witness/messages';
import { useWitnessTranslator } from '@/lib/witness/use-witness-translator';
import { Check, Cross, DottedRing } from './glyphs';

export interface ReceiptProps {
  readonly receipt: Receipt;
  readonly rejectedOutput?: ReactNode;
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

  return (
    <details
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
      className="rounded-lg border border-border bg-muted/30 p-3 text-sm"
    >
      <summary className="cursor-pointer select-none">
        <span className="font-medium">{t(`verdict.${receipt.verdict}.label`)}</span>
        <span className="text-muted-foreground">: {receipt.claim}</span>
        <span className="ml-2 text-xs text-muted-foreground">
          {open ? t('receipt.close') : t('receipt.open')}
        </span>
      </summary>
      {rejectedOutput === undefined ? null : (
        <p className="mt-2">
          {t('receipt.rejectedOutput')}: <s>{rejectedOutput}</s>
        </p>
      )}
      <ul className="mt-2 space-y-1.5">
        {receipt.checks.map((check) => {
          const line = receiptLineMessage(check, t);
          const witness = check.status === 'fail' ? check.witness : null;
          return (
            <li key={check.checkId} data-check={check.checkId} className="flex gap-2">
              <LineGlyph check={check} />
              <div>
                <span className="font-medium">{line.title}</span>: <span>{line.text}</span>
                {witness === null ? null : witness.kind === 'point' && onWitness ? (
                  <button
                    type="button"
                    className="block underline"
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
        {t('receipt.seed', { seed: receipt.seed })}
      </p>
    </details>
  );
}

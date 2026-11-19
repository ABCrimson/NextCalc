'use client';

/**
 * The Value view (spec 4.2): the evaluated value beside its verdict seal, the exact fraction when
 * the engine found one (joined by `=`, or by `≈` when the shown decimal is rounded, ruling 117; an
 * exact form equal to the shown value is not repeated), and the receipt under it. Each seal is an `<output>`; the Line's announcements stay on
 * `#line-status` (home-line-ui H1).
 * @module components/line/views/value-view
 */

import type { ViewResult } from '@nextcalc/math-engine/intent';
import type { Receipt } from '@nextcalc/math-engine/verify';
import type { ReactElement } from 'react';
import { ReceiptView } from '@/components/witness/receipt';
import { VerdictSeal } from '@/components/witness/verdict-seal';
import { verdictLabel } from '@/lib/witness/messages';
import { useWitnessTranslator } from '@/lib/witness/use-witness-translator';

export interface ViewProps {
  readonly view: ViewResult;
}

/** A view's seal: the verdict word, and the sample count of a Checked verdict (the Solver panel's pairing). */
export function ViewSeal({ receipt }: { readonly receipt: Receipt }): ReactElement {
  const t = useWitnessTranslator();
  const { points } = verdictLabel(receipt, t);
  return (
    <VerdictSeal verdict={receipt.verdict} {...(points === null ? {} : { summary: points })} />
  );
}

export function ValueView({ view }: ViewProps): ReactElement | null {
  const { display, receipt } = view;
  if (display.id !== 'value') return null;
  return (
    <div className="flex flex-col gap-2">
      <p className="flex flex-wrap items-baseline gap-3">
        <span data-testid="value-plain" className="font-mono text-2xl text-foreground tabular-nums">
          {display.plain}
        </span>
        {display.exact === undefined || display.exact === display.plain ? null : (
          <span data-testid="value-exact" className="font-mono text-base text-muted-foreground">
            {display.rounded ? '≈' : '='} {display.exact}
          </span>
        )}
        <ViewSeal receipt={receipt} />
      </p>
      <ReceiptView key={receipt.seed} receipt={receipt} />
    </div>
  );
}

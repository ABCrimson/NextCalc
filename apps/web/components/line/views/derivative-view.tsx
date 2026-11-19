'use client';

/**
 * The Derivative view (spec 3.9.3): the claim verifyDerivative checked, typeset from its LaTeX, beside the seal
 * and the receipt. What is displayed is what was verified (spec:1170): data-plain carries the claim string.
 */
import { MathTex } from '@/components/math/math';
import { ReceiptView } from '@/components/witness/receipt';
import { type ViewProps, ViewSeal } from './value-view';

export function DerivativeView({ view }: ViewProps) {
  if (view.display.id !== 'derivative') return null;
  const { plain, latex } = view.display;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span data-derivative="" data-plain={plain}>
          <MathTex tex={latex} />
        </span>
        <ViewSeal receipt={view.receipt} />
      </div>
      <ReceiptView key={view.receipt.seed} receipt={view.receipt} />
    </div>
  );
}

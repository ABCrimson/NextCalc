'use client';

/**
 * The Roots view (spec 4.2, 3.9.3): the roots the verifier checked, each as the receipt's certified decimal
 * when it has one (a proved receipt; else the claimed value as the engine formats it), with its multiplicity
 * only when certified and above 1 (3.6.1), under the claim's P15 words, beside the seal and the receipt.
 * Only proved and checked views reach it (ViewList, P7).
 */
import type { ViewDisplay } from '@nextcalc/math-engine/intent';
import { ReceiptView } from '@/components/witness/receipt';
import { useWitnessTranslator } from '@/lib/witness/use-witness-translator';
import { type ViewProps, ViewSeal } from './value-view';

type RootsDisplay = Extract<ViewDisplay, { readonly id: 'roots' }>;

/** witness.claim.<label> (P15): what the list claims. A non-real root's plain text is not a number. */
function claimLabel(display: RootsDisplay): 'complete' | 'completeComplex' | 'some' | 'none' {
  if (display.roots.length === 0) return 'none';
  if (!display.complete) return 'some';
  return display.roots.some((root) => !Number.isFinite(Number(root.plain)))
    ? 'completeComplex'
    : 'complete';
}

export function RootsView({ view }: ViewProps) {
  const t = useWitnessTranslator();
  if (view.display.id !== 'roots') return null;
  const display = view.display;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-sm text-ink-muted">{t(`claim.${claimLabel(display)}`)}</span>
        <ViewSeal receipt={view.receipt} />
      </div>
      {display.roots.length > 0 && (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 font-mono tabular-nums">
          {display.roots.map((root) => (
            <li key={root.plain}>
              <span data-root="">{root.plain}</span>
              {root.multiplicity !== undefined && root.multiplicity > 1 && (
                <span data-multiplicity={root.multiplicity} className="ms-1 text-ink-muted">
                  (×{root.multiplicity})
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      <ReceiptView key={view.receipt.seed} receipt={view.receipt} />
    </div>
  );
}

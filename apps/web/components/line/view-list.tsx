'use client';

/**
 * The Line's views (spec 4.2, 4.3 Order): each shown view in arrival order, its title above its
 * body, entering when its result lands (spec 5.5 rule 4). P7's second fence behind the worker's: a view is drawn only when
 * its receipt is proved or checked, its verdict agrees, and it was not withheld.
 * @module components/line/view-list
 */

import { LINE_WINDOW, type ViewResult } from '@nextcalc/math-engine/intent';
import type { Verdict } from '@nextcalc/math-engine/verify';
import type { ReactElement } from 'react';
import { useLineTranslator } from '@/lib/line/messages';
import type { Withheld } from '@/lib/line/use-line';
import { DerivativeView } from './views/derivative-view';
import { GraphView } from './views/graph-view';
import { RootsView } from './views/roots-view';
import { ValueView } from './views/value-view';

export interface ViewListProps {
  readonly views: readonly ViewResult[];
  readonly withheld: readonly Withheld[];
}

const SHOWN: ReadonlySet<Verdict> = new Set<Verdict>(['proved', 'checked']);

/** P7: proved or checked by its receipt, the same verdict on the view, and not withheld. */
export function isShownView(view: ViewResult, withheld: readonly Withheld[]): boolean {
  return (
    SHOWN.has(view.receipt.verdict) &&
    view.verdict === view.receipt.verdict &&
    !withheld.some((item) => item.id === view.id)
  );
}

/**
 * The Graph view's markers (spec:1260, acceptance 7): the real roots of the run's roots view inside
 * LINE_WINDOW, ascending; [] until a roots view that isShownView admits is in `views`. ViewList passes
 * the list it shows, so a withheld roots view gives none (P7).
 */
export function graphMarkers(views: readonly ViewResult[]): readonly number[] {
  const roots = views.find((view) => view.id === 'roots');
  if (roots === undefined || roots.display.id !== 'roots') return [];
  if (!isShownView(roots, [])) return [];
  const [lo, hi] = LINE_WINDOW;
  return roots.display.roots
    .map((root) => Number(root.plain))
    .filter((x) => Number.isFinite(x) && x >= lo && x <= hi)
    .sort((a, b) => a - b);
}

/** The body of a shown view, by id; `exact` and `check` (S4) draw only their title. */
function ViewBody({
  view,
  markers,
}: {
  readonly view: ViewResult;
  readonly markers: readonly number[];
}): ReactElement | null {
  switch (view.id) {
    case 'value':
      return <ValueView view={view} />;
    case 'graph':
      return <GraphView view={view} markers={markers} />;
    case 'roots':
      return <RootsView view={view} />;
    case 'derivative':
      return <DerivativeView view={view} />;
    default:
      return null;
  }
}

export function ViewList({ views, withheld }: ViewListProps): ReactElement | null {
  const t = useLineTranslator();
  const shown = views.filter((view) => isShownView(view, withheld));
  if (shown.length === 0) return null;
  const markers = graphMarkers(shown);
  return (
    <ol data-testid="line-views" className="flex flex-col gap-6">
      {shown.map((view) => (
        <li
          key={view.id}
          data-view-id={view.id}
          data-verdict={view.receipt.verdict}
          className="flex flex-col gap-2 transition-[opacity,translate] duration-(--dur-pop) ease-(--ease-out) starting:translate-y-1 starting:opacity-0"
        >
          <h2 className="text-sm text-muted-foreground [font-variant-caps:all-small-caps]">
            {t(`views.${view.id}.title`)}
          </h2>
          <ViewBody view={view} markers={markers} />
        </li>
      ))}
    </ol>
  );
}

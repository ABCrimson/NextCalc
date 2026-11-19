'use client';

/**
 * The Graph view (spec 4.2, 4.5). Closures cannot cross the worker boundary, so the main thread
 * compiles the string the worker verified, loading the engine by dynamic import (spec:1294):
 * compileFunction1D with the spec's angle unit for a function, and for an equation its
 * F = (lhs) - (rhs); the 2d-relation path of relation-config.ts for a relation. The curve is drawn
 * in the series-1 token with its dash. "Show values" lists 11 evenly spaced samples, so the curve
 * is not canvas-only content; the receipt sits under the view like every view's. Verified roots are
 * ink rings over the canvas and rows of the table (one table sorted by x, a root replacing the sample at
 * its x); the plot takes no pan or zoom, so they stay on their roots.
 * While the Line's views are stale (`aria-busy` on its `group/views` region), the box dims with the text (spec 4.3).
 * @module components/line/views/graph-view
 */

import type { GraphSpec, ViewResult } from '@nextcalc/math-engine/intent';
import { LINE_WIDTHS, type PlotThemeSpec, seriesDash } from '@nextcalc/plot-engine';
import type { AxisConfig, PlotConfig } from '@nextcalc/plot-engine/types';
import { useLocale, useTranslations } from 'next-intl';
import { type ReactElement, useEffect, useId, useMemo, useState } from 'react';
import { Plot2D } from '@/components/plots/Plot2D';
import { ReceiptView } from '@/components/witness/receipt';
import { usePlotTheme } from '@/lib/plot/plot-theme';
import { ViewSeal } from './value-view';

export interface GraphViewProps {
  readonly view: ViewResult;
  /** Verified roots inside the window (from the roots view the list shows, Task 21; empty until it lands). */
  readonly markers: readonly number[];
}

/** Rows of the "Show values" table (spec 4.5). */
export const GRAPH_TABLE_ROWS = 11;
/** Samples that size the y range of a function. */
const RANGE_SAMPLES = 201;
const Y_LIMIT = 1e6;

type Sampler = (x: number) => number;
type Format = (value: number) => string;

interface GraphBuild {
  readonly spec: GraphSpec;
  /** The compiled function and its text, for the values table; null for a relation. */
  readonly sampler: {
    readonly fn: Sampler;
    readonly text: string;
    readonly variable: string;
  } | null;
  readonly config: (theme: PlotThemeSpec, format: Format) => PlotConfig;
}

/** 1, 2 or 5 times a power of ten, at least `rough`; 1 for a step that is not a positive number. */
export function niceStep(rough: number): number {
  if (!(rough > 0) || !Number.isFinite(rough)) return 1;
  const power = 10 ** Math.floor(Math.log10(rough));
  const unit = rough / power;
  return (unit <= 1 ? 1 : unit <= 2 ? 2 : unit <= 5 ? 5 : 10) * power;
}

/** The y range that shows a function on its window: the finite samples' range, padded 5 %. */
export function graphYRange(
  fn: Sampler,
  [xMin, xMax]: readonly [number, number],
): readonly [number, number] {
  let lo = Number.POSITIVE_INFINITY;
  let hi = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < RANGE_SAMPLES; i += 1) {
    const y = fn(xMin + ((xMax - xMin) * i) / (RANGE_SAMPLES - 1));
    if (Number.isFinite(y)) {
      lo = Math.min(lo, y);
      hi = Math.max(hi, y);
    }
  }
  if (lo > hi) return [-10, 10];
  if (hi - lo < 1e-9) return [lo - 1, hi + 1];
  const pad = (hi - lo) * 0.05;
  return [Math.max(lo - pad, -Y_LIMIT), Math.min(hi + pad, Y_LIMIT)];
}

function axis(
  label: string,
  min: number,
  max: number,
  theme: PlotThemeSpec,
  format: Format,
): AxisConfig {
  return {
    label,
    min,
    max,
    scale: 'linear',
    grid: {
      enabled: true,
      majorStep: niceStep((max - min) / 10),
      color: theme.gridMajor,
      opacity: 1,
    },
    ticks: { enabled: true, format },
  };
}

const seriesOne = (theme: PlotThemeSpec): string => theme.series[0] ?? theme.axisInk;

async function loadGraph(spec: GraphSpec): Promise<GraphBuild> {
  const [xMin, xMax] = spec.window;
  if (spec.kind === 'relation') {
    const { buildRelationConfig } = await import('@/components/plots/relation-config');
    const [yMin, yMax] = spec.yWindow;
    return {
      spec,
      sampler: null,
      config: (theme, format) =>
        buildRelationConfig(
          [
            {
              id: 'line',
              expression: spec.text,
              label: spec.text,
              color: seriesOne(theme),
              isValid: true,
            },
          ],
          {
            viewport: { xMin, xMax, yMin, yMax },
            xAxis: axis('x', xMin, xMax, theme, format),
            yAxis: axis('y', yMin, yMax, theme, format),
          },
        ),
    };
  }
  const { compileFunction1D } = await import('@nextcalc/math-engine/intent');
  const text = spec.kind === 'equation' ? `(${spec.lhs}) - (${spec.rhs})` : spec.text;
  const fn = compileFunction1D(text, spec.variable, { angleMode: spec.angleUnit });
  const [yMin, yMax] = graphYRange(fn, spec.window);
  return {
    spec,
    sampler: { fn, text, variable: spec.variable },
    config: (theme, format) => ({
      type: '2d-cartesian',
      functions: [
        {
          fn,
          label: text,
          style: {
            line: { width: LINE_WIDTHS.curve, color: seriesOne(theme), dash: seriesDash(0) },
          },
        },
      ],
      viewport: { xMin, xMax, yMin, yMax },
      xAxis: axis(spec.variable, xMin, xMax, theme, format),
      yAxis: axis('y', yMin, yMax, theme, format),
    }),
  };
}

/** Verified-root markers (acceptance 7): ink rings at (m, 0), placed by the plot's own viewport. */
function MarkerLayer({
  markers,
  viewport,
}: {
  readonly markers: readonly number[];
  readonly viewport: {
    readonly xMin: number;
    readonly xMax: number;
    readonly yMin: number;
    readonly yMax: number;
  };
}) {
  const axisVisible = viewport.yMin <= 0 && viewport.yMax >= 0;
  const top = (viewport.yMax / (viewport.yMax - viewport.yMin)) * 100;
  return (
    <div
      aria-hidden="true"
      data-testid="graph-markers"
      data-markers={markers.join(',')}
      className="pointer-events-none absolute inset-0"
    >
      {axisVisible &&
        markers.map((m) => (
          <span
            key={m}
            data-marker={m}
            className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-foreground bg-background"
            style={{
              left: `${((m - viewport.xMin) / (viewport.xMax - viewport.xMin)) * 100}%`,
              top: `${top}%`,
            }}
          />
        ))}
    </div>
  );
}

export function GraphView({ view, markers }: GraphViewProps): ReactElement | null {
  const t = useTranslations('line');
  const locale = useLocale();
  const theme = usePlotTheme();
  const tableId = useId();
  const spec = view.display.id === 'graph' ? view.display.spec : null;
  const [build, setBuild] = useState<GraphBuild | null>(null);
  const [showValues, setShowValues] = useState(false);

  useEffect(() => {
    if (spec === null) return;
    let live = true;
    loadGraph(spec).then(
      (next) => {
        if (live) setBuild(next);
      },
      // compileFunction1D throws only for text the worker could not have verified (E7): draw nothing.
      () => {
        if (live) setBuild(null);
      },
    );
    return () => {
      live = false;
    };
  }, [spec]);

  const format = useMemo<Format>(() => {
    const numbers = new Intl.NumberFormat(locale, { maximumSignificantDigits: 6 });
    return (value) => numbers.format(value);
  }, [locale]);
  const current = build !== null && build.spec === spec ? build : null;
  const config = useMemo(
    () => (current === null || theme === null ? null : current.config(theme, format)),
    [current, theme, format],
  );

  if (spec === null) return null;
  const sampler = current?.sampler ?? null;
  const [xMin, xMax] = spec.window;
  // One table sorted by x: a verified root replaces the sample at the same x and reads f(x) = 0.
  const rows =
    sampler === null
      ? []
      : [
          ...Array.from({ length: GRAPH_TABLE_ROWS }, (_, i) => {
            const x = xMin + ((xMax - xMin) * i) / (GRAPH_TABLE_ROWS - 1);
            return { x, y: sampler.fn(x), root: false };
          }).filter(({ x }) => !markers.includes(x)),
          ...markers.map((x) => ({ x, y: 0, root: true })),
        ].sort((a, b) => a.x - b.x);

  return (
    <div className="flex flex-col gap-2">
      <ViewSeal receipt={view.receipt} />
      <div
        data-graph-box
        className="relative h-72 w-full overflow-hidden rounded-md border border-border group-aria-busy/views:opacity-60"
      >
        {config === null ? null : (
          <Plot2D config={config} fillParent enableInteractions={false} className="h-full w-full" />
        )}
        {config !== null && config.type === '2d-cartesian' ? (
          <MarkerLayer markers={markers} viewport={config.viewport} />
        ) : null}
      </div>
      {sampler === null ? null : (
        <>
          <button
            type="button"
            aria-expanded={showValues}
            aria-controls={tableId}
            onClick={() => setShowValues((open) => !open)}
            className="self-start rounded-sm text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {showValues ? t('graph.hideValues') : t('graph.showValues')}
          </button>
          {showValues ? (
            <table id={tableId} className="w-full max-w-sm font-mono text-sm tabular-nums">
              <thead>
                <tr className="border-b border-border text-muted-foreground">
                  <th scope="col" className="py-1 text-start font-normal">
                    <code translate="no">{sampler.variable}</code>
                  </th>
                  <th scope="col" className="py-1 text-start font-normal">
                    <code translate="no">{sampler.text}</code>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ x, y, root }) => (
                  <tr
                    key={x}
                    {...(root ? { 'data-marker-row': '' } : {})}
                    className="border-b border-border/50"
                  >
                    <th scope="row" className="py-0.5 text-start font-normal">
                      {format(x)}
                    </th>
                    <td className="py-0.5">{Number.isFinite(y) ? format(y) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
        </>
      )}
      <ReceiptView key={view.receipt.seed} receipt={view.receipt} />
    </div>
  );
}

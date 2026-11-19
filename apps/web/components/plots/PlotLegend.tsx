/**
 * The series legend of a plot with more than one series (spec 5.6, ruling 98): each swatch is an
 * inline SVG line in the series colour with the series dash pattern, so series are told apart by
 * dash as well as hue. Colours come from the token theme (lib/plot/plot-theme.ts) unless the user
 * picked one.
 * @module components/plots/PlotLegend
 */

import { type PlotThemeSpec, seriesDash } from '@nextcalc/plot-engine';
import type { ReactElement } from 'react';

export interface PlotLegendEntry {
  readonly label: string;
  /** 1..8: the series index whose colour and dash the swatch draws. */
  readonly series: number;
  /** A colour the user picked; wins over the series token. */
  readonly color?: string;
}

export interface PlotLegendProps {
  readonly entries: readonly PlotLegendEntry[];
  readonly theme: PlotThemeSpec;
}

/** Two periods of the longest pattern ([8, 3, 2, 3] is 16 CSS px). */
const SWATCH_WIDTH = 32;

export function PlotLegend({ entries, theme }: PlotLegendProps): ReactElement | null {
  if (entries.length < 2) return null;
  return (
    <ul
      data-testid="plot-legend"
      className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-foreground"
    >
      {entries.map((entry, index) => {
        const dash = seriesDash(entry.series - 1).join(' ');
        const stroke = entry.color ?? theme.series[(entry.series - 1) % theme.series.length];
        return (
          <li key={`${index}:${entry.label}`} className="flex items-center gap-2">
            <svg
              width={SWATCH_WIDTH}
              height={8}
              viewBox={`0 0 ${SWATCH_WIDTH} 8`}
              aria-hidden="true"
              className="shrink-0"
            >
              <line
                x1={0}
                y1={4}
                x2={SWATCH_WIDTH}
                y2={4}
                stroke={stroke}
                strokeWidth={2}
                strokeLinecap="butt"
                strokeDasharray={dash === '' ? undefined : dash}
              />
            </svg>
            <span>{entry.label}</span>
          </li>
        );
      })}
    </ul>
  );
}

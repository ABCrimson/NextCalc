'use client';

/**
 * Axis labels overlay for 2D plots.
 * Tick labels are plain absolutely positioned elements, so panning re-places them without
 * replaying any entrance animation. The tick step always derives from the current viewport
 * range, so labels rescale correctly after pan and zoom. The overlay is exposed to assistive
 * technology as one image whose label summarizes the visible x and y ranges.
 * The axis names never share a tick row or column: the x name sits above the x tick row at the
 * right edge (below it when the axis runs along the top edge), and the y name starts to the right of
 * the widest y tick.
 * The origin is labelled once: when the x tick at 0 and the y tick at 0 both sit at the axes' crossing, the x tick
 * labels it and the y axis drops its tick at 0.
 * A label has no background box: the curve and the grid run whole behind it, and each glyph carries a
 * paper-coloured halo (see `HALO_CLASS`) that keeps it legible where a line crosses it.
 * @module components/plots/AxisLabels
 */

import type { AxisConfig } from '@nextcalc/plot-engine';
import { useTranslations } from 'next-intl';
import { useMemo } from 'react';

export interface AxisLabelsProps {
  viewport: {
    xMin: number;
    xMax: number;
    yMin: number;
    yMax: number;
  };
  width: number;
  height: number;
  /** The plot-engine axis config: `label` names the axis, `ticks.format` formats tick values. */
  xAxisConfig?: AxisLabelsAxisConfig;
  yAxisConfig?: AxisLabelsAxisConfig;
}

/** The subset of the plot-engine `AxisConfig` that AxisLabels reads. Tick spacing is always adaptive. */
export type AxisLabelsAxisConfig = Pick<AxisConfig, 'label'> & {
  ticks?: Pick<AxisConfig['ticks'], 'format'>;
};

/**
 * Converts viewport coordinates to pixel coordinates
 */
function viewportToPixel(value: number, min: number, max: number, pixelSize: number): number {
  return ((value - min) / (max - min)) * pixelSize;
}

/**
 * Calculates optimal label density based on zoom level.
 * Always derives from the current range so that zooming in/out produces
 * proportionally denser/sparser ticks.
 * The step never comes from the axis config.
 */
function calculateAdaptiveStep(
  range: number,
  pixelSize: number,
  minPixelsBetweenLabels = 60,
): number {
  const maxLabels = Math.max(1, Math.floor(pixelSize / minPixelsBetweenLabels));
  const rawStep = range / maxLabels;

  // Round to nearest "nice" number (1, 2, 5 × power-of-10)
  if (rawStep <= 0) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const normalized = rawStep / magnitude;

  let niceStep: number;
  if (normalized <= 1) niceStep = 1;
  else if (normalized <= 2) niceStep = 2;
  else if (normalized <= 5) niceStep = 5;
  else niceStep = 10;

  return niceStep * magnitude;
}

/** Upper bound on ticks per axis; keeps extreme viewports from flooding the DOM. */
const MAX_TICKS = 200;

/** A tick closer than this to an overlay edge is anchored inward instead of centred (ruling 77). */
const EDGE_PX = 24;

/** Centred on its tick, except near an edge, where the label's own edge sits on the tick. */
function edgeShift(position: number, size: number): '0' | '-50%' | '-100%' {
  if (position <= EDGE_PX) return '0';
  if (position >= size - EDGE_PX) return '-100%';
  return '-50%';
}

interface Tick {
  value: number;
  label: string;
  position: number;
}

/**
 * Tick values at integer multiples of `step` inside [min, max]. Every value is
 * `index * step` (or `index / (1 / step)` below 1) for an integer index, so floats do not drift, and the count is
 * computed up front, so the loop always terminates (a running `x += step` stalls
 * once |x| is large enough that x + step === x). Values that collapse onto their
 * predecessor at extreme magnitudes are skipped.
 */
function tickValues(min: number, max: number, step: number): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max) || !(step > 0)) return [];
  const first = Math.ceil(min / step - 1e-10);
  const last = Math.floor(max / step + 1e-10);
  const count = Math.min(MAX_TICKS, last - first + 1);
  // Sub-unit steps are 1, 2 or 5 over a power of ten, so 1 / step is an integer and
  // dividing by it is correctly rounded (3 / 10 is 0.3, where 3 * 0.1 is 0.30000000000000004).
  const inverse = step < 1 ? Math.round(1 / step) : 0;
  const values: number[] = [];
  for (let k = 0; k < count; k++) {
    const index = first + k;
    const value = inverse > 0 ? index / inverse : index * step;
    if (values.length > 0 && value <= (values[values.length - 1] as number)) continue;
    values.push(value);
  }
  return values;
}

/** Four significant digits without trailing zeros ("1000", "0.5", "-6.28"); used for the range summary. */
function formatBound(value: number): string {
  return String(Number(value.toPrecision(4)));
}

/**
 * Tick label with just enough decimals to tell neighbouring ticks (`step` apart) apart,
 * independent of the magnitude of the value ("1000.5", "12310", "-0.2").
 */
function formatTick(value: number, step: number): string {
  const decimals = Math.min(20, Math.max(0, -Math.floor(Math.log10(step))));
  const n = Number(value.toFixed(decimals));
  return String(Object.is(n, -0) ? 0 : n);
}

/**
 * A label has no box over the canvas, so a curve or a grid line stays whole behind it. Each glyph
 * carries a paper-coloured halo instead: a 3 px glyph stroke painted under the fill (`paint-order`),
 * so the fill covers the stroke's inner half, the ink is not thinned and 1.5 px of paper shows around it.
 * Both properties inherit, so the label's span takes them from its box.
 * Under forced colours the stroke is dropped (`forced-colors:[-webkit-text-stroke:0]`): the browser paints
 * the label in system colours on its own backplate, and a paper stroke there smears the glyphs.
 */
const HALO_CLASS =
  '[paint-order:stroke_fill] [-webkit-text-stroke:3px_var(--color-background)] forced-colors:[-webkit-text-stroke:0]';

const TICK_CLASS = `
  absolute text-xs font-mono text-foreground
  px-1 py-0.5 ${HALO_CLASS}
`;

/** A tick's width is its text (font-mono, text-xs: 12 px at 0.6 em a character) plus px-1 on both sides. */
const TICK_CHAR_PX = 7.2;
const TICK_PAD_PX = 8;

const AXIS_NAME_CLASS = `
  absolute text-sm font-semibold px-2 py-1 text-foreground ${HALO_CLASS}
`;

/**
 * Axis labels component.
 * Tick values are derived entirely from the live viewport so they are always
 * correct after pan and zoom operations.
 */
export function AxisLabels({ viewport, width, height, xAxisConfig, yAxisConfig }: AxisLabelsProps) {
  const t = useTranslations('plots');
  const xTicks = useMemo(() => {
    const range = viewport.xMax - viewport.xMin;
    // Always calculate from the current viewport range: after zooming the
    // range changes, so a fixed step from the axis config would be wrong.
    const step = calculateAdaptiveStep(range, width);
    const format = xAxisConfig?.ticks?.format;
    return tickValues(viewport.xMin, viewport.xMax, step).map(
      (value): Tick => ({
        value,
        label: format ? format(value) : formatTick(value, step),
        position: viewportToPixel(value, viewport.xMin, viewport.xMax, width),
      }),
    );
  }, [viewport.xMin, viewport.xMax, width, xAxisConfig]);

  const yTicks = useMemo(() => {
    const range = viewport.yMax - viewport.yMin;
    const step = calculateAdaptiveStep(range, height, 40);
    const format = yAxisConfig?.ticks?.format;
    return tickValues(viewport.yMin, viewport.yMax, step).map(
      (value): Tick => ({
        value,
        label: format ? format(value) : formatTick(value, step),
        // Invert Y axis for screen coordinates
        position: height - viewportToPixel(value, viewport.yMin, viewport.yMax, height),
      }),
    );
  }, [viewport.yMin, viewport.yMax, height, yAxisConfig]);

  // Find where axes cross (0,0)
  const xAxisY = useMemo(() => {
    if (viewport.yMin <= 0 && viewport.yMax >= 0) {
      return height - viewportToPixel(0, viewport.yMin, viewport.yMax, height);
    }
    return height; // Bottom of viewport
  }, [viewport.yMin, viewport.yMax, height]);

  const yAxisX = useMemo(() => {
    if (viewport.xMin <= 0 && viewport.xMax >= 0) {
      return viewportToPixel(0, viewport.xMin, viewport.xMax, width);
    }
    return 0; // Left of viewport
  }, [viewport.xMin, viewport.xMax, width]);

  // The origin is labelled once: when the x axis's tick at 0 sits on the y axis column and the y axis's tick at 0
  // sits on the x axis row (an axis line outside the view falls back to the left or bottom edge; the tick generator
  // includes 0 up to 1e-10 of a step outside a bound), the two "0" labels would stand at the same crossing, so the
  // x axis's label names the origin and the y axis drops its own tick at 0. Otherwise every y tick stays.
  const xZero = xTicks.find((tick) => tick.value === 0);
  const yZero = yTicks.find((tick) => tick.value === 0);
  const originLabelledByX =
    xZero !== undefined &&
    yZero !== undefined &&
    Math.abs(xZero.position - yAxisX) < 1 &&
    Math.abs(yZero.position - xAxisY) < 1;
  const shownYTicks = useMemo(
    () => (originLabelledByX ? yTicks.filter((tick) => tick.value !== 0) : yTicks),
    [originLabelledByX, yTicks],
  );

  // The x ticks are 20 px high from xTickTop; the 28 px name sits 2 px above that row, or 2 px below it when the
  // row starts less than 30 px from the top edge (the axis less than 26 px from it), so it never shares the tick row.
  const xTickTop = Math.min(xAxisY + 4, height - 20);
  const xNameTop = xTickTop >= 30 ? xTickTop - 30 : xTickTop + 22;

  // The y ticks fill the column at the axis from their top row, so the name starts to the right of the
  // widest tick box (text plus px-1 on both sides) instead of covering the top tick.
  const yTickLeft = Math.max(yAxisX + 4, 4);
  const yNameLeft =
    yTickLeft +
    Math.max(0, ...shownYTicks.map((tick) => tick.label.length * TICK_CHAR_PX + TICK_PAD_PX)) +
    4;

  const summary = t('axisSummary.cartesian', {
    xMin: formatBound(viewport.xMin),
    xMax: formatBound(viewport.xMax),
    yMin: formatBound(viewport.yMin),
    yMax: formatBound(viewport.yMax),
  });

  return (
    <div
      className="absolute inset-0 pointer-events-none select-none"
      style={{ width, height }}
      role="img"
      aria-label={summary}
    >
      {xTicks.map((tick) => (
        <div
          key={`x-${tick.value}`}
          data-tick-axis="x"
          className={TICK_CLASS}
          style={{
            left: `${tick.position}px`,
            top: `${xTickTop}px`,
            transform: `translateX(${edgeShift(tick.position, width)})`,
          }}
        >
          <span className="font-medium text-foreground">{tick.label}</span>
        </div>
      ))}

      {shownYTicks.map((tick) => (
        <div
          key={`y-${tick.value}`}
          data-tick-axis="y"
          className={TICK_CLASS}
          style={{
            left: `${yTickLeft}px`,
            top: `${tick.position}px`,
            transform: `translateY(${edgeShift(tick.position, height)})`,
          }}
        >
          <span className="font-medium text-foreground">{tick.label}</span>
        </div>
      ))}

      {xAxisConfig?.label && (
        <div
          className={AXIS_NAME_CLASS}
          style={{
            left: `${width - 4}px`,
            top: `${xNameTop}px`,
            transform: 'translateX(-100%)',
          }}
        >
          <span className="tracking-wide">{xAxisConfig.label}</span>
        </div>
      )}

      {yAxisConfig?.label && (
        <div
          className={AXIS_NAME_CLASS}
          style={{
            left: `${yNameLeft}px`,
            top: '10px',
          }}
        >
          <span className="tracking-wide">{yAxisConfig.label}</span>
        </div>
      )}
    </div>
  );
}

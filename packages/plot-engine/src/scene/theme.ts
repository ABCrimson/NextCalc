/**
 * The one theme step shared by every 2D backend (WebGPU, WebGL2, Canvas2D).
 *
 * A backend calls {@link resolveTheme} once per render and takes its clear
 * colour, grid, axes and default series colours from the result. A colour the
 * user chose is never adjusted: {@link seriesColor} returns it exactly as
 * parsed, and only a series without one gets a palette colour. So a config's
 * colours and line widths come out the same on every backend.
 *
 * Line widths are in canvas (backing-store) pixels on every backend, as the
 * Canvas2D `lineWidth` is.
 *
 * @module scene/theme
 */

import type { Color } from '../types/index';
import { parseColor, type RGBA } from '../utils/color';

/** Colour scheme of a 2D plot: `'dark'` (the default) or `'light'`. */
export type PlotTheme = 'dark' | 'light';

/** Theme colours a backend draws with. Colours are 0–1 sRGB with straight alpha. */
export interface ResolvedPlotTheme {
  /** Clear colour of the canvas. */
  background: RGBA;
  /**
   * Grid lines of a plot without an axis config (polar, parametric, axis-less
   * relation plots); an `AxisConfig.grid.color` is drawn verbatim instead.
   */
  grid: RGBA;
  /** The x = 0 and y = 0 axes. */
  axis: RGBA;
  /** Tick labels (Canvas2D draws them). */
  label: RGBA;
  /** Default colours of curves and relations, taken in order by series index. */
  palette: readonly string[];
  /** Default colour of vector-field arrows. */
  arrow: string;
}

/** Default line widths in canvas pixels, shared by every backend. */
export const LINE_WIDTHS = {
  /** Curves, relation boundaries and explicit functions. */
  curve: 2,
  /** Grid lines. */
  grid: 1,
  /** The x = 0 and y = 0 axes. */
  axis: 1.5,
  /** Vector-field arrows. */
  arrow: 1,
} as const;

/**
 * Half-width of the anti-aliased edge of a GPU line, in canvas pixels: the
 * coverage falls from 1 to 0 over `2 * LINE_FEATHER_PX` across the line edge.
 */
export const LINE_FEATHER_PX = 0.5;

const DARK: ResolvedPlotTheme = {
  background: { r: 10 / 255, g: 10 / 255, b: 10 / 255, a: 1 },
  grid: { r: 1, g: 1, b: 1, a: 0.15 },
  axis: { r: 1, g: 1, b: 1, a: 0.6 },
  label: { r: 1, g: 1, b: 1, a: 0.5 },
  // Tailwind 500 shades: cyan, purple, emerald, amber, red
  palette: ['#06b6d4', '#a855f7', '#10b981', '#f59e0b', '#ef4444'],
  // Tailwind blue-400
  arrow: '#60a5fa',
};

const LIGHT: ResolvedPlotTheme = {
  background: { r: 1, g: 1, b: 1, a: 1 },
  grid: { r: 0, g: 0, b: 0, a: 0.12 },
  axis: { r: 0, g: 0, b: 0, a: 0.6 },
  label: { r: 0, g: 0, b: 0, a: 0.6 },
  // Tailwind 700 shades of the dark palette's hues, each at least 3:1 against white
  palette: ['#0e7490', '#7e22ce', '#047857', '#b45309', '#b91c1c'],
  // Tailwind blue-700
  arrow: '#1d4ed8',
};

/**
 * Resolves the theme colours a backend draws a config with.
 *
 * @param config Any 2D plot config; only its optional `theme` is read
 * @param theme Theme to resolve; defaults to `config.theme`, then `'dark'`
 */
export function resolveTheme(
  config: { readonly theme?: PlotTheme },
  theme: PlotTheme = config.theme ?? 'dark',
): ResolvedPlotTheme {
  return theme === 'light' ? LIGHT : DARK;
}

/**
 * Colour of series `index`: the user's `explicit` colour parsed verbatim, or
 * the theme palette's colour at `index` (cycling) when none is given.
 */
export function seriesColor(
  theme: ResolvedPlotTheme,
  explicit: Color | undefined,
  index: number,
): RGBA {
  if (explicit !== undefined) return parseColor(explicit);
  const { palette } = theme;
  const fallback = palette[((index % palette.length) + palette.length) % palette.length];
  return parseColor(fallback ?? '#000000');
}

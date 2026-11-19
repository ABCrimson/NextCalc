/**
 * The one theme step shared by every 2D backend (WebGPU, WebGL2, Canvas2D).
 *
 * A backend calls {@link resolveTheme} once per render and takes its clear
 * colour, grid, axes, default series colours and font families from the
 * result. A theme is a name (`'dark'`, `'light'`: two fixed sets of colours)
 * or a {@link PlotThemeSpec}, the colours and families the host resolved for
 * itself; the engine never reads them from the page (ruling 98). A colour the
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

/** CSS font-family lists of the text a renderer draws (ruling 24). */
export interface PlotFonts {
  /** Proportional text: the 3D axis labels. */
  readonly sans: string;
  /** Tick labels (Canvas2D draws them). */
  readonly mono: string;
}

/**
 * The families of the two named themes: the literals the renderers drew
 * before the font option (Canvas2D tick labels `10px system-ui, sans-serif`,
 * 3D axis labels `bold 48px sans-serif`).
 */
export const DEFAULT_PLOT_FONTS: PlotFonts = { sans: 'sans-serif', mono: 'system-ui, sans-serif' };

/**
 * A theme given as data. Colours are strings {@link parseColor} accepts
 * (`#rrggbb`, `rgb()`, `rgba()`, ...); the host resolves its own tokens
 * to those strings and passes the result.
 */
export interface PlotThemeSpec {
  /** The named theme that supplies what a spec has no slot for (the arrow colour, and the palette when `series` is empty). */
  readonly scheme: 'dark' | 'light';
  /** Clear colour of the canvas. */
  readonly paper: string;
  /** Grid lines. */
  readonly grid: string;
  /** Major grid lines. */
  readonly gridMajor: string;
  /** The x = 0 and y = 0 axes. */
  readonly axisInk: string;
  /** Tick labels. */
  readonly labelInk: string;
  /** Series colours 1 to 8: index 0 is series 1. */
  readonly series: readonly string[];
  /** Font families of the text the renderers draw. */
  readonly fonts: PlotFonts;
}

/** Theme of a plot: `'dark'` (the default), `'light'`, or a theme object. */
export type PlotTheme = 'dark' | 'light' | PlotThemeSpec;

/** Theme colours a backend draws with. Colours are 0–1 sRGB with straight alpha. */
export interface ResolvedPlotTheme {
  /** Clear colour of the canvas. */
  background: RGBA;
  /**
   * Grid lines of a plot without an axis config (polar, parametric, axis-less
   * relation plots); an `AxisConfig.grid.color` is drawn verbatim instead.
   */
  grid: RGBA;
  /**
   * Major grid lines. The named themes have one grid level, so theirs equals
   * `grid`; no 2D backend draws a second grid level yet.
   */
  gridMajor: RGBA;
  /** The x = 0 and y = 0 axes. */
  axis: RGBA;
  /** Tick labels (Canvas2D draws them). */
  label: RGBA;
  /** Default colours of curves and relations, taken in order by series index. */
  palette: readonly string[];
  /** Default colour of vector-field arrows. */
  arrow: string;
  /** Font families of tick labels (`mono`) and 3D axis labels (`sans`). */
  fonts: PlotFonts;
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
  gridMajor: { r: 1, g: 1, b: 1, a: 0.15 },
  axis: { r: 1, g: 1, b: 1, a: 0.6 },
  label: { r: 1, g: 1, b: 1, a: 0.5 },
  // Tailwind 500 shades: cyan, purple, emerald, amber, red
  palette: ['#06b6d4', '#a855f7', '#10b981', '#f59e0b', '#ef4444'],
  // Tailwind blue-400
  arrow: '#60a5fa',
  fonts: DEFAULT_PLOT_FONTS,
};

const LIGHT: ResolvedPlotTheme = {
  background: { r: 1, g: 1, b: 1, a: 1 },
  grid: { r: 0, g: 0, b: 0, a: 0.12 },
  gridMajor: { r: 0, g: 0, b: 0, a: 0.12 },
  axis: { r: 0, g: 0, b: 0, a: 0.6 },
  label: { r: 0, g: 0, b: 0, a: 0.6 },
  // Tailwind 700 shades of the dark palette's hues, each at least 3:1 against white
  palette: ['#0e7490', '#7e22ce', '#047857', '#b45309', '#b91c1c'],
  // Tailwind blue-700
  arrow: '#1d4ed8',
  fonts: DEFAULT_PLOT_FONTS,
};

/** Resolved theme objects, so a spec is parsed once however many frames draw it. */
const resolvedSpecs = new WeakMap<PlotThemeSpec, ResolvedPlotTheme>();

/**
 * Resolves the theme colours a backend draws a config with.
 *
 * @param config Any plot config (a 3D config is read for its font families); only its optional `theme` is read
 * @param theme Theme to resolve; defaults to `config.theme`, then `'dark'`
 */
export function resolveTheme(
  config: { readonly theme?: PlotTheme },
  theme: PlotTheme = config.theme ?? 'dark',
): ResolvedPlotTheme {
  if (theme === 'light') return LIGHT;
  if (theme === 'dark') return DARK;
  const cached = resolvedSpecs.get(theme);
  if (cached) return cached;
  const base = theme.scheme === 'light' ? LIGHT : DARK;
  const resolved: ResolvedPlotTheme = {
    background: parseColor(theme.paper),
    grid: parseColor(theme.grid),
    gridMajor: parseColor(theme.gridMajor),
    axis: parseColor(theme.axisInk),
    label: parseColor(theme.labelInk),
    palette: theme.series.length > 0 ? theme.series : base.palette,
    arrow: base.arrow,
    fonts: theme.fonts,
  };
  resolvedSpecs.set(theme, resolved);
  return resolved;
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

/**
 * Dash pattern of each series in CSS pixels, alternating dash and gap
 * (spec 5.6): index 0 to 7 is series 1 to 8, and `[]` is solid. Series 1 to 4
 * have four patterns; the pairs 1/8, 2/7, 3/6 and 4/5 share one and are told
 * apart by colour (the colour-vision pairs of the web contrast test).
 */
export const SERIES_DASHES: readonly (readonly number[])[] = [
  [],
  [6, 3],
  [2, 3],
  [8, 3, 2, 3],
  [8, 3, 2, 3],
  [2, 3],
  [6, 3],
  [],
];

/** Dash pattern of series `index` (0 is series 1), cycling like {@link seriesColor}; `[]` is solid. */
export function seriesDash(index: number): readonly number[] {
  const n = SERIES_DASHES.length;
  return SERIES_DASHES[((index % n) + n) % n] ?? [];
}

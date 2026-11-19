'use client';

/**
 * The one place a plot reads CSS colour tokens (ruling 98, spec 5.6). The plot engine takes the
 * result as a PlotThemeSpec and never reads the DOM. A custom property computes to its unresolved
 * light-dark text (spec:1578), so each token is set as the `color` of a hidden probe that never
 * transitions and read back through getComputedStyle, then normalised to the rgb/rgba form by the
 * engine's own parseColor and rgbaToString; a colour parseColor cannot read is painted on a 1x1
 * canvas and read back.
 * Under forced colours (a contrast theme) the browser forces the probe's `color` to CanvasText, so
 * every token would read as that one colour; the probe is then asked for the visitor's system
 * colours instead (ruling 144 a): paper Canvas, axis and label ink CanvasText, grid GrayText,
 * series 1 to 4 CanvasText and 5 to 8 LinkText, each with its own dash.
 * `usePlotTheme` re-resolves when lib/theme.ts paints a new scheme, when the OS scheme changes,
 * when forced colours start or stop, and once the web fonts have loaded, so a canvas follows the
 * toggle without a reload (acceptance 9).
 * @module lib/plot/plot-theme
 */

import {
  type PlotFonts,
  type PlotThemeSpec,
  parseColor,
  type RGBA,
  rgbaToString,
} from '@nextcalc/plot-engine';
import { useSyncExternalStore } from 'react';
import { DARK_QUERY } from '@/lib/theme-constants';
import { plexMono, plexSans } from '@/styles/fonts';

export const PLOT_TOKENS = {
  paper: '--color-paper',
  grid: '--color-grid',
  gridMajor: '--color-grid-major',
  axisInk: '--color-ink-muted',
  labelInk: '--color-ink-muted',
  series: [
    '--color-series-1',
    '--color-series-2',
    '--color-series-3',
    '--color-series-4',
    '--color-series-5',
    '--color-series-6',
    '--color-series-7',
    '--color-series-8',
  ],
} as const;

/** Matches while the visitor's contrast theme forces the page's colours. */
export const FORCED_COLORS_QUERY = '(forced-colors: active)';

/** The system colours a plot is drawn in under forced colours (ruling 144 a). */
const FORCED_PLOT_COLOURS = {
  paper: 'Canvas',
  grid: 'GrayText',
  gridMajor: 'GrayText',
  axisInk: 'CanvasText',
  labelInk: 'CanvasText',
} as const;

/**
 * Series 1 to 4 (index 0 to 3) take CanvasText and 5 to 8 LinkText under forced colours, so the
 * series that share a dash pattern (spec 5.6: 1/8, 2/7, 3/6, 4/5) differ in colour here too.
 */
const forcedSeries = (index: number): string => (index < 4 ? 'CanvasText' : 'LinkText');

/** The attribute `paint()` in lib/theme.ts writes on the root element. */
const SCHEME_ATTRIBUTE = 'data-theme';
/** A fallback no real colour equals: parseColor returns a copy of it for a string it cannot read. */
const UNREAD: RGBA = { r: Number.NaN, g: Number.NaN, b: Number.NaN, a: Number.NaN };
/** The engine's own fallback grey, for an environment with neither style resolution nor a canvas. */
const NEUTRAL = rgbaToString({ r: 0.5, g: 0.5, b: 0.5, a: 1 });

function viaCanvas(colour: string, doc: Document): string | null {
  const canvas = doc.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (context === null) return null;
  context.fillStyle = colour;
  context.fillRect(0, 0, 1, 1);
  const [r = 0, g = 0, b = 0, a = 0] = context.getImageData(0, 0, 1, 1).data;
  return rgbaToString({ r: r / 255, g: g / 255, b: b / 255, a: a / 255 });
}

/** Reads a CSS colour (a `var()` of a token, or a system colour keyword) through the probe. */
function resolveColour(probe: HTMLElement, colour: string): string {
  const view = probe.ownerDocument.defaultView;
  if (view === null) return NEUTRAL;
  probe.style.color = colour;
  const computed = view.getComputedStyle(probe).color;
  const rgba = parseColor(computed, UNREAD);
  if (!Number.isNaN(rgba.r)) return rgbaToString(rgba);
  return viaCanvas(computed, probe.ownerDocument) ?? NEUTRAL;
}

export function readPlotTheme(element: Element, fonts: PlotFonts): PlotThemeSpec {
  const doc = element.ownerDocument;
  const probe = doc.createElement('span');
  probe.setAttribute('aria-hidden', 'true');
  probe.style.position = 'absolute';
  probe.style.visibility = 'hidden';
  probe.style.pointerEvents = 'none';
  // Each read changes the probe's colour. Under prefers-reduced-motion globals.css gives every
  // element a 0.01 ms transition-duration and transition-property defaults to `all`, so the change
  // would start a transition and getComputedStyle would return its start value, the colour the
  // probe showed before the change (so every token after the paper would read as paper). The probe
  // never transitions.
  probe.style.transitionProperty = 'none';
  element.append(probe);
  try {
    const forced = doc.defaultView?.matchMedia(FORCED_COLORS_QUERY).matches === true;
    // Under forced colours each token's place is taken by its system colour keyword.
    const read = (token: string, keyword: string): string =>
      resolveColour(probe, forced ? keyword : `var(${token})`);
    return {
      scheme: doc.documentElement.getAttribute(SCHEME_ATTRIBUTE) === 'dark' ? 'dark' : 'light',
      paper: read(PLOT_TOKENS.paper, FORCED_PLOT_COLOURS.paper),
      grid: read(PLOT_TOKENS.grid, FORCED_PLOT_COLOURS.grid),
      gridMajor: read(PLOT_TOKENS.gridMajor, FORCED_PLOT_COLOURS.gridMajor),
      axisInk: read(PLOT_TOKENS.axisInk, FORCED_PLOT_COLOURS.axisInk),
      labelInk: read(PLOT_TOKENS.labelInk, FORCED_PLOT_COLOURS.labelInk),
      series: PLOT_TOKENS.series.map((token, index) => read(token, forcedSeries(index))),
      fonts,
    };
  } finally {
    probe.remove();
  }
}

const listeners = new Set<() => void>();
let snapshot: PlotThemeSpec | null = null;
let stopWatching: (() => void) | null = null;

const plotFonts = (): PlotFonts => ({
  sans: plexSans.style.fontFamily,
  mono: plexMono.style.fontFamily,
});

/**
 * Re-reads the tokens. A scheme event keeps the old object when nothing changed, so plots re-render
 * only on change; the fonts-loaded event always hands out a new object, so a canvas drawn in the
 * fallback face is redrawn in the loaded one (carry A4).
 */
function refresh(force = false): void {
  const next = readPlotTheme(document.body, plotFonts());
  if (!force && snapshot !== null && JSON.stringify(snapshot) === JSON.stringify(next)) return;
  snapshot = next;
  for (const listener of listeners) listener();
}

function watch(): () => void {
  const onScheme = (): void => refresh();
  const observer = new MutationObserver(() => refresh());
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: [SCHEME_ATTRIBUTE],
  });
  const media = window.matchMedia(DARK_QUERY);
  media.addEventListener('change', onScheme);
  const forcedMedia = window.matchMedia(FORCED_COLORS_QUERY);
  forcedMedia.addEventListener('change', onScheme);
  let live = true;
  // Labels are measured in the loaded family only after the web fonts settle (carry A4).
  if (typeof document.fonts !== 'undefined' && document.fonts.status !== 'loaded') {
    void document.fonts.ready.then(() => {
      if (live) refresh(true);
    });
  }
  return () => {
    live = false;
    observer.disconnect();
    media.removeEventListener('change', onScheme);
    forcedMedia.removeEventListener('change', onScheme);
  };
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  if (stopWatching === null) {
    stopWatching = watch();
    refresh();
  }
  return () => {
    listeners.delete(onChange);
    if (listeners.size === 0 && stopWatching !== null) {
      stopWatching();
      stopWatching = null;
      snapshot = null;
    }
  };
}

const getSnapshot = (): PlotThemeSpec | null => snapshot;
const getServerSnapshot = (): null => null;

/** The token theme; null before mount, re-resolved when the scheme or forced colours change (E15). */
export function usePlotTheme(): PlotThemeSpec | null {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

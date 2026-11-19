import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseColor, type RGBA } from '../utils/color';
import {
  DEFAULT_PLOT_FONTS,
  type PlotThemeSpec,
  resolveTheme,
  SERIES_DASHES,
  seriesColor,
  seriesDash,
} from './theme';

/** WCAG 2.x relative luminance of an sRGB colour. */
function luminance({ r, g, b }: RGBA): number {
  const linear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

/** WCAG 2.x contrast ratio of two opaque colours. */
function contrast(a: RGBA, b: RGBA): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

describe('resolveTheme (plot-engine-29)', () => {
  it('resolves the dark theme by default', () => {
    const theme = resolveTheme({});
    expect(theme.background).toEqual({ r: 10 / 255, g: 10 / 255, b: 10 / 255, a: 1 });
    expect(theme.palette).toEqual(['#06b6d4', '#a855f7', '#10b981', '#f59e0b', '#ef4444']);
    expect(resolveTheme({ theme: 'dark' })).toBe(theme);
  });

  it('resolves the light theme from the config', () => {
    const theme = resolveTheme({ theme: 'light' });
    expect(theme.background).toEqual({ r: 1, g: 1, b: 1, a: 1 });
    expect(theme.palette).toEqual(['#0e7490', '#7e22ce', '#047857', '#b45309', '#b91c1c']);
  });

  it('lets the theme argument override the config', () => {
    expect(resolveTheme({ theme: 'dark' }, 'light')).toBe(resolveTheme({ theme: 'light' }));
  });

  it.each(['dark', 'light'] as const)(
    'gives every %s palette colour and the arrow at least 3:1 contrast against the background',
    (name) => {
      const theme = resolveTheme({ theme: name });
      for (const colour of [...theme.palette, theme.arrow]) {
        expect(contrast(parseColor(colour), theme.background)).toBeGreaterThanOrEqual(3);
      }
    },
  );

  it('checks contrast against the WCAG reference values', () => {
    // Black on white is 21:1; #767676 on white is the 4.54:1 AA boundary grey.
    expect(contrast(parseColor('#000000'), parseColor('#ffffff'))).toBeCloseTo(21, 6);
    expect(contrast(parseColor('#767676'), parseColor('#ffffff'))).toBeCloseTo(4.54, 2);
  });
});

describe('seriesColor (plot-engine-29)', () => {
  const theme = resolveTheme({});

  it('returns an explicit colour verbatim', () => {
    expect(seriesColor(theme, '#808080', 0)).toEqual({
      r: 128 / 255,
      g: 128 / 255,
      b: 128 / 255,
      a: 1,
    });
    expect(seriesColor(theme, { r: 255, g: 0, b: 0, a: 0.5 }, 3)).toEqual({
      r: 1,
      g: 0,
      b: 0,
      a: 0.5,
    });
  });

  it('takes the palette colour by index, cycling', () => {
    expect(seriesColor(theme, undefined, 1)).toEqual(parseColor('#a855f7'));
    expect(seriesColor(theme, undefined, 5)).toEqual(parseColor('#06b6d4'));
  });
});

describe('resolveTheme with a theme object (ruling 98, ruling 24)', () => {
  const fonts = { sans: '"IBM Plex Sans", sans-serif', mono: '"IBM Plex Mono", monospace' };
  const series = [
    'rgb(1, 2, 3)',
    'rgb(4, 5, 6)',
    'rgb(7, 8, 9)',
    'rgb(10, 11, 12)',
    'rgb(13, 14, 15)',
    'rgb(16, 17, 18)',
    'rgb(19, 20, 21)',
    'rgb(22, 23, 24)',
  ];
  const spec: PlotThemeSpec = {
    scheme: 'light',
    paper: 'rgb(250, 249, 245)',
    grid: 'rgba(30, 32, 40, 0.07)',
    gridMajor: 'rgba(30, 32, 40, 0.12)',
    axisInk: 'rgb(100, 104, 112)',
    labelInk: 'rgb(90, 94, 102)',
    series,
    fonts,
  };

  it('maps paper, grid, major grid, axis and label ink, the eight series and the fonts', () => {
    const theme = resolveTheme({ theme: spec });
    expect(theme.background).toEqual(parseColor('rgb(250, 249, 245)'));
    expect(theme.grid).toEqual(parseColor('rgba(30, 32, 40, 0.07)'));
    expect(theme.gridMajor).toEqual(parseColor('rgba(30, 32, 40, 0.12)'));
    expect(theme.axis).toEqual(parseColor('rgb(100, 104, 112)'));
    expect(theme.label).toEqual(parseColor('rgb(90, 94, 102)'));
    expect(theme.palette).toEqual(series);
    expect(theme.fonts).toEqual(fonts);
    expect(seriesColor(theme, undefined, 7)).toEqual(parseColor('rgb(22, 23, 24)'));
    expect(seriesColor(theme, undefined, 8)).toEqual(parseColor('rgb(1, 2, 3)'));
  });

  it('takes what a theme object has no slot for from its scheme', () => {
    expect(resolveTheme({ theme: spec }).arrow).toBe(resolveTheme({ theme: 'light' }).arrow);
    const dark = resolveTheme({ theme: { ...spec, scheme: 'dark', series: [] } });
    expect(dark.arrow).toBe(resolveTheme({ theme: 'dark' }).arrow);
    expect(dark.palette).toEqual(resolveTheme({ theme: 'dark' }).palette);
  });

  it('resolves one theme object once', () => {
    expect(resolveTheme({ theme: spec })).toBe(resolveTheme({}, spec));
  });

  it('keeps the named themes: DEFAULT_PLOT_FONTS, and a major grid equal to the grid', () => {
    expect(DEFAULT_PLOT_FONTS).toEqual({ sans: 'sans-serif', mono: 'system-ui, sans-serif' });
    for (const name of ['dark', 'light'] as const) {
      const theme = resolveTheme({ theme: name });
      expect(theme.fonts).toBe(DEFAULT_PLOT_FONTS);
      expect(theme.gridMajor).toEqual(theme.grid);
    }
  });
});

describe('the plot engine never reads the page (ruling 98)', () => {
  // Style and colour-scheme reads. Creating a canvas or a download link through
  // `document` (export/, utils/gpu-detection.ts, the 3D label textures) is not a read.
  const PAGE_READS =
    /getComputedStyle|getPropertyValue|matchMedia|documentElement|prefers-color-scheme|data-theme/;
  const src = join(import.meta.dirname, '..');

  it('has no style or colour-scheme read in any source file', () => {
    const files = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter(
      (file) => file.endsWith('.ts') && !file.endsWith('.test.ts'),
    );
    expect(files.length).toBeGreaterThan(20);
    const offenders = files.filter((file) =>
      PAGE_READS.test(readFileSync(join(src, file), 'utf8')),
    );
    expect(offenders).toEqual([]);
  });
});

describe('series dash patterns (spec 5.6)', () => {
  it('lists the spec 5.6 patterns for series 1 to 8', () => {
    expect(SERIES_DASHES).toEqual([
      [],
      [6, 3],
      [2, 3],
      [8, 3, 2, 3],
      [8, 3, 2, 3],
      [2, 3],
      [6, 3],
      [],
    ]);
  });

  it('gives series 1 to 4 four patterns and each pair 1/8, 2/7, 3/6, 4/5 one (contrast.test.ts pairs)', () => {
    const key = (index: number) => JSON.stringify(seriesDash(index));
    expect(new Set([0, 1, 2, 3].map(key)).size).toBe(4);
    for (const [a, b] of [
      [0, 7],
      [1, 6],
      [2, 5],
      [3, 4],
    ] as const) {
      expect(key(a)).toBe(key(b));
    }
  });

  it('cycles by index like seriesColor', () => {
    expect(seriesDash(8)).toEqual([]);
    expect(seriesDash(9)).toEqual([6, 3]);
    expect(seriesDash(-1)).toEqual([]);
    expect(seriesDash(-7)).toEqual([6, 3]);
  });
});

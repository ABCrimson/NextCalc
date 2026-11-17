import { describe, expect, it } from 'vitest';
import { parseColor, type RGBA } from '../utils/color';
import { resolveTheme, seriesColor } from './theme';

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

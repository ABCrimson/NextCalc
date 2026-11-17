/**
 * The Argand and eigenvector plots draw their data marks in `PLOT_COLOURS`, which must reach
 * the WCAG 3:1 floor for graphical objects against --color-card in both themes. The literals
 * are read from the source, converted OKLCH -> OKLab -> linear sRGB, and scored with the WCAG
 * relative-luminance contrast ratio.
 */

import { describe, expect, it } from 'vitest';
import { readPanelSource } from './test-dom-audit';

/** --color-card in the light and the dark theme. */
const CARDS = {
  light: 'oklch(0.99 0.003 250)',
  dark: 'oklch(0.20 0.015 250)',
} as const;

const OKLCH = /oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\)/g;

/** Every `oklch(L C H)` literal inside the `const PLOT_COLOURS = … as const;` declaration. */
function plotColourLiterals(fileName: string): string[] {
  const source = readPanelSource(fileName);
  const block = /const PLOT_COLOURS = [\s\S]*?as const;/.exec(source)?.[0] ?? '';
  return [...block.matchAll(OKLCH)].map((m) => m[0]);
}

/** WCAG relative luminance of an `oklch(L C H)` colour (Björn Ottosson's OKLab matrices). */
function relativeLuminance(colour: string): number {
  const match = [...colour.matchAll(OKLCH)][0];
  if (match === undefined) throw new Error(`not an oklch() literal: ${colour}`);
  const [L, C, H] = [match[1], match[2], match[3]].map(Number) as [number, number, number];
  const hue = (H * Math.PI) / 180;
  const a = C * Math.cos(hue);
  const b = C * Math.sin(hue);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  const r = clamp(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s);
  const g = clamp(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s);
  const bl = clamp(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s);
  return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
}

function contrast(x: string, y: string): number {
  const [hi, lo] = [relativeLuminance(x), relativeLuminance(y)].sort((p, q) => q - p) as [
    number,
    number,
  ];
  return (hi + 0.05) / (lo + 0.05);
}

describe('contrast helper', () => {
  it('scores white on black as 21:1 and a colour against itself as 1:1', () => {
    expect(contrast('oklch(1 0 0)', 'oklch(0 0 0)')).toBeCloseTo(21, 2);
    expect(contrast(CARDS.dark, CARDS.dark)).toBe(1);
  });
});

describe.each(['complex-panel.tsx', 'eigen-panel.tsx'])('%s PLOT_COLOURS', (fileName) => {
  const literals = plotColourLiterals(fileName);

  it('declares its plot colours as oklch() literals', () => {
    expect(literals.length).toBeGreaterThanOrEqual(4);
  });

  it.each(Object.entries(CARDS))('reaches 3:1 against the %s card', (_theme, card) => {
    for (const colour of literals) {
      expect(contrast(colour, card), colour).toBeGreaterThanOrEqual(3);
    }
  });
});

/** P11: colour is evidence (spec 2, 5.2, 5.6). */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  chipContrast,
  composite,
  contrast,
  encoded,
  luminanceOfEncoded,
  type Oklch,
  parseOklch,
} from '@/test/wcag-contrast';
import {
  readTokensTheme,
  resolveToken,
  SCHEME_NAME,
  SCHEMES,
  type Scheme,
  WEB_ROOT,
} from './colour-math';
import {
  CANVAS_ISLANDS,
  DARK_ONLY_OKLCH_TEXT,
  DARK_ONLY_TEXT,
  OPACITY_DIMMED_TEXT,
  STATE_DARK_TEXT,
  VERDICT_USE,
  verdictUses,
} from './raw-colour';
import { lineOf, sourceFiles } from './scan';

const ALLOWED = ['components/witness/', 'components/line/'];

/** Ink pairs the dark-only text conversion produces: [text token, the fill it lands on]. */
const INK_PAIRS = [
  ['foreground', 'background'],
  ['foreground', 'popover'],
  ['destructive', 'background'],
  ['destructive', 'popover'],
  ['muted-foreground', 'background'],
  ['muted-foreground', 'popover'],
  ['background', 'foreground'],
] as const;

/** Ink text on the palette tints that stay under it: [text token, Tailwind colour, fill alpha]. */
const INK_ON_TINTS = [
  ['muted-foreground', 'amber-500', 0.1],
  ['muted-foreground', 'green-500', 0.1],
  ['foreground', 'cyan-500', 0.2],
] as const;

/**
 * Ruling 21: the light text the five canvas islands keep: [Tailwind colour, text alpha]. Their
 * panels are dark in both schemes: opaque black (Task 10 makes the chaos and heatmap panels
 * `bg-black`) up to slate-800, the lightest stop of the fourier and chaos legend gradients.
 */
const ISLAND_TEXT = [
  ['amber-300', 1],
  ['cyan-300', 1],
  ['cyan-400', 1],
  ['cyan-400', 0.7],
  ['emerald-300', 1],
  ['indigo-200', 1],
  ['indigo-300', 1],
  ['purple-300', 1],
] as const;

/** WCAG ratio of text at `alpha` over an opaque fill, composited in gamma-encoded sRGB. */
function textOnFill(text: Oklch, alpha: number, fill: Oklch): number {
  const fg = luminanceOfEncoded(composite(text, alpha, fill));
  const bg = luminanceOfEncoded(encoded(fill));
  return (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
}

/** A palette colour from the installed Tailwind theme, so the test follows the dependency. */
function tailwindColour(name: string): Oklch {
  const css = readFileSync(path.join(WEB_ROOT, 'node_modules', 'tailwindcss', 'theme.css'), 'utf8');
  const value = new RegExp(`--color-${name}: (oklch[(][^)]*[)])`).exec(css)?.[1];
  if (value === undefined) throw new Error(`no --color-${name} in tailwindcss/theme.css`);
  return parseOklch(value);
}

describe('dark-only palette text becomes ink (spec 5.2, P11)', () => {
  it('no bare text-<hue>-50…400 outside the canvas islands', () => {
    const found = sourceFiles(['app', 'components'], ['.ts', '.tsx'])
      .filter((file) => CANVAS_ISLANDS.includes(file.rel) === false)
      .flatMap((file) =>
        [...file.text.matchAll(DARK_ONLY_TEXT)].map(
          (m) => `${file.rel}:${lineOf(file.text, m.index)} ${m[0]}`,
        ),
      );
    expect(found).toEqual([]);
  });

  it('no hover, group-hover or active-tab light shade outside the canvas islands', () => {
    const found = sourceFiles(['app', 'components'], ['.ts', '.tsx'])
      .filter((file) => CANVAS_ISLANDS.includes(file.rel) === false)
      .flatMap((file) =>
        [...file.text.matchAll(STATE_DARK_TEXT)].map(
          (m) => `${file.rel}:${lineOf(file.text, m.index)} ${m[0]}`,
        ),
      );
    expect(found).toEqual([]);
  });

  it('no light-lightness text-[oklch(...)] literal outside the canvas islands', () => {
    const found = sourceFiles(['app', 'components'], ['.ts', '.tsx'])
      .filter((file) => CANVAS_ISLANDS.includes(file.rel) === false)
      .flatMap((file) =>
        [...file.text.matchAll(DARK_ONLY_OKLCH_TEXT)].map(
          (m) => `${file.rel}:${lineOf(file.text, m.index)} ${m[0]}`,
        ),
      );
    expect(found).toEqual([]);
  });

  it('no opacity-dimmed text that composites under 4.5:1, outside the canvas islands', () => {
    const found = sourceFiles(['app', 'components'], ['.ts', '.tsx'])
      .filter((file) => CANVAS_ISLANDS.includes(file.rel) === false)
      .flatMap((file) =>
        [...file.text.matchAll(OPACITY_DIMMED_TEXT)].map(
          (m) => `${file.rel}:${lineOf(file.text, m.index)} ${m[0]}`,
        ),
      );
    expect(found).toEqual([]);
  });

  it('the opacity matcher sees every variant prefix and spares the passing alphas', () => {
    const hits = (s: string): number => [...s.matchAll(OPACITY_DIMMED_TEXT)].length;
    expect(hits('dark:text-muted-foreground/60 hover:text-foreground/40 text-primary/60')).toBe(3);
    expect(hits('text-muted-foreground/90 text-foreground/5')).toBe(2);
    expect(
      hits('text-foreground/70 text-primary/70 text-foreground/100 text-muted-foreground'),
    ).toBe(0);
  });

  const theme = readTokensTheme();
  const ink = (name: string, scheme: Scheme): Oklch =>
    resolveToken(`--color-${name}`, scheme, theme).colour;
  for (const scheme of SCHEMES) {
    it(`every pair of the class map reaches 4.5:1 (${SCHEME_NAME[scheme]})`, () => {
      const measured = [
        ...INK_PAIRS.map(
          ([text, under]) =>
            [`${text} on ${under}`, contrast(ink(text, scheme), ink(under, scheme))] as const,
        ),
        ...INK_ON_TINTS.map(
          ([text, tint, alpha]) =>
            [
              `${text} on ${tint}/${alpha * 100}`,
              chipContrast(
                ink(text, scheme),
                tailwindColour(tint),
                alpha,
                ink('background', scheme),
              ),
            ] as const,
        ),
      ];
      const low = measured
        .filter(([, ratio]) => ratio < 4.5)
        .map(([pair, ratio]) => `${pair}: ${ratio.toFixed(2)}`);
      expect(low).toEqual([]);
    });
  }

  it("canvas-island text keeps 4.5:1 on the islands' dark panel fills (ruling 21)", () => {
    const black: Oklch = [0, 0, 0];
    const fills = [
      ['black', black],
      ['slate-800', tailwindColour('slate-800')],
    ] as const;
    const low = ISLAND_TEXT.flatMap(([name, alpha]) =>
      fills.flatMap(([fillName, fill]) => {
        const ratio = textOnFill(tailwindColour(name), alpha, fill);
        return ratio < 4.5 ? [`${name}/${alpha * 100} on ${fillName}: ${ratio.toFixed(2)}`] : [];
      }),
    );
    expect(low).toEqual([]);
  });
});

describe('P11 colour is evidence', () => {
  it('the verdict matcher sees utilities and variables, not state variants', () => {
    expect(
      verdictUses('text-refuted dark:bg-proved-wash/50 border-x-unverified var(--color-checked)'),
    ).toBe(4);
    expect(
      verdictUses('peer-checked:bg-primary data-[state=checked]:bg-primary aria-checked:outline-2'),
    ).toBe(0);
  });

  it('verdict colours are used only in components/witness and components/line', () => {
    const found = sourceFiles(['app', 'components'], ['.ts', '.tsx', '.css'])
      .filter((file) => ALLOWED.some((prefix) => file.rel.startsWith(prefix)) === false)
      .flatMap((file) =>
        [...file.text.matchAll(VERDICT_USE)].map(
          (m) => `${file.rel}:${lineOf(file.text, m.index)} ${m[0]}`,
        ),
      );
    expect(found).toEqual([]);
  });

  const theme = readTokensTheme();
  for (const scheme of SCHEMES) {
    it(`--color-link is ink, chroma at most 0.02 (${SCHEME_NAME[scheme]})`, () => {
      const [, chroma] = resolveToken('--color-link', scheme, theme).colour;
      expect(chroma).toBeLessThanOrEqual(0.02);
    });
  }
});

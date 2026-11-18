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
  DYNAMIC_COLOUR_CLASS,
  OPACITY_DIMMED_TEXT,
  SCAN_ROOTS,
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

/**
 * Light text the light paper shows: a DARK_ONLY_TEXT (or DARK_ONLY_OKLCH_TEXT) hit whose variant chain carries no
 * `dark:` (a `dark:` shade, alone or chained, is the dark half of a pair).
 */
function lightOnPaper(text: string, pattern: RegExp = DARK_ONLY_TEXT): RegExpExecArray[] {
  return [...text.matchAll(pattern)].filter(
    (m) => (m[1] ?? '').split(':').includes('dark') === false,
  );
}

describe('dark-only palette text becomes ink (spec 5.2, P11)', () => {
  it('no text-<hue>-50…400, bare or under any variant but dark:, outside the canvas islands', () => {
    const found = sourceFiles(['app', 'components'], ['.ts', '.tsx'])
      .filter((file) => CANVAS_ISLANDS.includes(file.rel) === false)
      .flatMap((file) =>
        lightOnPaper(file.text).map((m) => `${file.rel}:${lineOf(file.text, m.index)} ${m[0]}`),
      );
    expect(found).toEqual([]);
  });

  it('the dark-only matcher sees every variant prefix and spares dark:', () => {
    const hits = (s: string): number => lightOnPaper(s).length;
    expect(
      hits(
        'md:text-blue-300 focus:text-sky-200 aria-selected:text-cyan-300 data-[state=open]:text-amber-200',
      ),
    ).toBe(4);
    expect(
      hits(
        'text-red-400 hover:text-red-300/80 group-hover/card:text-cyan-300 data-[state=active]:text-cyan-100',
      ),
    ).toBe(4);
    expect(
      hits(
        'dark:text-blue-300 dark:hover:text-sky-200 md:dark:text-cyan-300 text-blue-500 text-blue-4000',
      ),
    ).toBe(0);
  });

  it('the oklch matcher sees every variant chain and both notations, and spares dark:', () => {
    const hits = (s: string): number => lightOnPaper(s, DARK_ONLY_OKLCH_TEXT).length;
    expect(
      hits('md:text-[oklch(0.78_0.1_1)] focus:text-[oklch(0.8_0.1_1)] text-[oklch(78%_0.1_1)]'),
    ).toBe(3);
    expect(hits('dark:text-[oklch(0.82_0.1_1)] text-[oklch(0.45_0.1_1)]')).toBe(0);
  });

  it('no light-lightness text-[oklch(...)] literal outside the canvas islands', () => {
    const found = sourceFiles(['app', 'components'], ['.ts', '.tsx'])
      .filter((file) => CANVAS_ISLANDS.includes(file.rel) === false)
      .flatMap((file) =>
        lightOnPaper(file.text, DARK_ONLY_OKLCH_TEXT).map(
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
      verdictUses(
        'inset-ring-refuted drop-shadow-proved ring-offset-checked inset-shadow-unverified text-shadow-refuted',
      ),
    ).toBe(5);
    expect(
      verdictUses('peer-checked:bg-primary data-[state=checked]:bg-primary aria-checked:outline-2'),
    ).toBe(0);
  });

  it('verdict colours are used only in components/witness and components/line', () => {
    const found = sourceFiles(SCAN_ROOTS, ['.ts', '.tsx', '.css'])
      .filter((file) => ALLOWED.some((prefix) => file.rel.startsWith(prefix)) === false)
      .flatMap((file) =>
        [...file.text.matchAll(VERDICT_USE)].map(
          (m) => `${file.rel}:${lineOf(file.text, m.index)} ${m[0]}`,
        ),
      );
    expect(found).toEqual([]);
  });

  it('the dynamic colour-class matcher sees a template hole after a colour prefix', () => {
    const hole = ['$', '{verdict}'].join('');
    const hits = (s: string): number => [...s.matchAll(DYNAMIC_COLOUR_CLASS)].length;
    expect(hits(`className={\`text-${hole} border-${hole} hover:ring-${hole}\`}`)).toBe(3);
    expect(hits(`className={\`p-${hole} gap-${hole} text-sm\`}`)).toBe(0);
    expect(hits(`shadow-${hole} decoration-${hole}`)).toBe(2);
  });

  it('no colour class is built from a template hole outside components/witness and components/line', () => {
    const found = sourceFiles(SCAN_ROOTS, ['.ts', '.tsx'])
      .filter((file) => ALLOWED.some((prefix) => file.rel.startsWith(prefix)) === false)
      .flatMap((file) =>
        [...file.text.matchAll(DYNAMIC_COLOUR_CLASS)].map(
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

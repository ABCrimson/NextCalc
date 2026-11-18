import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  contrastRatio,
  type Oklch,
  paintOver,
  readTokensTheme,
  resolveToken,
  SCHEME_NAME,
  SCHEMES,
  type Scheme,
  toGamma,
} from '@/test/design/colour-math';
import { parseOklch } from '@/test/wcag-contrast';

/**
 * The seal word is normal-weight-or-medium small text, so each tone needs 4.5:1 in both schemes on
 * every surface it sits on: paper (page and card both alias --color-paper, styles/tokens.css) and the
 * Solver panel's Final-answer section (bg-primary/5 over paper). The tone classes are read from
 * verdict-seal.tsx, so a change of a tone is measured here: a palette class through the installed
 * tailwindcss/theme.css, a token class (text-proved, text-muted-foreground) through tokens.css.
 */
const here = import.meta.dirname;
const read = (path: string) => readFileSync(resolve(here, path), 'utf8');
const theme = readTokensTheme();
const paletteCss = read('../../node_modules/tailwindcss/theme.css');

/** The TONE record of verdict-seal.tsx: verdict -> its Tailwind ink classes. */
const tones = [...read('./verdict-seal.tsx').matchAll(/^\s+(\w+): '([^']+)',$/gm)]
  .filter(([, , classes]) => classes?.startsWith('text-'))
  .map(([, verdict, classes]) => [verdict ?? '', classes ?? ''] as const);

function paletteColour(name: string): Oklch {
  const value = new RegExp(`--color-${name}:[ ]*(oklch[(][^)]*[)])`).exec(paletteCss)?.[1];
  if (value === undefined) throw new Error(`no --color-${name} in tailwindcss/theme.css`);
  return parseOklch(value);
}

/** The colour a tone paints in `scheme` (its `dark:` class wins in the dark scheme). */
function ink(scheme: Scheme, classes: string): Oklch {
  const all = classes.split(' ');
  const plain = all.find((c) => !c.startsWith('dark:'));
  const named =
    scheme === 1 ? (all.find((c) => c.startsWith('dark:'))?.replace(/^dark:/, '') ?? plain) : plain;
  const palette = named?.match(/^text-([a-z]+)-([0-9]+)$/);
  if (palette) return paletteColour(`${palette[1]}-${palette[2]}`);
  const token = named?.match(/^text-([a-z]+(?:-[a-z]+)*)$/);
  if (token) return resolveToken(`--color-${token[1]}`, scheme, theme).colour;
  throw new Error(`unparsed tone ${classes}`);
}

describe('verdict seal tones meet 4.5:1 in both themes on every surface', () => {
  it('reads all four tones from the source', () => {
    expect(tones.map(([verdict]) => verdict)).toEqual([
      'proved',
      'checked',
      'unverified',
      'refuted',
    ]);
  });

  it.each(tones)('%s', (_verdict, classes) => {
    for (const scheme of SCHEMES) {
      const paper = toGamma(resolveToken('--color-paper', scheme, theme).colour);
      const primary = resolveToken('--color-primary', scheme, theme);
      const finalAnswer = paintOver({ colour: primary.colour, alpha: primary.alpha * 0.05 }, paper);
      const text = toGamma(ink(scheme, classes));
      expect(contrastRatio(text, paper), `${SCHEME_NAME[scheme]} on paper`).toBeGreaterThanOrEqual(
        4.5,
      );
      expect(
        contrastRatio(text, finalAnswer),
        `${SCHEME_NAME[scheme]} on bg-primary/5`,
      ).toBeGreaterThanOrEqual(4.5);
    }
  });
});

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { chipContrast, contrast, type Oklch, parseOklch } from '@/test/wcag-contrast';

/**
 * The seal word is normal-weight-or-medium small text, so each tone needs 4.5:1 in both themes on
 * every surface it sits on: the page background, the card, and the Solver panel's Final-answer
 * section (bg-primary/5 over the card). The ink classes are read from verdict-seal.tsx, so a change
 * of a tone is measured here.
 */
const here = import.meta.dirname;
const read = (path: string) => readFileSync(resolve(here, path), 'utf8');

/** The `--color-*: oklch(...)` declarations of the first `{ ... }` block after `opener`. */
function declarations(css: string, opener: string): Map<string, Oklch> {
  const start = css.indexOf(opener);
  if (start < 0) throw new Error(`no ${opener}`);
  const open = css.indexOf('{', start);
  let depth = 0;
  let end = open;
  for (let i = open; i < css.length; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}' && --depth === 0) {
      end = i;
      break;
    }
  }
  const out = new Map<string, Oklch>();
  for (const m of css.slice(open, end).matchAll(/--color-([\w-]+):\s*(oklch\([^)]*\))\s*;/g)) {
    if (!m[2]?.includes('/')) out.set(m[1] ?? '', parseOklch(m[2] ?? ''));
  }
  return out;
}

const globals = read('../../app/globals.css');
const palette = declarations(read('../../node_modules/tailwindcss/theme.css'), '@theme');
const light = declarations(globals, '@theme {');
const dark = new Map([...light, ...declarations(globals, "[data-theme='dark'] {")]);

function get(map: Map<string, Oklch>, name: string): Oklch {
  const value = map.get(name);
  if (!value) throw new Error(`missing --color-${name}`);
  return value;
}

/** The TONE record of verdict-seal.tsx: verdict -> its Tailwind ink classes. */
const tones = [...read('./verdict-seal.tsx').matchAll(/^\s+(\w+): '([^']+)',$/gm)]
  .filter(([, , classes]) => classes?.startsWith('text-'))
  .map(([, verdict, classes]) => [verdict ?? '', classes ?? ''] as const);

function ink(theme: 'light' | 'dark', classes: string): Oklch {
  const tokens = theme === 'light' ? light : dark;
  const all = classes.split(' ');
  const plain = all.find((c) => !c.startsWith('dark:'));
  const named =
    theme === 'dark'
      ? (all.find((c) => c.startsWith('dark:'))?.replace(/^dark:/, '') ?? plain)
      : plain;
  const match = named?.match(/^text-([a-z]+)-(\d+)$/);
  if (match) return get(palette, `${match[1]}-${match[2]}`);
  if (named === 'text-muted-foreground') return get(tokens, 'muted-foreground');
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
    for (const theme of ['light', 'dark'] as const) {
      const tokens = theme === 'light' ? light : dark;
      const color = ink(theme, classes);
      for (const surfaceName of ['background', 'card']) {
        const surface = get(tokens, surfaceName);
        expect(contrast(color, surface)).toBeGreaterThanOrEqual(4.5);
        // The Final-answer section: bg-primary/5 over the page surface.
        expect(chipContrast(color, get(tokens, 'primary'), 0.05, surface)).toBeGreaterThanOrEqual(
          4.5,
        );
      }
    }
  });
});

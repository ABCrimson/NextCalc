/** Raw-colour and verdict-colour matchers for the P11 and ratchet tests (spec 6.2). */
import path from 'node:path';
import { WEB_ROOT } from './colour-math';
import { sourceFiles } from './scan';

const HUES =
  'red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone';

export const PALETTE = new RegExp(
  `(?<![A-Za-z0-9_-])(?:text|bg|border|from|via|to|ring|fill|stroke)-(?:${HUES})-[0-9]{2,3}(?![0-9])`,
  'g',
);
export const HEX =
  /(?<![&A-Za-z0-9_])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{4}|[0-9a-fA-F]{3})(?![0-9A-Za-z_-])/g;
export const RGB = /(?<![A-Za-z0-9_-])rgba?[(]/g;

/** Dark-only palette text: a bare (no variant prefix) light shade, written for a dark page. */
export const DARK_ONLY_TEXT = new RegExp(
  `(?<![:A-Za-z0-9_-])text-(?:${HUES})-(?:50|100|200|300|400)(?![0-9])`,
  'g',
);

/**
 * The same light shades as a hover, group-hover or active-tab state of a bare
 * (non-`dark:`) class: the light page shows them too. A `dark:hover:` pair is
 * the dark half of a pair, so a `:` before the variant does not count. The `.`
 * after `active` stands for the closing bracket: in a JavaScript pattern `[]]`
 * is an empty class, not a bracket.
 */
export const STATE_DARK_TEXT = new RegExp(
  `(?<![:A-Za-z0-9_-])(?:hover|group-hover(?:[/][a-z]+)?|data-[[]state=active.):text-(?:${HUES})-(?:50|100|200|300|400)(?![0-9])`,
  'g',
);

/**
 * Dark-only text written as an arbitrary oklch() literal: lightness 0.56 and above reads
 * on a dark page and falls under 4.5:1 on the light paper. A bare class or a hover or
 * group-hover state counts; a `dark:` prefixed class is the dark half of a pair.
 */
export const DARK_ONLY_OKLCH_TEXT =
  /(?<![:A-Za-z0-9_-])(?:(?:hover|group-hover):)?text-\[oklch\(0?\.(?:5[6-9]|[6-9][0-9])/g;

/**
 * Text dimmed with an opacity modifier: muted at any alpha, ink under 60 percent and
 * primary under 70 percent composite below 4.5:1 on the light paper. Any variant prefix
 * matches (`dark:` and `hover:` included); `text-foreground/70` and `text-primary/70`
 * pass and stay.
 */
export const OPACITY_DIMMED_TEXT =
  /(?<![A-Za-z0-9_-])text-muted-foreground\/[0-9]+|(?<![A-Za-z0-9_-])text-foreground\/(?:[1-5][0-9]|5)(?![0-9])|(?<![A-Za-z0-9_-])text-primary\/(?:[1-6][0-9]|5)(?![0-9])/g;

/**
 * Overlays on drawing surfaces that are dark in both themes (a canvas cleared to a fixed
 * dark colour, tooltips on inline dark backgrounds): their light text is correct there, so
 * it stays on the ratchet until S3 makes the plot surfaces read the theme. Task 14's
 * run-once ink-text codemod (deleted in Task 17) skipped the same list.
 */
export const CANVAS_ISLANDS: readonly string[] = [
  'components/chaos/bifurcation-diagram-renderer.tsx',
  'components/chaos/logistic-map-renderer.tsx',
  'components/chaos/lorenz-3d-renderer.tsx',
  'components/fourier/frequency-spectrum-renderer.tsx',
  'components/fourier/time-domain-renderer.tsx',
];

/** A verdict colour as a utility (any variant prefix) or as a custom property. */
export const VERDICT_USE =
  /(?<![A-Za-z0-9_-])(?:text|bg|border(?:-[trblxyse])?|fill|stroke|ring|outline|decoration|from|via|to|shadow|accent|caret|divide|placeholder)-(?:proved|checked|unverified|refuted)(?:-wash)?(?![A-Za-z0-9_-])|--color-(?:proved|checked|unverified|refuted)(?![A-Za-z0-9_])/g;

export const RATCHET_FILE = path.join(WEB_ROOT, 'test', 'design', 'raw-colour-ratchet.json');

function count(text: string, pattern: RegExp): number {
  return [...text.matchAll(pattern)].length;
}

export function rawColourCount(text: string): number {
  return count(text, PALETTE) + count(text, HEX) + count(text, RGB);
}

export function verdictUses(text: string): number {
  return count(text, VERDICT_USE);
}

export function rawColourCounts(): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const file of sourceFiles(['app', 'components'], ['.ts', '.tsx', '.css'])) {
    const n = rawColourCount(file.text);
    if (n > 0) counts[file.rel] = n;
  }
  return counts;
}

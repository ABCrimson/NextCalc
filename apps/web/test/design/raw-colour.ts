/** Raw-colour and verdict-colour matchers for the P11 and ratchet tests (spec 6.2). */
import path from 'node:path';
import { WEB_ROOT } from './colour-math';
import { sourceFiles } from './scan';

/** Every chromatic and grey palette of the installed `tailwindcss/theme.css` (4.3 adds mauve, olive, mist, taupe). */
const HUES =
  'red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone|mauve|olive|mist|taupe';

/** The directories the colour scans read (ruling 76 adds `lib/`, whose class constants pages render). */
export const SCAN_ROOTS: readonly string[] = ['app', 'components', 'lib'];

export const PALETTE = new RegExp(
  `(?<![A-Za-z0-9_-])(?:text|bg|border(?:-[trblxyse])?|from|via|to|ring|ring-offset|inset-ring|fill|stroke|outline|divide|accent|caret|decoration|placeholder|shadow|inset-shadow|drop-shadow|text-shadow)-(?:${HUES})-[0-9]{2,3}(?![0-9])`,
  'g',
);
export const HEX =
  /(?<![&A-Za-z0-9_])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{4}|[0-9a-fA-F]{3})(?![0-9A-Za-z_-])/g;
export const RGB = /(?<![A-Za-z0-9_-])rgba?[(]/g;
export const HSL = /(?<![A-Za-z0-9_-])(?:hsla?|hwb)[(]/g;
export const OKLCH = /(?<![A-Za-z0-9_-])oklch[(]/g;

/**
 * Dark-only palette text: a light shade (50 to 400) under any variant chain, captured in
 * group 1. A chain that carries `dark:` is the dark half of a pair; the test drops those
 * hits, so a bare shade and a `md:`, `focus:`, `hover:` or `data-[state=open]:` shade count.
 */
export const DARK_ONLY_TEXT = new RegExp(
  `(?<![A-Za-z0-9_-])((?:[a-z0-9-]+(?:-\\[[^\\]]*\\])?(?:/[a-z]+)?:)*)text-(?:${HUES})-(?:50|100|200|300|400)(?![0-9])`,
  'g',
);

/**
 * Dark-only text written as an arbitrary oklch() literal: lightness 0.56 and above (decimal
 * or percent) reads on a dark page and falls under 4.5:1 on the light paper. Like
 * DARK_ONLY_TEXT it captures the variant chain in group 1; the test drops a hit whose chain
 * carries `dark:` (the dark half of a pair), so a bare class and any other variant count.
 */
export const DARK_ONLY_OKLCH_TEXT =
  /(?<![A-Za-z0-9_-])((?:[a-z0-9-]+(?:-\[[^\]]*\])?(?:\/[a-z]+)?:)*)text-\[oklch\((?:0?\.(?:5[6-9]|[6-9][0-9]?)|(?:5[6-9]|[6-9][0-9])(?:\.[0-9]+)?%|1(?:\.0+)?[_ ])/g;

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
  /(?<![A-Za-z0-9_-])(?:text|bg|border(?:-[trblxyse])?|fill|stroke|ring|ring-offset|inset-ring|outline|decoration|from|via|to|shadow|inset-shadow|drop-shadow|text-shadow|accent|caret|divide|placeholder)-(?:proved|checked|unverified|refuted)(?:-wash)?(?![A-Za-z0-9_-])|--color-(?:proved|checked|unverified|refuted)(?![A-Za-z0-9_])/g;

/**
 * A colour utility whose value comes from a template hole: Tailwind compiles it from the full
 * class written elsewhere, so `text-${verdict}` outside the allowlist would paint a verdict colour.
 */
export const DYNAMIC_COLOUR_CLASS =
  /(?<![A-Za-z0-9_-])(?:text|bg|border(?:-[trblxyse])?|fill|stroke|ring|ring-offset|inset-ring|outline|decoration|from|via|to|shadow|inset-shadow|drop-shadow|text-shadow|accent|caret|divide|placeholder)-[$][{]/g;

export const RATCHET_FILE = path.join(WEB_ROOT, 'test', 'design', 'raw-colour-ratchet.json');

function count(text: string, pattern: RegExp): number {
  return [...text.matchAll(pattern)].length;
}

export function rawColourCount(text: string): number {
  return (
    count(text, PALETTE) +
    count(text, HEX) +
    count(text, RGB) +
    count(text, HSL) +
    count(text, OKLCH)
  );
}

export function verdictUses(text: string): number {
  return count(text, VERDICT_USE);
}

export function rawColourCounts(): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const file of sourceFiles(SCAN_ROOTS, ['.ts', '.tsx', '.css'])) {
    const n = rawColourCount(file.text);
    if (n > 0) counts[file.rel] = n;
  }
  return counts;
}

/** Files whose measured count is above the recorded one; a file with no record counts as 0. */
export function risenOrNew(
  measured: Readonly<Record<string, number>>,
  recorded: Readonly<Record<string, number>>,
): string[] {
  return Object.entries(measured)
    .filter(([file, n]) => n > (recorded[file] ?? 0))
    .map(([file, n]) => `${file}: ${n} > ${recorded[file] ?? 0}`);
}

/**
 * The ratchet file to write for an UPDATE_RAW_COLOUR_RATCHET mode, sorted by path, or null to
 * write nothing: `1` writes only when no count rose and no file is new, `rebase` writes the
 * measured counts (after a pattern change), any other value writes nothing.
 */
export function ratchetUpdate(
  mode: string | undefined,
  measured: Readonly<Record<string, number>>,
  recorded: Readonly<Record<string, number>>,
): Record<string, number> | null {
  if (mode !== 'rebase' && (mode !== '1' || risenOrNew(measured, recorded).length > 0)) {
    return null;
  }
  return Object.fromEntries(Object.entries(measured).sort(([a], [b]) => (a < b ? -1 : 1)));
}

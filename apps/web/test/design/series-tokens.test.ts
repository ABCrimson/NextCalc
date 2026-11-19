/**
 * P11's second clause (spec:134) and ruling 98: the series tokens and their Tailwind utilities are used only by
 * plot surfaces and legends (E15).
 */
import { describe, expect, it } from 'vitest';
import { sourceFiles } from './scan';

const SERIES_TOKEN = /--color-series-[1-8]\b/;
const SERIES_UTILITY =
  /\b(?:bg|text|border|stroke|fill|ring|outline|decoration|accent|caret|from|via|to)-series-[1-8]\b/;
const ALLOWED_FILES = new Set([
  'styles/tokens.css',
  'app/globals.css',
  'lib/plot/plot-theme.ts',
  'components/line/views/graph-view.tsx',
]);
const ALLOWED_PREFIXES = ['components/plots/'];
const allowed = (rel: string): boolean =>
  ALLOWED_FILES.has(rel) || ALLOWED_PREFIXES.some((prefix) => rel.startsWith(prefix));

const FILES = sourceFiles(['app', 'components', 'lib', 'styles'], ['.ts', '.tsx', '.css']);

describe('series tokens stay on plot surfaces (P11, ruling 98)', () => {
  it('no other file names a series token or a series utility', () => {
    const offenders = FILES.filter(
      (file) =>
        !allowed(file.rel) && (SERIES_TOKEN.test(file.text) || SERIES_UTILITY.test(file.text)),
    ).map((file) => file.rel);
    expect(offenders).toEqual([]);
  });

  it('sees the token file and the probe helper (the scan is not vacuous)', () => {
    const users = FILES.filter((file) => SERIES_TOKEN.test(file.text)).map((file) => file.rel);
    expect(users).toContain('styles/tokens.css');
    expect(users).toContain('lib/plot/plot-theme.ts');
  });
});

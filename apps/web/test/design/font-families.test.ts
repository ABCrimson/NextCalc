/**
 * Ruling 13 (spec 5.3): text drawn outside the CSS cascade names its face
 * through the loaded next/font objects of styles/fonts.ts, never a hard-coded
 * family. A canvas 2D `font` assignment reads `plexSans.style.fontFamily` or
 * `plexMono.style.fontFamily` in the component that owns the canvas; an SVG or
 * inline `fontFamily` / `font-family` is `inherit` or a `var(--font-*)` token
 * (SVG labels take the font-mono class instead). app/global-error.tsx keeps its
 * system stack: it replaces the root layout, so no next/font class is on its
 * <html>.
 */
import { globSync, readFileSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import { WEB_ROOT } from './colour-math';

const ALLOWED_FILES = new Set(['app/global-error.tsx']);
const SOURCES = globSync('{app,components,lib}/**/*.{ts,tsx}', { cwd: WEB_ROOT })
  .map((file) => file.split(sep).join('/'))
  .filter((file) => !/[.]test[.]tsx?$/.test(file) && !ALLOWED_FILES.has(file))
  .sort();

function hardCodedFamilies(): string[] {
  const offences: string[] = [];
  for (const file of SOURCES) {
    const lines = readFileSync(resolve(WEB_ROOT, file), 'utf8').split('\n');
    for (const [index, line] of lines.entries()) {
      const where = `${file}:${index + 1}`;
      if (/[.]font\s*=[^=]/.test(line) && !line.includes('.style.fontFamily')) offences.push(where);
      const value = /fontFamily\s*[=:]\s*[{]?\s*["'`]([^"'`]*)/.exec(line)?.[1];
      if (value !== undefined && value !== 'inherit' && !value.startsWith('var(--font-')) {
        offences.push(where);
      }
      if (/font-family\s*:/.test(line) && !/font-family\s*:\s*(inherit|var[(]--font-)/.test(line)) {
        offences.push(where);
      }
    }
  }
  return offences;
}

describe('font families outside the cascade (ruling 13)', () => {
  it('scans the web source', () => {
    // 350 non-test .ts/.tsx files under app, components and lib on 2026-11-17.
    expect(SOURCES.length).toBeGreaterThan(300);
  });

  it('names no hard-coded family in canvas, SVG or inline styles', () => {
    expect(hardCodedFamilies()).toEqual([]);
  });
});

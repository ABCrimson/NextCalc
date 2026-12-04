/**
 * Ink & Light typography (spec 5.3): the six next/font faces with their exact
 * options, the CJK class only for its own locale, Inter and JetBrains Mono
 * gone, and the base typography rules of app/globals.css. Where the classes
 * land (<html>, never <body>) is tested beside the layout, in app/[locale]/layout.test.tsx.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { ROOT_LAYOUT } from '@/scripts/root-layout';
import { buildGlobalsCss } from '@/test/design/tailwind-build';
import { fontVariableClasses } from './fonts';

const calls = vi.hoisted(() => new Map<string, unknown>());

vi.mock('next/font/google', () => {
  const loader = (name: string) => (options: unknown) => {
    calls.set(name, options);
    return {
      className: `class-${name}`,
      variable: `variable-${name}`,
      style: { fontFamily: `'${name}'` },
    };
  };
  return {
    IBM_Plex_Sans: loader('IBM_Plex_Sans'),
    IBM_Plex_Mono: loader('IBM_Plex_Mono'),
    Source_Serif_4: loader('Source_Serif_4'),
    STIX_Two_Math: loader('STIX_Two_Math'),
    IBM_Plex_Sans_JP: loader('IBM_Plex_Sans_JP'),
    Noto_Sans_SC: loader('Noto_Sans_SC'),
  };
});

const LATIN = ['latin', 'latin-ext', 'cyrillic', 'cyrillic-ext', 'greek'];
const LATIN_VARIABLES = [
  'variable-IBM_Plex_Sans',
  'variable-IBM_Plex_Mono',
  'variable-Source_Serif_4',
  'variable-STIX_Two_Math',
];

describe('next/font faces (spec 5.3)', () => {
  it('loads each face with the spec options', () => {
    expect(calls.get('IBM_Plex_Sans')).toEqual({
      subsets: LATIN,
      axes: ['wdth'],
      variable: '--font-plex-sans',
      display: 'swap',
    });
    expect(calls.get('IBM_Plex_Mono')).toEqual({
      weight: ['400', '500'],
      subsets: ['latin', 'latin-ext', 'cyrillic'],
      variable: '--font-plex-mono',
      display: 'swap',
    });
    expect(calls.get('Source_Serif_4')).toEqual({
      subsets: LATIN,
      axes: ['opsz'],
      variable: '--font-source-serif',
      display: 'swap',
    });
    expect(calls.get('STIX_Two_Math')).toEqual({
      weight: '400',
      display: 'swap',
      variable: '--font-stix-math',
      adjustFontFallback: false,
    });
    expect(calls.get('IBM_Plex_Sans_JP')).toEqual({
      weight: ['400', '500', '600'],
      preload: false,
      display: 'swap',
      variable: '--font-cjk-ja',
    });
    expect(calls.get('Noto_Sans_SC')).toEqual({
      preload: false,
      display: 'swap',
      variable: '--font-cjk-zh',
    });
  });

  it('adds a CJK class only for its own locale', () => {
    expect(fontVariableClasses('en').split(' ')).toEqual(LATIN_VARIABLES);
    expect(fontVariableClasses('ja').split(' ')).toEqual([
      ...LATIN_VARIABLES,
      'variable-IBM_Plex_Sans_JP',
    ]);
    expect(fontVariableClasses('zh').split(' ')).toEqual([
      ...LATIN_VARIABLES,
      'variable-Noto_Sans_SC',
    ]);
    expect(fontVariableClasses('ru').split(' ')).toEqual(LATIN_VARIABLES);
  });

  it('no longer loads Inter or JetBrains Mono', () => {
    for (const file of [ROOT_LAYOUT, 'styles/fonts.ts']) {
      const source = readFileSync(resolve(import.meta.dirname, '..', file), 'utf8');
      expect(source, file).not.toMatch(/(?<![A-Za-z_])Inter(?![A-Za-z_])/);
      expect(source, file).not.toMatch(/JetBrains/);
    }
  });
});

describe('base typography (spec 5.3 scale)', () => {
  it('balances headings, pretties prose, sets h1 in the serif and maths in the math face', async () => {
    const css = await buildGlobalsCss([]);
    expect(css).toContain('text-wrap: balance');
    expect(css).toContain('text-wrap: pretty');
    expect(css).toContain('font-family: var(--font-math)');
    expect(css).toContain('font-family: var(--font-serif)');
  });

  it('slashes the zero wherever the mono face sets code or numbers', async () => {
    // Tailwind 4.3 reads the --font-mono--font-feature-settings sub-key in preflight's
    // code, kbd, samp, pre rule (through --default-mono-font-feature-settings) and in font-mono.
    const css = await buildGlobalsCss(['font-mono']);
    expect(css).toContain("--font-mono--font-feature-settings: 'zero'");
    expect(css).toContain(
      '--default-mono-font-feature-settings: var(--font-mono--font-feature-settings)',
    );
    expect(css).toMatch(
      /[.]font-mono [{][^}]*font-feature-settings: var[(]--font-mono--font-feature-settings[)]/,
    );
  });
});

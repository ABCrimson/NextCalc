import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readTokensTheme, resolveToken } from '@/test/design/colour-math';
import {
  chipContrast,
  composite,
  contrast,
  luminance,
  luminanceOfEncoded,
  type Oklch,
  parseOklch,
} from '@/test/wcag-contrast';

/**
 * Page-level colour pairs that WCAG 2.2 AA checks in both themes: the Tailwind palette pairs
 * (`text-X-<light> dark:text-X-<dark>`), the inline `light-dark()` inks of the hue badges, and
 * the theme-independent ink inside the fixed-dark canvas frames. Text here is under 18.66px
 * bold, so every text pair needs 4.5:1.
 */

const here = import.meta.dirname;
const read = (file: string) => readFileSync(resolve(here, file), 'utf8');

/** The `--color-*: oklch(…)` declarations of the first `{ … }` block after `opener`. */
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

const palette = declarations(read('../node_modules/tailwindcss/theme.css'), '@theme');
const tokenTheme = readTokensTheme();
/** Page and card surfaces are both `--color-paper` (styles/tokens.css): its light and dark branch. */
const paper = (scheme: 0 | 1): Oklch => resolveToken('--color-paper', scheme, tokenTheme).colour;

/** Upper bound of the dark tinted panels (the former dark card colour); see the dark loop's comment. */
const DARK_PANEL_BOUND: Oklch = [0.2, 0.015, 250];

function get(map: Map<string, Oklch>, name: string): Oklch {
  const value = map.get(name);
  if (!value) throw new Error(`missing --color-${name}`);
  return value;
}

const THEMES = {
  light: { surfaces: [paper(0)] },
  dark: { surfaces: [paper(1), DARK_PANEL_BOUND] },
} as const;

/** Text at `alpha` over `surface`, measured against that surface. */
function translucentTextContrast(text: Oklch, alpha: number, surface: Oklch): number {
  return (
    (Math.max(luminanceOfEncoded(composite(text, alpha, surface)), luminance(surface)) + 0.05) /
    (Math.min(luminanceOfEncoded(composite(text, alpha, surface)), luminance(surface)) + 0.05)
  );
}

const FIXED_FILES = [
  '[locale]/units/page.tsx',
  '[locale]/symbolic/symbolic-page-client.tsx',
  '[locale]/stats/page.tsx',
  '[locale]/ml-algorithms/page.tsx',
  '[locale]/templates/page.tsx',
  '[locale]/fourier/page.tsx',
  '[locale]/pde/page.tsx',
  '[locale]/chaos/page.tsx',
  '[locale]/solver/ode/page.tsx',
  '[locale]/formulas/page.tsx',
  '[locale]/algorithms/zero-knowledge/zero-knowledge-content.tsx',
  '[locale]/problems/number-theory/page.tsx',
  '[locale]/plot/page.tsx',
  '[locale]/forum/page.tsx',
  '[locale]/learn/learn-content.tsx',
  '[locale]/settings/page.tsx',
  '[locale]/forum/[id]/post-detail-client.tsx',
  '[locale]/pde/3d/pde-3d-client.tsx',
  '[locale]/gpu-lab/page.tsx',
  '[locale]/error.tsx',
  '[locale]/forum/new/new-post-client.tsx',
  '[locale]/complex/page.tsx',
  '[locale]/graphs-full/page.tsx',
  '[locale]/profile/profile-client.tsx',
  '[locale]/practice/page.tsx',
] as const;

const HUES =
  'red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose';

describe.each(FIXED_FILES)('%s', (file) => {
  const source = read(file);

  it('sets no light-theme text from a dark-only palette shade', () => {
    const bare = new RegExp(`(?<![\\w:/-])text-(${HUES})-(100|200|300|400)(?![\\w-])`, 'g');
    expect([...source.matchAll(bare)].map((m) => m[0])).toEqual([]);
    // Icon glyphs (`size-N`) answer to the 3:1 non-text rule, so only text-bearing elements count.
    const mid = new RegExp(`(?<!size-\\d+ )(?<![\\w:/-])text-(${HUES})-(500|600)(?![\\w/-])`, 'g');
    expect([...source.matchAll(mid)].map((m) => m[0])).toEqual([]);
  });

  it('builds no Tailwind class name at runtime', () => {
    expect(source).not.toMatch(/(?:bg|border|text|from|to)-\$\{/);
  });

  const pairs = [
    ...new Set(
      [
        ...source.matchAll(
          new RegExp(`text-(${HUES})-(\\d+) dark:text-\\1-(\\d+)(?:/(\\d+))?`, 'g'),
        ),
      ].map((m) => m.slice(1, 5).join(' ')),
    ),
  ];
  const lightFills = [
    ...new Set(
      [...source.matchAll(new RegExp(`(?:from|to|bg)-(${HUES})-100/60`, 'g'))].map(
        (m) => m[1] ?? '',
      ),
    ),
  ];

  if (pairs.length > 0) {
    it.each(pairs)('text pair %s meets 4.5:1 in both themes', (pair) => {
      const [hue, light, dark, alpha] = pair.split(' ');
      const lightInk = get(palette, `${hue}-${light}`);
      for (const surface of THEMES.light.surfaces) {
        expect(contrast(lightInk, surface)).toBeGreaterThanOrEqual(4.5);
        for (const fill of lightFills) {
          expect(
            chipContrast(lightInk, get(palette, `${fill}-100`), 0.6, surface),
          ).toBeGreaterThanOrEqual(4.5);
        }
      }
      const darkInk = get(palette, `${hue}-${dark}`);
      const a = alpha ? Number(alpha) / 100 : 1;
      for (const surface of THEMES.dark.surfaces) {
        expect(translucentTextContrast(darkInk, a, surface)).toBeGreaterThanOrEqual(4.5);
      }
    });
  }
});

describe('templates category chips, buttons and result panels', () => {
  const hues = ['emerald', 'blue', 'orange', 'purple', 'rose'];
  // Category text on bg-X-500/15 (selected chip, Calculate button) over the page or a card.
  it.each(hues)('%s text on its 500/15 fill meets 4.5:1 in both themes', (hue) => {
    for (const surface of THEMES.light.surfaces) {
      expect(
        chipContrast(get(palette, `${hue}-800`), get(palette, `${hue}-500`), 0.15, surface),
      ).toBeGreaterThanOrEqual(4.5);
    }
    for (const surface of THEMES.dark.surfaces) {
      expect(
        chipContrast(get(palette, `${hue}-300`), get(palette, `${hue}-500`), 0.15, surface),
      ).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe('outline badges on a 500/10 or 500/20 fill', () => {
  // fourier header badges (cyan, purple on X-500/10), the ODE WebGPU badge (violet-500/10)
  // and the selected ODE example chip (violet-500/20).
  it.each([
    ['cyan', '700', '400', 0.1],
    ['purple', '700', '400', 0.1],
    ['violet', '800', '300', 0.1],
    ['violet', '800', '300', 0.2],
  ] as const)('%s %s / %s on 500 at %d meets 4.5:1', (hue, light, dark, alpha) => {
    for (const surface of THEMES.light.surfaces) {
      expect(
        chipContrast(get(palette, `${hue}-${light}`), get(palette, `${hue}-500`), alpha, surface),
      ).toBeGreaterThanOrEqual(4.5);
    }
    for (const surface of THEMES.dark.surfaces) {
      expect(
        chipContrast(get(palette, `${hue}-${dark}`), get(palette, `${hue}-500`), alpha, surface),
      ).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe('inline light-dark() hue inks', () => {
  /** `light-dark(<light>, <dark>)` colours with the oklch() tint they sit on and its alpha. */
  const cases: Array<
    [where: string, hue: number, light: Oklch, dark: Oklch, tint: Oklch, alpha: number]
  > = [
    ...[230, 175, 264, 155].map((h): [string, number, Oklch, Oklch, Oklch, number] => [
      'units badge',
      h,
      [0.48, 0.14, h],
      [0.78, 0.18, h],
      [0.65, 0.18, h],
      0.1,
    ]),
    ...[295, 330, 155, 45].map((h): [string, number, Oklch, Oklch, Oklch, number] => [
      'symbolic pill',
      h,
      [0.48, 0.14, h],
      [0.78, 0.18, h],
      [0.65, 0.18, h],
      0.1,
    ]),
    ['symbolic New chip', 45, [0.48, 0.14, 45], [0.78, 0.2, 45], [0.65, 0.22, 45], 0.15],
    // Card badge on its 15% tint, over the card's own tint (6% + 7% hover shimmer).
    ['symbolic card badge', 155, [0.44, 0.13, 155], [0.78, 0.18, 155], [0.65, 0.2, 155], 0.28],
    ...[264, 300, 155, 45].map((h): [string, number, Oklch, Oklch, Oklch, number] => [
      'symbolic card title',
      h,
      [0.48, 0.14, h],
      [0.78, 0.16, h],
      [0.65, 0.2, h],
      0.13,
    ]),
    ...[264, 300, 155, 45].map((h): [string, number, Oklch, Oklch, Oklch, number] => [
      'symbolic card description',
      h,
      [0.45, 0.06, h],
      [0.72, 0.06, h],
      [0.65, 0.2, h],
      0.13,
    ]),
    ...[264, 300, 340].map((h): [string, number, Oklch, Oklch, Oklch, number] => [
      'symbolic example label',
      h,
      [0.48, 0.14, h],
      [0.78, 0.18, h],
      [0.65, 0.18, h],
      0.05,
    ]),
    ['units feature text', 264, [0.4, 0.06, 264], [0.75, 0.08, 264], [0.65, 0.22, 264], 0.12],
    ['units feature title', 264, [0.48, 0.14, 264], [0.78, 0.18, 264], [0.65, 0.22, 264], 0.12],
    ['stats badge', 264, [0.48, 0.14, 264], [0.78, 0.16, 264], [0.65, 0.22, 264], 0.1],
    ['stats badge', 300, [0.48, 0.14, 300], [0.78, 0.16, 300], [0.63, 0.2, 300], 0.1],
    ['stats badge', 155, [0.48, 0.14, 155], [0.78, 0.16, 155], [0.65, 0.18, 155], 0.1],
    ['stats badge', 80, [0.48, 0.14, 80], [0.78, 0.16, 80], [0.78, 0.18, 80], 0.1],
    ['ml about title', 264, [0.48, 0.14, 264], [0.78, 0.18, 264], [0.65, 0.22, 264], 0.12],
    ['ml about text', 264, [0.45, 0.06, 264], [0.75, 0.08, 264], [0.65, 0.22, 264], 0.12],
    ['ml about title', 300, [0.48, 0.14, 300], [0.78, 0.16, 300], [0.65, 0.22, 300], 0.12],
    ['ml about text', 300, [0.45, 0.06, 300], [0.75, 0.08, 300], [0.65, 0.22, 300], 0.12],
    ['ml about title', 155, [0.48, 0.14, 155], [0.78, 0.15, 155], [0.65, 0.22, 155], 0.12],
    ['ml about text', 155, [0.45, 0.06, 155], [0.75, 0.07, 155], [0.65, 0.22, 155], 0.12],
    ['ml about title', 355, [0.48, 0.14, 355], [0.78, 0.16, 355], [0.65, 0.22, 355], 0.12],
    ['ml about text', 355, [0.45, 0.06, 355], [0.75, 0.07, 355], [0.65, 0.22, 355], 0.12],
    ['complex card title', 264, [0.48, 0.14, 264], [0.78, 0.18, 264], [0.65, 0.22, 264], 0.12],
    ['complex card text', 264, [0.45, 0.06, 264], [0.75, 0.08, 264], [0.65, 0.22, 264], 0.12],
    ['complex card title', 300, [0.48, 0.14, 300], [0.78, 0.16, 300], [0.65, 0.22, 300], 0.12],
    ['complex card text', 300, [0.45, 0.06, 300], [0.75, 0.08, 300], [0.65, 0.22, 300], 0.12],
    ['complex card title', 155, [0.48, 0.14, 155], [0.78, 0.15, 155], [0.65, 0.22, 155], 0.12],
    ['complex card text', 155, [0.45, 0.06, 155], [0.75, 0.07, 155], [0.65, 0.22, 155], 0.12],
    ['complex card title', 30, [0.48, 0.14, 30], [0.78, 0.16, 30], [0.65, 0.22, 30], 0.12],
    ['complex card text', 30, [0.45, 0.06, 30], [0.75, 0.07, 30], [0.65, 0.22, 30], 0.12],
    ['complex operator chip', 264, [0.48, 0.14, 264], [0.8, 0.18, 264], [0.65, 0.22, 264], 0.15],
    ['complex tip text', 264, [0.45, 0.06, 264], [0.75, 0.05, 264], [0.65, 0.22, 264], 0.12],
    ['complex tip title', 264, [0.48, 0.14, 264], [0.82, 0.15, 264], [0.65, 0.22, 264], 0.12],
    ['complex example label', 264, [0.48, 0.14, 264], [0.75, 0.18, 264], [0.65, 0.18, 264], 0.12],
    ['complex example result', 264, [0.48, 0.14, 264], [0.82, 0.18, 264], [0.65, 0.18, 264], 0.12],
    ['complex example label', 155, [0.48, 0.14, 155], [0.75, 0.18, 155], [0.65, 0.18, 155], 0.12],
    ['complex example result', 155, [0.48, 0.14, 155], [0.82, 0.18, 155], [0.65, 0.18, 155], 0.12],
    ['complex example label', 30, [0.48, 0.14, 30], [0.75, 0.18, 30], [0.65, 0.18, 30], 0.12],
    ['complex example result', 30, [0.48, 0.14, 30], [0.82, 0.18, 30], [0.65, 0.18, 30], 0.12],
    ['complex example label', 300, [0.48, 0.14, 300], [0.75, 0.18, 300], [0.65, 0.18, 300], 0.12],
    ['complex example result', 300, [0.48, 0.14, 300], [0.82, 0.18, 300], [0.65, 0.18, 300], 0.12],
    ['complex example label', 340, [0.48, 0.14, 340], [0.75, 0.18, 340], [0.65, 0.18, 340], 0.12],
    ['complex example result', 340, [0.48, 0.14, 340], [0.82, 0.18, 340], [0.65, 0.18, 340], 0.12],
    ['practice hero badge', 55, [0.48, 0.14, 55], [0.72, 0.22, 55], [0.72, 0.22, 55], 0.1],
  ];

  it.each(cases)('%s H%d meets 4.5:1 in both themes', (_where, _hue, light, dark, tint, alpha) => {
    for (const surface of THEMES.light.surfaces) {
      expect(chipContrast(light, tint, alpha, surface)).toBeGreaterThanOrEqual(4.5);
    }
    // Dark cards and panels lay a translucent hue tint over paper (oklch(0.17), styles/tokens.css); laid over paper instead of the old oklch(0.16) page it composes no lighter than oklch(0.19), so paper and DARK_PANEL_BOUND (oklch(0.20)) bound every dark surface the text sits on.
    for (const surface of THEMES.dark.surfaces) {
      expect(chipContrast(dark, tint, alpha, surface)).toBeGreaterThanOrEqual(4.5);
    }
  });

  // Plain oklch() colours left: aria-hidden header glyphs, and the stats badge fill colours
  // (the item's `color` feeds background and border; its text goes through light-dark()).
  it.each([
    ['[locale]/units/page.tsx', 3, /^oklch\(0\.75 0\.20 195\)$/],
    ['[locale]/symbolic/symbolic-page-client.tsx', 7, /^oklch\(0\.78 0\.22 295\)$/],
    ['[locale]/ml-algorithms/page.tsx', 8, /^oklch\(0\.75 0\.20 290\)$/],
    ['[locale]/complex/page.tsx', 17, /^oklch\(0\.75 0\.22 264\)$/],
    ['[locale]/stats/page.tsx', 1, /^oklch\(0\.(65|63|78) 0\.(22|20|18) (264|300|155|80)\)$/],
    ['[locale]/practice/page.tsx', 1, /^oklch\(0\.(72|65) 0\.22 (55|264)\)$/],
  ] as const)('%s sets every text colour through light-dark()', (file, count, plain) => {
    const source = read(file);
    const colours = [...source.matchAll(/\bcolor: [`'](.*?)[`']/g)].map((m) => m[1] ?? '');
    const inks = colours.filter((c) => c !== 'transparent');
    expect(inks.filter((c) => c.startsWith('light-dark('))).toHaveLength(count);
    for (const c of inks.filter((c) => !c.startsWith('light-dark('))) expect(c).toMatch(plain);
  });
});

describe('chaos canvas frames', () => {
  /** WCAG luminance of `#rrggbb`. */
  const hex = (value: string): [number, number, number] => [
    Number.parseInt(value.slice(1, 3), 16) / 255,
    Number.parseInt(value.slice(3, 5), 16) / 255,
    Number.parseInt(value.slice(5, 7), 16) / 255,
  ];
  const source = read('[locale]/chaos/page.tsx');

  it('paints every idle placeholder in white/60, never the themed muted-foreground', () => {
    const placeholders = source.match(/h-full flex items-center justify-center [\w/-]+/g) ?? [];
    expect(placeholders).toHaveLength(4);
    for (const p of placeholders) expect(p.endsWith('text-white/60')).toBe(true);
  });

  it.each(['#050912', '#07091a', '#060a18'])('white/60 on %s meets 4.5:1', (frame) => {
    expect(source).toContain(`bg-[${frame}]`);
    const under = hex(frame);
    const ink = under.map((x) => 0.6 + 0.4 * x) as [number, number, number];
    const [hi, lo] = [luminanceOfEncoded(ink), luminanceOfEncoded(under)];
    expect((hi + 0.05) / (lo + 0.05)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('muted text keeps the full muted-foreground token', () => {
  // muted-foreground is 4.5:1 only at full strength (test/design/contrast.test.ts); at /70 over paper it measures 3.20:1 light and 4.32:1 dark (test/wcag-contrast.ts). Decorative icons may still fade it.
  it.each([
    '[locale]/error.tsx',
    '[locale]/forum/page.tsx',
    '[locale]/forum/user/[id]/user-profile-client.tsx',
    '[locale]/forum/[id]/post-detail-client.tsx',
    '[locale]/fourier/page.tsx',
    '[locale]/not-found.tsx',
    '[locale]/settings/page.tsx',
    '[locale]/share/[code]/shared-calculation-view.tsx',
    '[locale]/symbolic/taylor/page.tsx',
    '[locale]/templates/page.tsx',
  ])('%s fades no text element', (file) => {
    const faded = [
      ...read(file).matchAll(
        /<(p|pre|span|div)\s[^>]*?(?<!placeholder:)text-muted-foreground\/\d+/g,
      ),
    ];
    expect(faded.map((m) => m[0])).toEqual([]);
  });
});

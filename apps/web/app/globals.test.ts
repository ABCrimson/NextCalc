import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { compile } from 'tailwindcss';
import { describe, expect, it } from 'vitest';
import { chipContrast, contrast, type Oklch } from '@/test/wcag-contrast';

const css = readFileSync(resolve(import.meta.dirname, 'globals.css'), 'utf8');

/** The body of the first `{ … }` block that follows `opener`, with nested braces balanced. */
function block(opener: string): string {
  const start = css.indexOf(opener);
  if (start < 0) throw new Error(`globals.css has no ${opener}`);
  const open = css.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < css.length; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}' && --depth === 0) return css.slice(open + 1, i);
  }
  throw new Error(`unbalanced block after ${opener}`);
}

/** `--color-*: oklch(L C H)` tokens of a block (alpha-carrying or derived values are skipped). */
function tokens(body: string): Map<string, Oklch> {
  const out = new Map<string, Oklch>();
  const re = /--color-([\w-]+):\s*oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+)\s*\)\s*;/g;
  for (const m of body.matchAll(re)) {
    const l = Number(m[2]) / (m[3] === '%' ? 100 : 1);
    out.set(m[1] ?? '', [l, Number(m[4]), Number(m[5])]);
  }
  return out;
}

const light = tokens(block('@theme {'));
const dark = new Map([...light, ...tokens(block("[data-theme='dark'] {"))]);

function token(theme: Map<string, Oklch>, name: string): Oklch {
  const value = theme.get(name);
  if (!value) throw new Error(`missing --color-${name}`);
  return value;
}

describe('contrast helper', () => {
  it('reproduces the WCAG reference ratios', () => {
    expect(contrast([1, 0, 0], [0, 0, 0])).toBeCloseTo(21, 5);
    expect(contrast([1, 0, 0], [1, 0, 0])).toBeCloseTo(1, 5);
    // #767676 on white is the canonical 4.54:1 grey; its OKLCH lightness is 0.5658.
    expect(contrast([0.5658, 0, 0], [1, 0, 0])).toBeCloseTo(4.54, 1);
  });
});

/** Feature accents: each has a fill/icon token and an `-fg` text token. */
const ACCENTS = ['plot', 'symbolic', 'matrix', 'solver', 'units', 'algorithms', 'complex'] as const;

describe('theme token pairs meet WCAG 2.2 AA', () => {
  // [foreground token, background token, minimum ratio]: 4.5 for text, 3 for focus indicators
  // and non-text accents (WCAG 1.4.11).
  const pairs: Array<[string, string, number]> = [
    ['foreground', 'background', 4.5],
    ['primary-foreground', 'primary', 4.5],
    ['primary', 'background', 4.5],
    ['primary', 'card', 4.5],
    ['ring', 'background', 3],
    ['destructive-foreground', 'destructive', 4.5],
    ['destructive', 'background', 4.5],
    ['destructive', 'card', 4.5],
    ['muted-foreground', 'muted', 4.5],
    ['muted-foreground', 'background', 4.5],
    ['muted-foreground', 'card', 4.5],
    ...['heading-from', 'heading-via', 'heading-to'].flatMap(
      (stop): Array<[string, string, number]> => [
        [stop, 'background', 4.5],
        [stop, 'card', 4.5],
      ],
    ),
    ...ACCENTS.flatMap(
      (accent): Array<[string, string, number]> => [
        [`accent-${accent}-fg`, 'background', 4.5],
        [`accent-${accent}-fg`, 'card', 4.5],
        [`accent-${accent}`, 'background', 3],
        [`accent-${accent}`, 'card', 3],
      ],
    ),
  ];

  for (const [name, theme] of [
    ['light', light],
    ['dark', dark],
  ] as const) {
    it.each(pairs)(`${name}: %s on %s ≥ %d:1`, (fg, bg, min) => {
      expect(contrast(token(theme, fg), token(theme, bg))).toBeGreaterThanOrEqual(min);
    });
  }
});

describe('page badge chips meet WCAG 2.2 AA text contrast', () => {
  // Badge chips paint `text-<accent>-fg` on `bg-<accent>/10` (and `text-primary` on
  // `bg-primary/10`) over the page background or a card.
  const chips: Array<[string, string]> = [
    ...ACCENTS.map((accent): [string, string] => [`accent-${accent}-fg`, `accent-${accent}`]),
    ['primary', 'primary'],
  ];
  for (const [name, theme] of [
    ['light', light],
    ['dark', dark],
  ] as const) {
    for (const surface of ['background', 'card']) {
      it.each(chips)(`${name}: %s on %s/10 over ${surface} ≥ 4.5:1`, (text, fill) => {
        expect(
          chipContrast(token(theme, text), token(theme, fill), 0.1, token(theme, surface)),
        ).toBeGreaterThanOrEqual(4.5);
      });
    }
  }
});

describe('destructive alert panels meet WCAG 2.2 AA', () => {
  // Forum error panels paint their message on `bg-destructive/10` over the page background or a
  // card. `text-destructive` there is only 3.87:1 in the light theme, so the message uses
  // `text-foreground`; the icon and border keep `destructive` (non-text, 3:1 per WCAG 1.4.11).
  for (const [name, theme] of [
    ['light', light],
    ['dark', dark],
  ] as const) {
    for (const surface of ['background', 'card']) {
      it(`${name}: foreground on destructive/10 over ${surface} ≥ 4.5:1`, () => {
        expect(
          chipContrast(
            token(theme, 'foreground'),
            token(theme, 'destructive'),
            0.1,
            token(theme, surface),
          ),
        ).toBeGreaterThanOrEqual(4.5);
      });
      it(`${name}: destructive icon on destructive/10 over ${surface} ≥ 3:1`, () => {
        expect(
          chipContrast(
            token(theme, 'destructive'),
            token(theme, 'destructive'),
            0.1,
            token(theme, surface),
          ),
        ).toBeGreaterThanOrEqual(3);
      });
    }
  }

  it('light: destructive text on destructive/10 is below 4.5:1, which rules it out for the message', () => {
    expect(
      chipContrast(
        token(light, 'destructive'),
        token(light, 'destructive'),
        0.1,
        token(light, 'background'),
      ),
    ).toBeLessThan(4.5);
  });

  it.each([
    '[locale]/forum/page.tsx',
    '[locale]/forum/user/[id]/user-profile-client.tsx',
    '[locale]/forum/[id]/post-detail-client.tsx',
    '[locale]/templates/page.tsx',
  ])('%s sets no destructive-coloured message text on a destructive/10 panel', (file) => {
    const source = readFileSync(resolve(import.meta.dirname, file), 'utf8');
    const panels = source.split('bg-destructive/10').slice(1);
    expect(panels.length).toBeGreaterThan(0);
    for (const panel of panels) {
      const message = /<p className="([^"]*)"/.exec(panel)?.[1] ?? '';
      expect(message.split(' ')).toContain('text-foreground');
      expect(message.split(' ')).not.toContain('text-destructive');
    }
  });

  it.each([
    '[locale]/auth/signin/page.tsx',
    '[locale]/graphs-full/page.tsx',
    '[locale]/problems/[id]/problem-solver-client.tsx',
    '[locale]/worksheet/client-wrapper.tsx',
  ])('%s keeps text-destructive off every destructive/10 panel', (file) => {
    const src = readFileSync(resolve(import.meta.dirname, file), 'utf8');
    const panels = [...src.matchAll(/className="([^"]*)"/g)]
      .map((m) => (m[1] ?? '').split(/\s+/))
      .filter((c) => c.includes('bg-destructive/10'));
    expect(panels.length).toBeGreaterThan(0);
    for (const c of panels) expect(c).not.toContain('text-destructive');
  });
});

describe('color-scheme follows the in-app theme', () => {
  const base = block('@layer base {');

  it('declares a light scheme on :root and a dark scheme on [data-theme=dark]', () => {
    expect(base).toMatch(/:root\s*\{[^}]*color-scheme:\s*light\s*;/);
    expect(base).toMatch(/\[data-theme='dark'\]\s*\{[^}]*color-scheme:\s*dark\s*;/);
  });
});

describe('prefers-reduced-motion', () => {
  it('collapses every CSS animation and transition to a single instant frame', () => {
    const base = block('@layer base {');
    const media = base.slice(base.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(media).toMatch(
      /^@media \(prefers-reduced-motion: reduce\)\s*\{\s*\*,\s*::before,\s*::after\s*\{/,
    );
    for (const decl of [
      /animation-duration:\s*0\.01ms\s*!important/,
      /animation-iteration-count:\s*1\s*!important/,
      /transition-duration:\s*0\.01ms\s*!important/,
      /scroll-behavior:\s*auto\s*!important/,
    ]) {
      expect(media).toMatch(decl);
    }
  });
});

describe('custom utilities are Tailwind v4 @utility rules', () => {
  /** Compile globals.css with the installed Tailwind and build the given class candidates. */
  async function build(candidates: string[]): Promise<string> {
    const compiler = await compile(css, {
      base: import.meta.dirname,
      loadStylesheet: async (id, base) => {
        if (id === 'tailwindcss') {
          const path = resolve(import.meta.dirname, '../node_modules/tailwindcss/index.css');
          return { path, base, content: readFileSync(path, 'utf8') };
        }
        // Third-party stylesheets (KaTeX) are irrelevant to these assertions.
        return { path: id, base, content: '' };
      },
    });
    return compiler.build(candidates);
  }

  it('takes responsive and state variants', async () => {
    const out = await build(['md:glass', 'hover:glass-heavy', 'dark:noise', 'md:scrollbar-none']);
    const md = out.slice(out.indexOf('@media (width >= 48rem)'));
    expect(md).toContain('.md\\:glass {');
    expect(md).toContain('.md\\:scrollbar-none::-webkit-scrollbar {');
    expect(out).toContain('.hover\\:glass-heavy:hover {');
    expect(out).toContain('.dark\\:noise:where([data-theme=dark], [data-theme=dark] *) {');
  });

  it('transition-smooth names its properties and uses motion tokens, never `all`', async () => {
    const out = await build(['transition-smooth']);
    const rule = out.slice(out.indexOf('.transition-smooth'));
    expect(rule).toMatch(/transition-property:[^;]*background-color/);
    expect(rule).not.toMatch(/transition(-property)?:\s*all\b/);
    expect(rule).toMatch(/transition-timing-function:\s*var\(--ease-in-out\)/);
    expect(rule).toMatch(/transition-duration:\s*var\(--duration-smooth\)/);
    expect(out).toMatch(/--duration-smooth:\s*300ms/);
    expect(out).toMatch(/--ease-in-out:\s*cubic-bezier\(0\.4, 0, 0\.2, 1\)/);
  });

  it('heading-gradient clips the theme heading gradient to the text', async () => {
    const out = await build(['heading-gradient', 'md:heading-gradient']);
    const rule = out.slice(out.indexOf('.heading-gradient {'));
    expect(rule).toMatch(
      /background-image:\s*linear-gradient\(\s*to right in oklab,\s*var\(--color-heading-from\),\s*var\(--color-heading-via\),\s*var\(--color-heading-to\)\s*\)/,
    );
    expect(rule).toMatch(/background-clip:\s*text/);
    expect(rule).toMatch(/color:\s*transparent/);
    expect(out).toContain('.md\\:heading-gradient {');
  });

  it('every feature accent yields text and fill utilities', async () => {
    const out = await build(ACCENTS.flatMap((a) => [`text-accent-${a}-fg`, `bg-accent-${a}`]));
    for (const accent of ACCENTS) {
      expect(out).toMatch(
        new RegExp(
          `\\.text-accent-${accent}-fg \\{\\s*color: var\\(--color-accent-${accent}-fg\\)`,
        ),
      );
      expect(out).toMatch(
        new RegExp(
          `\\.bg-accent-${accent} \\{\\s*background-color: var\\(--color-accent-${accent}\\)`,
        ),
      );
    }
  });
});

describe('heading and accent tokens are defined in both themes', () => {
  const lightBlock = tokens(block('@theme {'));
  const darkBlock = tokens(block("[data-theme='dark'] {"));
  const names = [
    'heading-from',
    'heading-via',
    'heading-to',
    ...ACCENTS.flatMap((a) => [`accent-${a}`, `accent-${a}-fg`]),
  ];

  it.each(names)('--color-%s has a light value and a dark override', (name) => {
    expect(lightBlock.has(name)).toBe(true);
    expect(darkBlock.has(name)).toBe(true);
  });
});

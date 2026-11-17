import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { compile } from 'tailwindcss';
import { describe, expect, it } from 'vitest';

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

type Oklch = readonly [l: number, c: number, h: number];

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

// ── OKLCH → sRGB (CSS Color 4: OKLab matrices and the sRGB gamut-mapping algorithm) ──

type Vec3 = [number, number, number];

function oklabToLinearSrgb([l, a, b]: Vec3): Vec3 {
  const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
    -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
    -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_,
  ];
}

function linearSrgbToOklab([r, g, b]: Vec3): Vec3 {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

const toLab = ([l, c, h]: Oklch): Vec3 => {
  const rad = (h * Math.PI) / 180;
  return [l, c * Math.cos(rad), c * Math.sin(rad)];
};
const inGamut = (v: Vec3) => v.every((x) => x >= -1e-6 && x <= 1 + 1e-6);
const clip = (v: Vec3): Vec3 => v.map((x) => Math.min(1, Math.max(0, x))) as Vec3;
const deltaEOK = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** CSS Color 4 §13.2 gamut mapping (binary search on OKLCH chroma, JND 0.02). */
function toLinearSrgb(color: Oklch): Vec3 {
  const [l, c, h] = color;
  if (l >= 1) return [1, 1, 1];
  if (l <= 0) return [0, 0, 0];
  const direct = oklabToLinearSrgb(toLab(color));
  if (inGamut(direct)) return direct;
  const JND = 0.02;
  const first = clip(direct);
  if (deltaEOK(linearSrgbToOklab(first), toLab(color)) < JND) return first;
  let min = 0;
  let max = c;
  let minInGamut = true;
  while (max - min > 1e-4) {
    const chroma = (min + max) / 2;
    const candidate = oklabToLinearSrgb(toLab([l, chroma, h]));
    if (minInGamut && inGamut(candidate)) {
      min = chroma;
      continue;
    }
    const clipped = clip(candidate);
    const e = deltaEOK(linearSrgbToOklab(clipped), toLab([l, chroma, h]));
    if (e < JND) {
      if (JND - e < 1e-4) return clipped;
      minInGamut = false;
      min = chroma;
    } else {
      max = chroma;
    }
  }
  return clip(oklabToLinearSrgb(toLab([l, min, h])));
}

/** WCAG 2.2 relative luminance of the 8-bit-encoded sRGB colour. */
function luminance(color: Oklch): number {
  const encode = (x: number) => (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);
  const decode = (x: number) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
  const [r, g, b] = toLinearSrgb(color).map((x) => decode(Math.round(encode(x) * 255) / 255));
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
}

function contrast(a: Oklch, b: Oklch): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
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

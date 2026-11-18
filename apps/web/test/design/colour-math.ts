/**
 * Colour maths for the Ink & Light design tests (spec 5.2): OKLCH to OKLab to
 * linear sRGB (clipped) to gamma-encoded sRGB to WCAG relative luminance; the
 * browser's alpha blend in gamma-encoded sRGB; OKLab distance; the Machado,
 * Oliveira and Fernandes (2009) colour-vision-deficiency matrices at severity 1
 * on linear sRGB; and a reader for the `@theme` block of `styles/tokens.css`.
 * Pure functions, no DOM.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';

export type Scheme = 0 | 1;
export const SCHEMES: readonly Scheme[] = [0, 1];
export const SCHEME_NAME = ['light', 'dark'] as const;
export type Oklch = readonly [number, number, number];
export type Rgb = readonly [number, number, number];
export interface Paint {
  readonly colour: Oklch;
  readonly alpha: number;
}

export const WEB_ROOT = path.resolve(import.meta.dirname, '../..');
export const TOKENS_FILE = path.join(WEB_ROOT, 'styles', 'tokens.css');

export function stripComments(css: string): string {
  let out = '';
  let i = 0;
  while (i < css.length) {
    const start = css.indexOf('/*', i);
    if (start === -1) {
      out += css.slice(i);
      break;
    }
    out += css.slice(i, start);
    const end = css.indexOf('*/', start + 2);
    i = end === -1 ? css.length : end + 2;
  }
  return out;
}

function matchingBrace(text: string, open: number): number {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === '{') depth++;
    else if (text[i] === '}') {
      depth--;
      if (depth === 0) return i;
    }
  }
  throw new Error('unbalanced braces');
}

/** Splits on `separator` outside parentheses; trims the parts and drops a trailing empty one. */
export function splitTopLevel(text: string, separator: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (const ch of text) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === separator && depth === 0) {
      parts.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim() !== '') parts.push(current.trim());
  return parts;
}

/** The declarations of the first `@theme` block, in source order. */
export function readTheme(css: string): Map<string, string> {
  const text = stripComments(css);
  const at = text.indexOf('@theme');
  if (at === -1) throw new Error('no @theme block');
  const open = text.indexOf('{', at);
  const close = matchingBrace(text, open);
  const theme = new Map<string, string>();
  for (const declaration of splitTopLevel(text.slice(open + 1, close), ';')) {
    const colon = declaration.indexOf(':');
    if (colon > 0)
      theme.set(declaration.slice(0, colon).trim(), declaration.slice(colon + 1).trim());
  }
  return theme;
}

export function readTokensTheme(): Map<string, string> {
  return readTheme(readFileSync(TOKENS_FILE, 'utf8'));
}

function inner(value: string): string {
  return value.slice(value.indexOf('(') + 1, value.lastIndexOf(')'));
}

/** `color-mix(in oklch, a w%, b)` for two opaque colours; the hue takes the shorter arc. */
function mixOklch(a: Oklch, weightA: number, b: Oklch): Oklch {
  let hueA = a[2];
  let hueB = b[2];
  if (a[1] === 0) hueA = hueB;
  if (b[1] === 0) hueB = hueA;
  let delta = hueB - hueA;
  if (delta > 180) delta -= 360;
  if (delta < -180) delta += 360;
  const weightB = 1 - weightA;
  return [a[0] * weightA + b[0] * weightB, a[1] * weightA + b[1] * weightB, hueA + delta * weightB];
}

export function resolvePaint(
  value: string,
  scheme: Scheme,
  theme: ReadonlyMap<string, string>,
): Paint {
  const v = value.trim();
  if (v.startsWith('var(')) return resolveToken(inner(v).trim(), scheme, theme);
  if (v.startsWith('light-dark(')) {
    const branch = splitTopLevel(inner(v), ',')[scheme];
    if (branch === undefined) throw new Error(`light-dark without two branches: ${v}`);
    return resolvePaint(branch, scheme, theme);
  }
  if (v.startsWith('oklch(')) {
    const [l, c, h] = inner(v)
      .split(' ')
      .filter((part) => part !== '')
      .map(Number);
    if (l === undefined || c === undefined || h === undefined) throw new Error(`bad oklch: ${v}`);
    return { colour: [l, c, h], alpha: 1 };
  }
  if (v.startsWith('color-mix(')) {
    const [space, first, second] = splitTopLevel(inner(v), ',');
    if (space !== 'in oklch' || first === undefined || second === undefined) {
      throw new Error(`unsupported color-mix: ${v}`);
    }
    const cut = first.lastIndexOf(' ');
    const weight = Number.parseFloat(first.slice(cut + 1)) / 100;
    const a = resolvePaint(first.slice(0, cut), scheme, theme);
    if (second === 'transparent') return { colour: a.colour, alpha: a.alpha * weight };
    const b = resolvePaint(second, scheme, theme);
    return { colour: mixOklch(a.colour, weight, b.colour), alpha: 1 };
  }
  throw new Error(`unsupported colour value: ${v}`);
}

export function resolveToken(
  name: string,
  scheme: Scheme,
  theme: ReadonlyMap<string, string>,
): Paint {
  const value = theme.get(name);
  if (value === undefined) throw new Error(`unknown token ${name}`);
  return resolvePaint(value, scheme, theme);
}

function oklchToLinear([l, c, h]: Oklch): Rgb {
  const rad = (h * Math.PI) / 180;
  const a = c * Math.cos(rad);
  const b = c * Math.sin(rad);
  const lc = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const mc = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const sc = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * lc - 3.3077115913 * mc + 0.2309699292 * sc,
    -1.2684380046 * lc + 2.6097574011 * mc - 0.3413193965 * sc,
    -0.0041960863 * lc - 0.7034186147 * mc + 1.707614701 * sc,
  ];
}

const clip = (c: number): number => Math.min(1, Math.max(0, c));
const encode = (c: number): number => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
const decode = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

export function clippedLinear(colour: Oklch): Rgb {
  const [r, g, b] = oklchToLinear(colour);
  return [clip(r), clip(g), clip(b)];
}

export function toGamma(colour: Oklch): Rgb {
  const [r, g, b] = clippedLinear(colour);
  return [encode(r), encode(g), encode(b)];
}

/**
 * The browser's composite: an alpha blend in gamma-encoded sRGB. `encode` defaults to the
 * clipped colour of spec 5.2; pass `encoded` from test/wcag-contrast.ts for the gamut-mapped,
 * 8-bit value the browser paints.
 */
export function paintOver(paint: Paint, under: Rgb, encode: (colour: Oklch) => Rgb = toGamma): Rgb {
  const top = encode(paint.colour);
  const a = paint.alpha;
  return [
    a * top[0] + (1 - a) * under[0],
    a * top[1] + (1 - a) * under[1],
    a * top[2] + (1 - a) * under[2],
  ];
}

function luminance([r, g, b]: Rgb): number {
  return 0.2126 * decode(r) + 0.7152 * decode(g) + 0.0722 * decode(b);
}

export function contrastRatio(a: Rgb, b: Rgb): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

export function linearToOklab([r, g, b]: Rgb): Rgb {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

export function deltaEOk(a: Rgb, b: Rgb): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

/** Machado, Oliveira and Fernandes (2009), severity 1.0, applied to linear sRGB. */
export const MACHADO: Record<
  'protanopia' | 'deuteranopia' | 'tritanopia',
  readonly [Rgb, Rgb, Rgb]
> = {
  protanopia: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deuteranopia: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  tritanopia: [
    [1.255528, -0.076749, -0.178779],
    [-0.078411, 0.930809, 0.147602],
    [0.004733, 0.691367, 0.3039],
  ],
};

export function simulate(matrix: readonly [Rgb, Rgb, Rgb], [r, g, b]: Rgb): Rgb {
  const row = (m: Rgb): number => clip(m[0] * r + m[1] * g + m[2] * b);
  return [row(matrix[0]), row(matrix[1]), row(matrix[2])];
}

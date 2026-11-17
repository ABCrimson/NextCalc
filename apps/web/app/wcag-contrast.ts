/**
 * WCAG 2.2 contrast arithmetic for OKLCH colours, as the browser paints them: CSS Color 4 OKLab
 * matrices, the CSS Color 4 sRGB gamut-mapping algorithm, 8-bit sRGB encoding, and alpha
 * compositing in gamma-encoded sRGB. The colour-contrast tests share it.
 */

export type Oklch = readonly [l: number, c: number, h: number];

type Vec3 = [number, number, number];

/**
 * Parses `oklch(L C H)`, with L as a number or a percentage and H as a number or `none`
 * (an achromatic colour, read as 0); any `/ alpha` part is ignored.
 */
export function parseOklch(value: string): Oklch {
  const m = /oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+|none)/.exec(value);
  if (!m) throw new Error(`not an oklch() colour: ${value}`);
  return [
    Number(m[1]) / (m[2] === '%' ? 100 : 1),
    Number(m[3]),
    m[4] === 'none' ? 0 : Number(m[4]),
  ];
}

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
const clip = ([r, g, b]: Vec3): Vec3 => [
  Math.min(1, Math.max(0, r)),
  Math.min(1, Math.max(0, g)),
  Math.min(1, Math.max(0, b)),
];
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

const encode = (x: number) => (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);
const decode = (x: number) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
const to8bit = (x: number) => Math.round(encode(x) * 255) / 255;

/** 8-bit gamma-encoded sRGB of a colour, as the browser paints it. */
export function encoded(color: Oklch): Vec3 {
  const [r, g, b] = toLinearSrgb(color);
  return [to8bit(r), to8bit(g), to8bit(b)];
}

/** WCAG 2.2 relative luminance of a gamma-encoded sRGB triple. */
export function luminanceOfEncoded([r, g, b]: Vec3): number {
  return 0.2126 * decode(r) + 0.7152 * decode(g) + 0.0722 * decode(b);
}

/** WCAG 2.2 relative luminance of the 8-bit-encoded sRGB colour. */
export function luminance(color: Oklch): number {
  return luminanceOfEncoded(encoded(color));
}

function ratio(a: number, b: number): number {
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/** WCAG 2.2 contrast ratio of two opaque colours. */
export function contrast(a: Oklch, b: Oklch): number {
  return ratio(luminance(a), luminance(b));
}

/** `fill` at `alpha` composited over `surface` in gamma-encoded sRGB, as the browser blends. */
export function composite(fill: Oklch, alpha: number, surface: Oklch): Vec3 {
  const top = encoded(fill);
  const under = encoded(surface);
  return [
    alpha * top[0] + (1 - alpha) * under[0],
    alpha * top[1] + (1 - alpha) * under[1],
    alpha * top[2] + (1 - alpha) * under[2],
  ];
}

/**
 * Contrast of `text` on a chip filled with `fill` at `alpha` over `surface`: the browser
 * composites the translucent fill over the surface in gamma-encoded sRGB.
 */
export function chipContrast(text: Oklch, fill: Oklch, alpha: number, surface: Oklch): number {
  return ratio(luminance(text), luminanceOfEncoded(composite(fill, alpha, surface)));
}

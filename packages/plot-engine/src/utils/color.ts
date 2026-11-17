/**
 * Color utilities for parsing and converting colors.
 *
 * {@link parseColor} understands the CSS Color 4 syntaxes a theme hands the
 * GPU renderers: hex (`#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`), `rgb()` /
 * `rgba()`, `hsl()` / `hsla()`, `hwb()`, `oklab()`, `oklch()`,
 * `color(srgb …)`, `color(srgb-linear …)`, `transparent` and all 148 named
 * colours, in both the legacy comma syntax and the modern space syntax with
 * a `/ alpha`. Anything else (`lab()`, `color(display-p3 …)`, `color-mix()`)
 * is resolved by the platform through a 1×1 `OffscreenCanvas` when one
 * exists. Results are memoised per string. A colour nothing can resolve
 * logs one warning and yields the fallback, so a bad style never throws
 * inside a render frame.
 *
 * @module utils/color
 */

import type { Color } from '../types/index';

export interface RGBA {
  r: number;
  g: number;
  b: number;
  a: number;
}

/** Colour returned for an unresolvable string when the caller gives none. */
const DEFAULT_FALLBACK: RGBA = { r: 0.5, g: 0.5, b: 0.5, a: 1 };

/** Bound on memoised strings; the memo is cleared when it fills. */
const MEMO_LIMIT = 512;

/** Normalised colour string → resolved colour, or `null` when unresolvable. */
const memo = new Map<string, RGBA | null>();

/** Unresolvable strings already reported, so each warns once. */
const warned = new Set<string>();

/**
 * Parses a color value to RGBA components (0–1, sRGB, straight alpha).
 *
 * Never throws: a string that cannot be resolved logs a warning once and
 * returns `fallback`.
 *
 * @param color Color in any syntax listed in the module doc, or an `{r, g, b, a?}` object (0–255 channels)
 * @param fallback Colour to use when `color` cannot be resolved
 * @returns RGBA color components (0-1 range)
 */
export function parseColor(color: Color, fallback: RGBA = DEFAULT_FALLBACK): RGBA {
  if (typeof color !== 'string') {
    return {
      r: color.r / 255,
      g: color.g / 255,
      b: color.b / 255,
      a: color.a ?? 1,
    };
  }

  const key = color.trim().toLowerCase();
  let resolved = memo.get(key);
  if (resolved === undefined) {
    resolved = parseColorString(key) ?? resolveWithCanvas(key);
    if (memo.size >= MEMO_LIMIT) memo.clear();
    memo.set(key, resolved);
  }

  if (resolved === null) {
    if (!warned.has(key)) {
      warned.add(key);
      console.warn(`[plot-engine] Unrecognised colour "${color}"; using the fallback colour.`);
    }
    return { ...fallback };
  }
  return { ...resolved };
}

/** Parses a normalised (trimmed, lower-case) colour string, or returns `null`. */
function parseColorString(color: string): RGBA | null {
  if (color.startsWith('#')) return parseHexDigits(color.slice(1));
  if (color === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };

  const named = NAMED_COLORS.get(color);
  if (named !== undefined) return parseHexDigits(named);

  const fn = /^([a-z-]+)\((.*)\)$/s.exec(color);
  if (!fn) return null;
  const args = splitArguments(fn[2]!);
  if (!args) return null;
  return parseColorFunction(fn[1]!, args.channels, args.alpha);
}

/** Parses the digits of a hex colour (`rgb`, `rgba`, `rrggbb` or `rrggbbaa`). */
function parseHexDigits(hex: string): RGBA | null {
  if (!/^[0-9a-f]+$/.test(hex)) return null;
  let pairs: string[];
  if (hex.length === 3 || hex.length === 4) {
    pairs = [...hex].map((d) => d + d);
  } else if (hex.length === 6 || hex.length === 8) {
    pairs = hex.match(/../g) ?? [];
  } else {
    return null;
  }
  const [r = '00', g = '00', b = '00', a = 'ff'] = pairs;
  return {
    r: Number.parseInt(r, 16) / 255,
    g: Number.parseInt(g, 16) / 255,
    b: Number.parseInt(b, 16) / 255,
    a: Number.parseInt(a, 16) / 255,
  };
}

/**
 * Splits functional-notation arguments into channel tokens and an optional
 * alpha token. Accepts the legacy comma syntax (`1, 2, 3, 0.5`) and the
 * modern space syntax (`1 2 3 / 0.5`).
 */
function splitArguments(body: string): { channels: string[]; alpha: string | undefined } | null {
  if (body.includes(',')) {
    const parts = body.split(',').map((s) => s.trim());
    if (parts.length < 3 || parts.length > 4 || parts.some((p) => p === '')) return null;
    return { channels: parts.slice(0, 3), alpha: parts[3] };
  }
  const [main = '', alpha, ...rest] = body.split('/').map((s) => s.trim());
  if (rest.length > 0 || alpha === '') return null;
  return { channels: main.split(/\s+/).filter(Boolean), alpha };
}

/** A numeric CSS token: a plain number, a percentage, or an angle. */
interface Token {
  value: number;
  unit: '' | '%' | 'deg' | 'rad' | 'grad' | 'turn';
}

function parseToken(token: string): Token | null {
  if (token === 'none') return { value: 0, unit: '' };
  const match = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(%|deg|rad|grad|turn)?$/.exec(token);
  if (!match) return null;
  return { value: Number(match[1]), unit: (match[2] ?? '') as Token['unit'] };
}

/** Resolves a number or a percentage, where 100% corresponds to `percentScale`. */
function numberOrPercent(token: Token, percentScale: number): number | null {
  if (token.unit === '') return token.value;
  if (token.unit === '%') return (token.value / 100) * percentScale;
  return null;
}

/** Resolves a hue token to degrees. */
function hueDegrees(token: Token): number | null {
  switch (token.unit) {
    case '':
    case 'deg':
      return token.value;
    case 'rad':
      return (token.value * 180) / Math.PI;
    case 'grad':
      return token.value * 0.9;
    case 'turn':
      return token.value * 360;
    default:
      return null;
  }
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

type Triple = [number, number, number];

/** Resolves three tokens with the same number-or-percent scale, or `null`. */
function scaledTriple(tokens: Token[], scale: number): Triple | null {
  const values = tokens.map((t) => numberOrPercent(t, scale));
  return values.every((v) => v !== null) ? (values as Triple) : null;
}

/** Converts the channels of one colour function to gamma-encoded sRGB, or `null`. */
function functionToSrgb(space: string, [t0, t1, t2]: [Token, Token, Token]): Triple | null {
  switch (space) {
    case 'rgb':
    case 'rgba': {
      const rgb = scaledTriple([t0, t1, t2], 255);
      return rgb && [rgb[0] / 255, rgb[1] / 255, rgb[2] / 255];
    }
    case 'hsl':
    case 'hsla': {
      const h = hueDegrees(t0);
      const s = numberOrPercent(t1, 100);
      const l = numberOrPercent(t2, 100);
      return h === null || s === null || l === null ? null : hslToSrgb(h, s / 100, l / 100);
    }
    case 'hwb': {
      const h = hueDegrees(t0);
      const w = numberOrPercent(t1, 100);
      const b = numberOrPercent(t2, 100);
      return h === null || w === null || b === null ? null : hwbToSrgb(h, w / 100, b / 100);
    }
    case 'oklab': {
      const L = numberOrPercent(t0, 1);
      const a = numberOrPercent(t1, 0.4);
      const b = numberOrPercent(t2, 0.4);
      return L === null || a === null || b === null ? null : oklabToSrgb(L, a, b);
    }
    case 'oklch': {
      const L = numberOrPercent(t0, 1);
      const C = numberOrPercent(t1, 0.4);
      const h = hueDegrees(t2);
      if (L === null || C === null || h === null) return null;
      const hr = (h * Math.PI) / 180;
      return oklabToSrgb(L, C * Math.cos(hr), C * Math.sin(hr));
    }
    case 'color(srgb':
      return scaledTriple([t0, t1, t2], 1);
    case 'color(srgb-linear': {
      const linear = scaledTriple([t0, t1, t2], 1);
      return (
        linear && [
          linearToSrgbChannel(linear[0]),
          linearToSrgbChannel(linear[1]),
          linearToSrgbChannel(linear[2]),
        ]
      );
    }
    default:
      return null;
  }
}

/** Evaluates a colour function (`rgb`, `hsl`, `hwb`, `oklab`, `oklch`, `color`). */
function parseColorFunction(name: string, channels: string[], rawAlpha?: string): RGBA | null {
  // color(<space> c1 c2 c3) — the first token names the colour space
  const space = name === 'color' ? `color(${channels[0] ?? ''}` : name;
  const channelTokens = name === 'color' ? channels.slice(1) : channels;
  if (channelTokens.length !== 3) return null;
  const tokens = channelTokens.map(parseToken);
  if (!tokens.every((t) => t !== null)) return null;

  let alpha = 1;
  if (rawAlpha !== undefined) {
    const token = parseToken(rawAlpha);
    const value = token && numberOrPercent(token, 1);
    if (value === null) return null;
    alpha = clamp01(value);
  }

  const rgb = functionToSrgb(space, tokens as [Token, Token, Token]);
  if (!rgb?.every(Number.isFinite)) return null;
  // Out-of-gamut results (oklch chroma beyond sRGB) are clipped per channel
  return { r: clamp01(rgb[0]), g: clamp01(rgb[1]), b: clamp01(rgb[2]), a: alpha };
}

/** CSS Color 4 `hslToRgb`, with `s` and `l` in 0–1. */
function hslToSrgb(hue: number, s: number, l: number): Triple {
  const h = ((hue % 360) + 360) % 360;
  const sat = clamp01(s);
  const light = clamp01(l);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const a = sat * Math.min(light, 1 - light);
    return light - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [f(0), f(8), f(4)];
}

/** CSS Color 4 `hwbToRgb`, with whiteness and blackness in 0–1. */
function hwbToSrgb(hue: number, white: number, black: number): Triple {
  const w = clamp01(white);
  const b = clamp01(black);
  if (w + b >= 1) {
    const gray = w / (w + b);
    return [gray, gray, gray];
  }
  const [r, g, bl] = hslToSrgb(hue, 1, 0.5);
  return [r * (1 - w - b) + w, g * (1 - w - b) + w, bl * (1 - w - b) + w];
}

/** sRGB transfer function (linear-light → gamma-encoded), sign-preserving. */
function linearToSrgbChannel(c: number): number {
  const abs = Math.abs(c);
  const encoded = abs <= 0.0031308 ? 12.92 * abs : 1.055 * abs ** (1 / 2.4) - 0.055;
  return Math.sign(c) * encoded;
}

/** OKLab → gamma-encoded sRGB (Ottosson 2020, the matrices CSS Color 4 uses). */
function oklabToSrgb(L: number, a: number, b: number): Triple {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    linearToSrgbChannel(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    linearToSrgbChannel(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    linearToSrgbChannel(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}

/** 2D context of a 1×1 canvas that resolves syntaxes only the platform parses. */
let probe: OffscreenCanvasRenderingContext2D | null = null;

/**
 * Resolves a colour through the platform's CSS parser: assigns it as the fill
 * style of a 1×1 `OffscreenCanvas` and reads the painted pixel back. Returns
 * `null` where no `OffscreenCanvas` exists or the platform rejects the string.
 */
function resolveWithCanvas(color: string): RGBA | null {
  if (!probe && typeof OffscreenCanvas === 'function') {
    probe = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
  }
  if (!probe) return null;

  // An invalid fill style is ignored and the previous one kept, so a string is
  // valid only when it yields the same style after either sentinel.
  probe.fillStyle = '#000000';
  probe.fillStyle = color;
  const afterBlack = probe.fillStyle;
  probe.fillStyle = '#ffffff';
  probe.fillStyle = color;
  if (probe.fillStyle !== afterBlack) return null;

  probe.clearRect(0, 0, 1, 1);
  probe.fillRect(0, 0, 1, 1);
  const [r = 0, g = 0, b = 0, a = 0] = probe.getImageData(0, 0, 1, 1).data;
  return { r: r / 255, g: g / 255, b: b / 255, a: a / 255 };
}

/** The 148 CSS named colours (CSS Color 4), as `name:rrggbb` pairs. */
const NAMED_COLORS = new Map(
  `
  aliceblue:f0f8ff antiquewhite:faebd7 aqua:00ffff aquamarine:7fffd4 azure:f0ffff beige:f5f5dc
  bisque:ffe4c4 black:000000 blanchedalmond:ffebcd blue:0000ff blueviolet:8a2be2 brown:a52a2a
  burlywood:deb887 cadetblue:5f9ea0 chartreuse:7fff00 chocolate:d2691e coral:ff7f50
  cornflowerblue:6495ed cornsilk:fff8dc crimson:dc143c cyan:00ffff darkblue:00008b
  darkcyan:008b8b darkgoldenrod:b8860b darkgray:a9a9a9 darkgreen:006400 darkgrey:a9a9a9
  darkkhaki:bdb76b darkmagenta:8b008b darkolivegreen:556b2f darkorange:ff8c00 darkorchid:9932cc
  darkred:8b0000 darksalmon:e9967a darkseagreen:8fbc8f darkslateblue:483d8b
  darkslategray:2f4f4f darkslategrey:2f4f4f darkturquoise:00ced1 darkviolet:9400d3
  deeppink:ff1493 deepskyblue:00bfff dimgray:696969 dimgrey:696969 dodgerblue:1e90ff
  firebrick:b22222 floralwhite:fffaf0 forestgreen:228b22 fuchsia:ff00ff gainsboro:dcdcdc
  ghostwhite:f8f8ff gold:ffd700 goldenrod:daa520 gray:808080 green:008000 greenyellow:adff2f
  grey:808080 honeydew:f0fff0 hotpink:ff69b4 indianred:cd5c5c indigo:4b0082 ivory:fffff0
  khaki:f0e68c lavender:e6e6fa lavenderblush:fff0f5 lawngreen:7cfc00 lemonchiffon:fffacd
  lightblue:add8e6 lightcoral:f08080 lightcyan:e0ffff lightgoldenrodyellow:fafad2
  lightgray:d3d3d3 lightgreen:90ee90 lightgrey:d3d3d3 lightpink:ffb6c1 lightsalmon:ffa07a
  lightseagreen:20b2aa lightskyblue:87cefa lightslategray:778899 lightslategrey:778899
  lightsteelblue:b0c4de lightyellow:ffffe0 lime:00ff00 limegreen:32cd32 linen:faf0e6
  magenta:ff00ff maroon:800000 mediumaquamarine:66cdaa mediumblue:0000cd mediumorchid:ba55d3
  mediumpurple:9370db mediumseagreen:3cb371 mediumslateblue:7b68ee mediumspringgreen:00fa9a
  mediumturquoise:48d1cc mediumvioletred:c71585 midnightblue:191970 mintcream:f5fffa
  mistyrose:ffe4e1 moccasin:ffe4b5 navajowhite:ffdead navy:000080 oldlace:fdf5e6 olive:808000
  olivedrab:6b8e23 orange:ffa500 orangered:ff4500 orchid:da70d6 palegoldenrod:eee8aa
  palegreen:98fb98 paleturquoise:afeeee palevioletred:db7093 papayawhip:ffefd5 peachpuff:ffdab9
  peru:cd853f pink:ffc0cb plum:dda0dd powderblue:b0e0e6 purple:800080 rebeccapurple:663399
  red:ff0000 rosybrown:bc8f8f royalblue:4169e1 saddlebrown:8b4513 salmon:fa8072
  sandybrown:f4a460 seagreen:2e8b57 seashell:fff5ee sienna:a0522d silver:c0c0c0 skyblue:87ceeb
  slateblue:6a5acd slategray:708090 slategrey:708090 snow:fffafa springgreen:00ff7f
  steelblue:4682b4 tan:d2b48c teal:008080 thistle:d8bfd8 tomato:ff6347 turquoise:40e0d0
  violet:ee82ee wheat:f5deb3 white:ffffff whitesmoke:f5f5f5 yellow:ffff00 yellowgreen:9acd32
`
    .trim()
    .split(/\s+/)
    .map((entry) => entry.split(':') as [string, string]),
);

/**
 * Converts Color (string or object) to CSS color string
 */
export function colorToString(color: Color): string {
  if (typeof color === 'string') {
    return color;
  }
  return rgbaToString(parseColor(color));
}

/**
 * Converts RGBA to CSS color string
 */
export function rgbaToString(color: RGBA): string {
  const r = Math.round(color.r * 255);
  const g = Math.round(color.g * 255);
  const b = Math.round(color.b * 255);

  if (color.a === 1) {
    return `rgb(${r}, ${g}, ${b})`;
  }

  return `rgba(${r}, ${g}, ${b}, ${color.a})`;
}

/**
 * Converts RGBA to hex string
 */
export function rgbaToHex(color: RGBA): string {
  const r = Math.round(color.r * 255)
    .toString(16)
    .padStart(2, '0');
  const g = Math.round(color.g * 255)
    .toString(16)
    .padStart(2, '0');
  const b = Math.round(color.b * 255)
    .toString(16)
    .padStart(2, '0');

  if (color.a === 1) {
    return `#${r}${g}${b}`;
  }

  const a = Math.round(color.a * 255)
    .toString(16)
    .padStart(2, '0');
  return `#${r}${g}${b}${a}`;
}

/**
 * Interpolates between two colors
 */
export function interpolateColor(color1: Color, color2: Color, t: number): RGBA {
  const c1 = parseColor(color1);
  const c2 = parseColor(color2);

  return {
    r: c1.r + (c2.r - c1.r) * t,
    g: c1.g + (c2.g - c1.g) * t,
    b: c1.b + (c2.b - c1.b) * t,
    a: c1.a + (c2.a - c1.a) * t,
  };
}

/**
 * Color maps for scientific visualization
 */
export const ColorMaps = {
  viridis: [
    '#440154',
    '#482878',
    '#3e4a89',
    '#31688e',
    '#26828e',
    '#1f9e89',
    '#35b779',
    '#6ece58',
    '#b5de2b',
    '#fde724',
  ],
  plasma: [
    '#0d0887',
    '#46039f',
    '#7201a8',
    '#9c179e',
    '#bd3786',
    '#d8576b',
    '#ed7953',
    '#fb9f3a',
    '#fdca26',
    '#f0f921',
  ],
  turbo: [
    '#30123b',
    '#4454c4',
    '#4690fe',
    '#39b3ed',
    '#1bd0d5',
    '#1ae4b6',
    '#59f38f',
    '#8ffe65',
    '#bcfd3d',
    '#e9f70f',
  ],
  rainbow: ['#ff0000', '#ff7f00', '#ffff00', '#00ff00', '#0000ff', '#4b0082', '#9400d3'],
  inferno: [
    '#000004',
    '#160b39',
    '#420a68',
    '#6a176e',
    '#932667',
    '#bc3754',
    '#dd513a',
    '#f37819',
    '#fca50a',
    '#f0f921',
  ],
  coolwarm: [
    '#3b4cc0',
    '#6688ee',
    '#99bbff',
    '#c9d8ef',
    '#edd1c2',
    '#f7a889',
    '#e26952',
    '#b40426',
  ],
  cividis: [
    '#002051',
    '#0d346b',
    '#30486e',
    '#525e6c',
    '#6e7487',
    '#8d8fa3',
    '#a8acb8',
    '#c3cccc',
    '#e1e4aa',
    '#fdea45',
  ],
  magma: [
    '#000004',
    '#140e36',
    '#3b0f70',
    '#641a80',
    '#8c2981',
    '#b73779',
    '#de4968',
    '#f7735c',
    '#feb97d',
    '#fcfdbf',
  ],
  spectral: [
    '#9e0142',
    '#d53e4f',
    '#f46d43',
    '#fdae61',
    '#fee08b',
    '#e6f598',
    '#abdda4',
    '#66c2a5',
    '#3288bd',
    '#5e4fa2',
  ],
};

/**
 * Gets a color from a color map based on normalized value (0-1)
 */
export function getColorFromMap(map: keyof typeof ColorMaps, value: number): RGBA {
  const colors = ColorMaps[map];
  const t = Math.max(0, Math.min(1, value));
  const index = t * (colors.length - 1);
  const i = Math.floor(index);
  const j = Math.ceil(index);
  const f = index - i;

  if (i === j) {
    return parseColor(colors[i]!);
  }

  return interpolateColor(colors[i]!, colors[j]!, f);
}

/**
 * Server-safe theme constants: the colours shared by the root layout, the
 * web manifest and the browser-chrome `theme-color`, plus the inline scripts
 * the root layout emits. Nothing here touches React or the DOM, so Server
 * Components and metadata routes import it directly; the client store
 * (`setTheme`, `useTheme`) lives in `lib/theme.ts`.
 *
 * The OKLCH triples mirror the `--color-background` tokens in
 * `app/globals.css` (`@theme` for light, `[data-theme='dark']` for dark); a
 * test keeps the two in step. The hex strings that `<meta name="theme-color">`
 * requires are derived from those triples, never written by hand.
 *
 * The user's preference lives in the `theme` cookie (`light` or `dark`; no
 * cookie means `system`), which the root layout reads on the server.
 */

export type ThemeName = 'light' | 'dark';

/** What the user chose; `system` follows `prefers-color-scheme`. */
export type ThemePreference = ThemeName | 'system';

/** Cookie the root layout and the inline init script read. */
export const THEME_COOKIE = 'theme';

/** Lifetime of the `theme` cookie in seconds (one year). */
export const THEME_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

/** Media query that matches a dark OS colour scheme. */
export const DARK_QUERY = '(prefers-color-scheme: dark)';

export interface Oklch {
  readonly l: number;
  readonly c: number;
  /** Hue in degrees. */
  readonly h: number;
}

/** Page background of each theme: the two light-dark() branches of --color-paper in styles/tokens.css (--color-background aliases it). */
export const THEME_BACKGROUND: Readonly<Record<ThemeName, Oklch>> = {
  light: { l: 0.985, c: 0.004, h: 95 },
  dark: { l: 0.17, c: 0.012, h: 260 },
};

function encodeSrgb(linear: number): number {
  const v = Math.min(1, Math.max(0, linear));
  return v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;
}

/** Converts an OKLCH colour to a `#rrggbb` string, clipping to the sRGB gamut. */
export function oklchToHex({ l, c, h }: Oklch): string {
  const hue = (h * Math.PI) / 180;
  const a = c * Math.cos(hue);
  const b = c * Math.sin(hue);

  // OKLab -> LMS' -> LMS (Ottosson, https://bottosson.github.io/posts/oklab/)
  const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;

  const linear = [
    4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
    -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
    -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_,
  ];

  return `#${linear
    .map((channel) =>
      Math.round(encodeSrgb(channel) * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}

/** The `theme-color` hex of each theme. */
export const THEME_COLOR: Readonly<Record<ThemeName, string>> = {
  light: oklchToHex(THEME_BACKGROUND.light),
  dark: oklchToHex(THEME_BACKGROUND.dark),
};

/**
 * Inline script body that keeps every `<meta name="theme-color">` on the colour
 * of the active in-app theme. It runs once at load, again at DOMContentLoaded
 * (for tags emitted after it) and whenever `data-theme` changes. It also drops
 * the `media` attribute so the OS colour scheme no longer picks the tag.
 */
export function themeColorSyncScript(): string {
  return `(function(){var c=${JSON.stringify(THEME_COLOR)};var r=document.documentElement;function s(){var v=c[r.getAttribute('data-theme')];if(!v)return;document.querySelectorAll('meta[name="theme-color"]').forEach(function(m){m.setAttribute('content',v);m.removeAttribute('media')})}s();new MutationObserver(s).observe(r,{attributes:true,attributeFilter:['data-theme']});addEventListener('DOMContentLoaded',s)})()`;
}

/**
 * Inline script body that paints the theme before first render: the `theme`
 * cookie when it is `light` or `dark`, otherwise (`system` or no cookie) the
 * OS scheme. It sets `data-theme` and `color-scheme` exactly as `setTheme`
 * does and writes nothing.
 */
export function themeInitScript(): string {
  return `(function(){try{var m=/(?:^|;\\s*)${THEME_COOKIE}=(light|dark)(?:;|$)/.exec(document.cookie);var t=m?m[1]:(matchMedia('${DARK_QUERY}').matches?'dark':'light');var r=document.documentElement;r.setAttribute('data-theme',t);r.style.colorScheme=t}catch(e){}})()`;
}

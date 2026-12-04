/**
 * Font definitions (spec 5.3), loaded once and imported where needed, the
 * pattern next/font documents as "Using a font definitions file". Every
 * `variable` class goes on <html> (app/[locale]/layout.tsx), so the --font-* tokens of
 * styles/tokens.css resolve at :root. The CJK faces load without preload and
 * get their class only for their own locale.
 */
import {
  IBM_Plex_Mono,
  IBM_Plex_Sans,
  IBM_Plex_Sans_JP,
  Noto_Sans_SC,
  Source_Serif_4,
  STIX_Two_Math,
} from 'next/font/google';

export const plexSans = IBM_Plex_Sans({
  subsets: ['latin', 'latin-ext', 'cyrillic', 'cyrillic-ext', 'greek'],
  axes: ['wdth'],
  variable: '--font-plex-sans',
  display: 'swap',
});

/** Static 400 and 500; no Greek subset, so --font-mono lists Plex Sans second (spec 5.3). */
export const plexMono = IBM_Plex_Mono({
  weight: ['400', '500'],
  subsets: ['latin', 'latin-ext', 'cyrillic'],
  variable: '--font-plex-mono',
  display: 'swap',
});

export const sourceSerif = Source_Serif_4({
  subsets: ['latin', 'latin-ext', 'cyrillic', 'cyrillic-ext', 'greek'],
  axes: ['opsz'],
  variable: '--font-source-serif',
  display: 'swap',
});

/**
 * Weight 400 only and no subsets: the weight is required and next/font turns preload off itself.
 * next/font has no precalculated fallback metrics for STIX Two Math, so the metric-matched
 * fallback is off (left on, every build logs "Failed to find font override values").
 */
export const stixMath = STIX_Two_Math({
  weight: '400',
  display: 'swap',
  variable: '--font-stix-math',
  adjustFontFallback: false,
});

/** Static font, so `weight` is required (spec 0.4). */
export const plexSansJp = IBM_Plex_Sans_JP({
  weight: ['400', '500', '600'],
  preload: false,
  display: 'swap',
  variable: '--font-cjk-ja',
});

export const notoSansSc = Noto_Sans_SC({
  preload: false,
  display: 'swap',
  variable: '--font-cjk-zh',
});

export function fontVariableClasses(locale: string): string {
  const classes = [plexSans.variable, plexMono.variable, sourceSerif.variable, stixMath.variable];
  if (locale === 'ja') classes.push(plexSansJp.variable);
  if (locale === 'zh') classes.push(notoSansSc.variable);
  return classes.join(' ');
}

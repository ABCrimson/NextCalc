import type { Metadata } from 'next';
import { routing } from '@/i18n/routing';

/** Public origin of the deployment; the single source for canonical and JSON-LD URLs. */
export const APP_URL = process.env['NEXT_PUBLIC_APP_URL'] || 'https://nextcalc.dev';

/**
 * Page title template of the root layout. A segment layout whose `title` is a plain string resets
 * the template for its child segments, so a layout with titled children repeats it explicitly.
 */
export const TITLE_TEMPLATE = '%s | NextCalc Pro';

/** `og:locale` value per routing locale, keyed exhaustively by `routing.locales`. */
export const OG_LOCALES: Record<(typeof routing.locales)[number], string> = {
  en: 'en_US',
  ru: 'ru_RU',
  es: 'es_ES',
  uk: 'uk_UA',
  de: 'de_DE',
  fr: 'fr_FR',
  ja: 'ja_JP',
  zh: 'zh_CN',
};

/**
 * Absolute canonical URL and hreflang alternates for a locale page. `path` is the
 * route below the locale segment (empty for the locale home, `/forum` for a subpage).
 */
export function getLocaleAlternates(
  locale: string,
  path = '',
): NonNullable<Metadata['alternates']> {
  return {
    canonical: `${APP_URL}/${locale}${path}`,
    languages: {
      ...Object.fromEntries(routing.locales.map((l) => [l, `${APP_URL}/${l}${path}`])),
      'x-default': `${APP_URL}/${routing.defaultLocale}${path}`,
    },
  };
}

/**
 * JSON-LD structured data: the Organization and one WebApplication node.
 * Only facts the app can substantiate are emitted (no ratings or reviews).
 */
export function getJsonLd(locale: string) {
  return [
    {
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: 'NextCalc',
      url: APP_URL,
      logo: `${APP_URL}/icon.svg`,
      description:
        'NextCalc Pro is an advanced scientific calculator platform featuring symbolic math, GPU-accelerated plotting, and WASM-powered precision.',
      sameAs: ['https://github.com/ABCrimson/NextCalc'],
    },
    {
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      name: 'NextCalc Pro',
      url: `${APP_URL}/${locale}`,
      applicationCategory: 'EducationalApplication',
      applicationSubCategory: 'Calculator',
      operatingSystem: 'Any',
      browserRequirements: 'Requires a modern browser with JavaScript and WebGL support',
      inLanguage: locale,
      offers: {
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'USD',
      },
      author: {
        '@type': 'Organization',
        name: 'NextCalc',
        url: APP_URL,
      },
      featureList: [
        'Symbolic math computation',
        'GPU-accelerated 2D/3D plotting',
        'WASM-powered arbitrary precision',
        'Matrix operations and linear algebra',
        'Statistical analysis',
        'Unit conversions',
        'Differential equation solvers',
        'Fourier analysis',
        'Chaos theory simulations',
        'Game theory calculators',
        'LaTeX rendering',
        'Offline-capable PWA',
      ],
    },
  ];
}

import { Analytics } from '@vercel/analytics/next';
import { SpeedInsights } from '@vercel/speed-insights/next';
import type { Metadata, Viewport } from 'next';
import { cookies, headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { hasLocale, NextIntlClientProvider } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { Navigation } from '@/components/layout/navigation';
import { ApolloWrapper } from '@/components/providers/apollo-provider';
import { MotionProvider } from '@/components/providers/motion-provider';
import { AuthSessionProvider } from '@/components/providers/session-provider';
import { type Locale, routing } from '@/i18n/routing';
import { STACK_VERSIONS } from '@/lib/stack-versions';
import {
  THEME_COLOR,
  THEME_COOKIE,
  themeColorSyncScript,
  themeInitScript,
} from '@/lib/theme-constants';
import { fontVariableClasses } from '@/styles/fonts';
import { APP_URL, getJsonLd, OG_LOCALES, TITLE_TEMPLATE } from './seo';
import '../globals.css';

// Every document of this app is rendered for its request: the CSP nonce in
// <head> and the theme cookie on <html> are per request, and a prerendered
// shell cannot carry a nonce (installed content-security-policy.md:169-175).
// On the root layout this turns off static-shell validation for the whole app
// (installed .../route-segment-config/instant.md:99-101).
export const instant = false;

// Version strings come from STACK_VERSIONS (derived from package.json at build time).
// They are user-facing via search results and social cards, so a hardcoded literal here
// goes stale invisibly — this metadata claimed a Next.js version two minors behind what shipped.
const REACT_LABEL = `React ${STACK_VERSIONS.react}`;
const NEXT_LABEL = `Next.js ${STACK_VERSIONS.next}`;

// Site-wide SEO and PWA metadata. No openGraph: generateMetadata sets the locale's whole.
const BASE_METADATA: Metadata = {
  metadataBase: new URL(APP_URL),
  title: {
    template: TITLE_TEMPLATE,
    default: 'NextCalc Pro - Modern Scientific Calculator',
  },
  description: `Advanced scientific calculator powered by ${REACT_LABEL}, ${NEXT_LABEL}, with symbolic math, WASM-powered precision, and real-time calculations`,
  keywords: [
    'calculator',
    'scientific calculator',
    'math calculator',
    'online calculator',
    'WASM calculator',
    'symbolic math',
    'LaTeX',
    'graphing calculator',
    REACT_LABEL,
    NEXT_LABEL,
    'PWA',
    'offline calculator',
  ],
  authors: [{ name: 'NextCalc Team' }],
  creator: 'NextCalc Pro',
  publisher: 'NextCalc Pro',
  formatDetection: {
    email: false,
    address: false,
    telephone: false,
  },
  twitter: {
    card: 'summary_large_image',
    title: 'NextCalc Pro - Modern Scientific Calculator',
    description: `Advanced scientific calculator powered by ${REACT_LABEL} and ${NEXT_LABEL}`,
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: '16x16 32x32', type: 'image/x-icon' },
      { url: '/icon.svg', type: 'image/svg+xml' },
    ],
    apple: '/apple-touch-icon.png',
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'NextCalc Pro',
  },
  applicationName: 'NextCalc Pro',
};

/**
 * The site metadata (BASE_METADATA) with the locale's og:locale and its alternates.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const ogLocale = OG_LOCALES[locale as Locale] ?? OG_LOCALES[routing.defaultLocale];
  const alternateLocale = routing.locales.filter((l) => l !== locale).map((l) => OG_LOCALES[l]);

  return {
    ...BASE_METADATA,
    openGraph: {
      locale: ogLocale,
      alternateLocale,
      siteName: 'NextCalc Pro',
      url: `${APP_URL}/${locale}`,
    },
  };
}

/**
 * Viewport configuration. `themeColor` follows the in-app theme from the `theme`
 * cookie; a `system` preference (no cookie) gets the OS-scheme pair until the
 * inline script below resolves the theme and keeps the tags in step afterwards.
 */
export async function generateViewport(): Promise<Viewport> {
  const cookieTheme = (await cookies()).get(THEME_COOKIE)?.value;
  return {
    width: 'device-width',
    initialScale: 1,
    maximumScale: 5,
    userScalable: true,
    themeColor:
      cookieTheme === 'light' || cookieTheme === 'dark'
        ? THEME_COLOR[cookieTheme]
        : [
            { media: '(prefers-color-scheme: light)', color: THEME_COLOR.light },
            { media: '(prefers-color-scheme: dark)', color: THEME_COLOR.dark },
          ],
  };
}

/**
 * Every locale, so each value of the [locale] root parameter is known at build
 * time: with Cache Components a root parameter without one fails the build
 * (installed next-root-params.md:42). Rendering stays per request (instant = false).
 */
export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

/**
 * Root layout for every page under /[locale]/...: there is no app/layout.tsx, so
 * [locale] is a root parameter and i18n/request.ts reads it from next/root-params.
 *
 * Responsibilities:
 * - Renders <html>, <head> and <body>
 * - Resolves the locale from the URL segment and rejects an unknown one with a 404
 * - Loads translated messages for the current locale
 * - Provides NextIntlClientProvider so useTranslations() works in client components
 * - Wraps children with ApolloWrapper for GraphQL support
 * - Renders the shared Navigation component
 * - Injects JSON-LD structured data (see ./seo.ts) for SEO
 *
 * Reads the `theme` cookie server-side to set the initial `data-theme` and
 * `color-scheme` on <html>, preventing a flash of the wrong theme. A `system`
 * preference (the cookie is absent or `system`) is resolved by the inline
 * theme-init script from `prefers-color-scheme` before first paint. The web
 * app manifest link comes from `app/manifest.ts`. Every next/font variable class goes on <html>
 * (spec 5.3), so the --font-* tokens resolve at :root; the CJK class is added only for ja or zh.
 */
export default async function RootLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  // Reject unknown locale segments with a 404 instead of rendering with a bad
  // locale; hasLocale() also narrows `locale` to the Locale union (no cast).
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }
  const cookieStore = await cookies();
  const themeCookie = cookieStore.get(THEME_COOKIE)?.value;
  // 'system' and unknown values leave the theme to the inline script.
  const serverTheme = themeCookie === 'light' || themeCookie === 'dark' ? themeCookie : undefined;
  // The enforced CSP only runs inline scripts that carry its per-request nonce:
  // the two theme scripts below, and ApolloWrapper hands it to the SSR data
  // transport's scripts.
  const nonce = /'nonce-([^']+)'/.exec((await headers()).get('content-security-policy') ?? '')?.[1];
  const t = await getTranslations('accessibility');
  const jsonLd = getJsonLd(locale);

  // No `messages` prop: in next-intl v4 NextIntlClientProvider rendered by a
  // Server Component auto-inherits messages/locale/formats from i18n/request.ts.
  return (
    // <html lang> is the active locale: required for screen readers,
    // hyphenation, translation tooling, and SEO.
    <html
      lang={locale}
      className={fontVariableClasses(locale)}
      suppressHydrationWarning
      {...(serverTheme ? { 'data-theme': serverTheme, style: { colorScheme: serverTheme } } : {})}
    >
      <head>
        {/* Theme initialization: paints the cookie's theme, or the OS scheme for a
            `system` preference, before first render (see themeInitScript).
            suppressHydrationWarning avoids browser-extension-induced mismatch. */}
        <script
          nonce={nonce}
          suppressHydrationWarning
          // biome-ignore lint/security/noDangerouslySetInnerHtml: static theme-init IIFE built from constants; no user input involved
          dangerouslySetInnerHTML={{ __html: themeInitScript() }}
        />
        <script
          nonce={nonce}
          suppressHydrationWarning
          // biome-ignore lint/security/noDangerouslySetInnerHtml: static theme-colour sync IIFE built from constants; no user input involved
          dangerouslySetInnerHTML={{ __html: themeColorSyncScript() }}
        />
      </head>
      <body className="antialiased" suppressHydrationWarning>
        <NextIntlClientProvider>
          {/* JSON-LD structured data for search engines */}
          <script
            type="application/ld+json"
            // biome-ignore lint/security/noDangerouslySetInnerHtml: static JSON-LD; server-generated typed object, never user input
            dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
          />
          <a
            href="#main-content"
            className="sr-only focus-visible:not-sr-only focus-visible:fixed focus-visible:top-4 focus-visible:left-4 focus-visible:z-[100] focus-visible:rounded-lg focus-visible:bg-primary focus-visible:px-4 focus-visible:py-2 focus-visible:text-primary-foreground focus-visible:shadow-overlay"
          >
            {t('skipToContent')}
          </a>
          <MotionProvider>
            <ApolloWrapper nonce={nonce}>
              <AuthSessionProvider>
                <Navigation />
                <main id="main-content">{children}</main>
              </AuthSessionProvider>
            </ApolloWrapper>
          </MotionProvider>
        </NextIntlClientProvider>
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}

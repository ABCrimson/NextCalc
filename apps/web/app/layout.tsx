import { Analytics } from '@vercel/analytics/next';
import { SpeedInsights } from '@vercel/speed-insights/next';
import type { Metadata, Viewport } from 'next';
import { cookies, headers } from 'next/headers';
import { getLocale } from 'next-intl/server';
import type { ReactNode } from 'react';
import { STACK_VERSIONS } from '@/lib/stack-versions';
import {
  THEME_COLOR,
  THEME_COOKIE,
  themeColorSyncScript,
  themeInitScript,
} from '@/lib/theme-constants';
import { fontVariableClasses } from '@/styles/fonts';
import { APP_URL, TITLE_TEMPLATE } from './[locale]/seo';
import './globals.css';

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

// Enhanced Metadata API with comprehensive SEO + PWA
export const metadata: Metadata = {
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
  openGraph: {
    title: 'NextCalc Pro - Modern Scientific Calculator',
    description:
      'Advanced scientific calculator with symbolic math, plotting, and WASM-powered precision',
    type: 'website',
    locale: 'en_US',
    siteName: 'NextCalc Pro',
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
 * Root layout — thin shell for <html>, <head>, and <body>.
 *
 * All providers (Apollo, next-intl, etc.) and the Navigation component
 * live in the [locale] layout so they have access to the current locale.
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
}: Readonly<{
  children: ReactNode;
}>) {
  const cookieStore = await cookies();
  const themeCookie = cookieStore.get(THEME_COOKIE)?.value;
  // 'system' and unknown values leave the theme to the inline script.
  const serverTheme = themeCookie === 'light' || themeCookie === 'dark' ? themeCookie : undefined;
  // Active locale → <html lang>. next-intl resolves it from the request;
  // required for screen readers, hyphenation, translation tooling, and SEO.
  const locale = await getLocale();
  // The enforced CSP only runs inline scripts that carry its per-request nonce.
  const nonce = /'nonce-([^']+)'/.exec((await headers()).get('content-security-policy') ?? '')?.[1];

  return (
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
        {children}
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}

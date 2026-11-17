import { Analytics } from '@vercel/analytics/next';
import { SpeedInsights } from '@vercel/speed-insights/next';
import type { Metadata, Viewport } from 'next';
import { Inter, JetBrains_Mono } from 'next/font/google';
import { cookies, headers } from 'next/headers';
import { getLocale } from 'next-intl/server';
import type { ReactNode } from 'react';
import { STACK_VERSIONS } from '@/lib/stack-versions';
import { THEME_COLOR, themeColorSyncScript } from '@/lib/theme';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
  display: 'swap',
});

// Version strings come from STACK_VERSIONS (derived from package.json at build time).
// They are user-facing via search results and social cards, so a hardcoded literal here
// goes stale invisibly — this metadata claimed a Next.js version two minors behind what shipped.
const REACT_LABEL = `React ${STACK_VERSIONS.react}`;
const NEXT_LABEL = `Next.js ${STACK_VERSIONS.next}`;

// Enhanced Metadata API with comprehensive SEO + PWA
export const metadata: Metadata = {
  metadataBase: new URL(process.env['NEXT_PUBLIC_APP_URL'] || 'http://localhost:3005'),
  title: {
    template: '%s | NextCalc Pro',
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
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'NextCalc Pro',
  },
  applicationName: 'NextCalc Pro',
};

/**
 * Viewport configuration. `themeColor` follows the in-app theme from the `theme`
 * cookie; first-time visitors without a cookie get the OS-scheme pair until the
 * inline script below resolves the theme and keeps the tags in step afterwards.
 */
export async function generateViewport(): Promise<Viewport> {
  const cookieTheme = (await cookies()).get('theme')?.value;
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
 * Reads the `theme` cookie server-side to set the initial data-theme attribute
 * on <html>, preventing a flash of wrong theme on first load. The inline script
 * still runs as a fallback for first-time visitors who don't have a cookie yet.
 */
export default async function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  const cookieStore = await cookies();
  const themeCookie = cookieStore.get('theme')?.value;
  // Only use known valid values; fall back to inline script detection otherwise
  const serverTheme = themeCookie === 'light' || themeCookie === 'dark' ? themeCookie : undefined;
  // Active locale → <html lang>. next-intl resolves it from the request;
  // required for screen readers, hyphenation, translation tooling, and SEO.
  const locale = await getLocale();
  // The enforced CSP only runs inline scripts that carry its per-request nonce.
  const nonce = /'nonce-([^']+)'/.exec((await headers()).get('content-security-policy') ?? '')?.[1];

  return (
    <html
      lang={locale}
      suppressHydrationWarning
      {...(serverTheme ? { 'data-theme': serverTheme } : {})}
    >
      <head>
        {/* Theme initialization — inline script as fallback for first-time visitors
            without a theme cookie. Also syncs localStorage → cookie for persistence.
            suppressHydrationWarning avoids browser-extension-induced mismatch. */}
        <script
          nonce={nonce}
          suppressHydrationWarning
          // biome-ignore lint/security/noDangerouslySetInnerHtml: static hardcoded theme-init IIFE; no user input involved
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem('theme')||(matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light');document.documentElement.setAttribute('data-theme',t);document.cookie='theme='+t+';path=/;max-age=31536000;SameSite=Lax'}catch(e){}})()`,
          }}
        />
        <script
          nonce={nonce}
          suppressHydrationWarning
          // biome-ignore lint/security/noDangerouslySetInnerHtml: static theme-colour sync IIFE built from constants; no user input involved
          dangerouslySetInnerHTML={{ __html: themeColorSyncScript() }}
        />
      </head>
      <body
        className={`${inter.variable} ${jetbrainsMono.variable} antialiased`}
        suppressHydrationWarning
      >
        {children}
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}

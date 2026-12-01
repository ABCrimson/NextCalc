import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { hasLocale, NextIntlClientProvider } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { ReactNode } from 'react';
import { Navigation } from '@/components/layout/navigation';
import { ApolloWrapper } from '@/components/providers/apollo-provider';
import { MotionProvider } from '@/components/providers/motion-provider';
import { AuthSessionProvider } from '@/components/providers/session-provider';
import { type Locale, routing } from '@/i18n/routing';
import { APP_URL, getJsonLd, OG_LOCALES } from './seo';

/**
 * Generate locale-specific metadata: og:locale and its alternates.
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
    openGraph: {
      locale: ogLocale,
      alternateLocale,
      siteName: 'NextCalc Pro',
      url: `${APP_URL}/${locale}`,
    },
  };
}

/**
 * Generate static params for all supported locales.
 * This enables static rendering for each locale at build time.
 */
export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

/**
 * Locale-aware layout that wraps all pages under /[locale]/...
 *
 * Responsibilities:
 * - Resolves the locale from the URL segment
 * - Loads translated messages for the current locale
 * - Provides NextIntlClientProvider so useTranslations() works in client components
 * - Wraps children with ApolloWrapper for GraphQL support
 * - Renders the shared Navigation component
 * - Injects JSON-LD structured data (see ./seo.ts) for SEO
 */
export default async function LocaleLayout({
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
  setRequestLocale(locale);
  const t = await getTranslations('accessibility');
  const jsonLd = getJsonLd(locale);
  // The enforced CSP only runs inline scripts that carry its per-request nonce;
  // ApolloWrapper hands it to the SSR data transport's scripts.
  const nonce = /'nonce-([^']+)'/.exec((await headers()).get('content-security-policy') ?? '')?.[1];

  // No `messages` prop: in next-intl v4 NextIntlClientProvider rendered by a
  // Server Component auto-inherits messages/locale/formats from i18n/request.ts.
  return (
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
  );
}

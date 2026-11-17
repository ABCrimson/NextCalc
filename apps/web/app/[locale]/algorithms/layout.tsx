import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { localeFromParams } from '@/app/[locale]/locale-params';

/**
 * Localized section metadata. The default title is the bare section name: the
 * root layout's title template appends the site name, and the template below
 * applies to the titles of the pages in this section.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const [t, tm] = await Promise.all([
    getTranslations({ locale, namespace: 'algorithms' }),
    getTranslations({ locale, namespace: 'algorithms.metadata' }),
  ]);

  return {
    title: {
      template: '%s | Algorithms | NextCalc Pro',
      default: t('title'),
    },
    description: tm('description'),
    keywords: tm('keywords')
      .split(',')
      .map((keyword) => keyword.trim()),
    openGraph: {
      title: tm('ogTitle'),
      description: tm('ogDescription'),
      type: 'website',
    },
  };
}

/**
 * Algorithms Section Layout
 *
 * Shared wrapper for all algorithm visualization pages. The root layout owns
 * the skip link and the single `<main id="main-content">` landmark; this
 * layout only adds the section container.
 *
 * @param children - Child route components
 */
export default function AlgorithmsLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-background">
      <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 lg:py-10">{children}</div>
    </div>
  );
}

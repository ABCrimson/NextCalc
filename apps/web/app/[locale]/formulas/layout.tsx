import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { localeFromParams } from '@/app/[locale]/locale-params';

/**
 * Locale-aware metadata. The title is bare because the root layout applies the
 * `%s | NextCalc Pro` template (app/[locale]/layout.tsx).
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'formulas.meta' });

  return {
    title: t('title'),
    description: t('description'),
    keywords: t('keywords')
      .split(',')
      .map((keyword) => keyword.trim()),
    openGraph: {
      title: t('title'),
      description: t('ogDescription'),
      type: 'website',
    },
  };
}

/**
 * The locale layout already renders the page's skip link and `<main>`, so this
 * wrapper only supplies the page background.
 */
export default function FormulasLayout({ children }: { children: ReactNode }) {
  return <div className="min-h-screen bg-background">{children}</div>;
}

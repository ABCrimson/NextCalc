import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { localeFromParams } from '@/app/[locale]/locale-params';

/**
 * Localized settings metadata. The page is a client component and cannot export
 * metadata itself. The title is the bare page name (the root layout's title
 * template appends the site name). The page is kept out of search indexes.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'settings' });

  return {
    title: t('title'),
    robots: { index: false, follow: false },
  };
}

export default function SettingsLayout({ children }: { children: ReactNode }) {
  return children;
}

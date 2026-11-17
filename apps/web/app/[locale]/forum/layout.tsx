import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { localeFromParams } from '@/app/[locale]/locale-params';

/**
 * Forum section metadata. The index page is a client entry point and cannot
 * export metadata itself; child pages that set their own title override this.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'forum' });

  return {
    title: t('title'),
    description: t('subtitle'),
  };
}

export default function ForumLayout({ children }: { children: ReactNode }) {
  return children;
}

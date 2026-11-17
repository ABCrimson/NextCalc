import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { localeFromParams } from '@/app/[locale]/locale-params';
import { TITLE_TEMPLATE } from '@/app/[locale]/seo';

/**
 * Localized metadata for the client-side PDE page. Unlike the other client-page layouts, this segment
 * has a titled child (`pde/3d`), and a plain-string `title` here would reset the root title template
 * for it, so the title is `{ default, template }` with the root template repeated from `seo.ts`.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'pde' });
  return {
    title: { default: t('title'), template: TITLE_TEMPLATE },
    description: t('description'),
  };
}

export default function PdeLayout({ children }: { children: ReactNode }) {
  return children;
}

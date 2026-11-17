import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { localeFromParams } from '@/app/[locale]/locale-params';

/**
 * Localized page metadata. The title is the bare page name: the root layout's title template
 * appends the site name.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'gameTheory' });

  return {
    title: t('title'),
    description: t('description'),
  };
}

/**
 * Game Theory Layout
 *
 * The root layout owns the single `<main id="main-content">` landmark, so this layout only
 * passes its children through.
 *
 * @param children - The game-theory page
 */
export default function GameTheoryLayout({ children }: { children: ReactNode }) {
  return children;
}

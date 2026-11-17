import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { localeFromParams } from '@/app/[locale]/locale-params';

/** Localized metadata for the client-side ODE solver page; the root layout's title template adds the site name. */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'solver' });
  return { title: t('odeTitle'), description: t('odeSubtitle') };
}

export default function SolverOdeLayout({ children }: { children: ReactNode }) {
  return children;
}

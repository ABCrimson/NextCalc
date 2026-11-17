import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { localeFromParams } from '@/app/[locale]/locale-params';
import { SolverPageContent } from './solver-content';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'solver' });
  // Bare title: the root layout's title template appends the site name.
  return { title: t('title'), description: t('description') };
}

export default function SolverPage() {
  return <SolverPageContent />;
}

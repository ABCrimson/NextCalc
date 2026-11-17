import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { getPathname } from '@/i18n/navigation';
import type { NavHref } from '@/lib/nav/routes';
import { OfflinePages } from '../offline-cached-pages';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('offline');
  return {
    title: t('title'),
    description: t('description'),
    // The service worker's offline fallback is not content: keep it out of search indexes.
    robots: { index: false, follow: false },
  };
}

const pageCandidates = [
  { key: 'calculator', href: '/' },
  { key: 'plot', href: '/plot' },
  { key: 'matrix', href: '/matrix' },
  { key: 'solver', href: '/solver' },
  { key: 'units', href: '/units' },
  { key: 'stats', href: '/stats' },
  { key: 'symbolic', href: '/symbolic' },
] as const satisfies readonly { readonly key: string; readonly href: NavHref }[];

export default async function OfflinePage() {
  const [t, nav, locale] = await Promise.all([
    getTranslations('offline'),
    getTranslations('nav'),
    getLocale(),
  ]);
  const pages = pageCandidates.map((page) => ({
    name: nav(page.key),
    href: getPathname({ href: page.href, locale }),
  }));

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background px-4 text-foreground">
      <div className="mx-auto max-w-md text-center">
        <div className="mb-6 text-6xl" role="img" aria-label={t('noConnection')}>
          &#x1F4F4;
        </div>
        <h1 className="mb-3 text-2xl font-bold tracking-tight">{t('title')}</h1>
        <p className="mb-8 text-muted-foreground">{t('description')}</p>
        <OfflinePages pages={pages} label={t('cachedPages')} emptyMessage={t('noCachedPages')} />
      </div>
    </div>
  );
}

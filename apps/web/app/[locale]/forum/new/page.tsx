import type { Metadata } from 'next';
import { io } from 'next/cache';
import { getTranslations } from 'next-intl/server';
import { localeFromParams } from '@/app/[locale]/locale-params';
import { auth } from '@/auth';
import { redirect } from '@/i18n/navigation';
import { NewPostClient } from './new-post-client';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'forum' });

  return {
    title: t('newDiscussion'),
    description: t('newDiscussionSubtitle'),
    robots: { index: false, follow: false },
  };
}

/**
 * New Forum Post Page
 *
 * Server component that gates the form on a session: anonymous visitors are
 * redirected to sign-in (returning here afterwards) before any client code
 * renders, so there is no loading flash.
 */
export default async function NewPostPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await localeFromParams(params);
  // Request time from here: the session (auth() may mint a CSRF token).
  await io();
  const session = await auth();
  if (!session?.user) {
    redirect({
      href: {
        pathname: '/auth/signin',
        query: { callbackUrl: `/${locale}/forum/new` },
      },
      locale,
    });
  }
  return <NewPostClient />;
}

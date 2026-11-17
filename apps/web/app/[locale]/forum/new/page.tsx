import type { Metadata } from 'next';
import { auth } from '@/auth';
import { redirect } from '@/i18n/navigation';
import { NewPostClient } from './new-post-client';

export const metadata: Metadata = {
  title: 'New Post',
  description: 'Create a new forum post',
};

/**
 * New Forum Post Page
 *
 * Server component that gates the form on a session: anonymous visitors are
 * redirected to sign-in (returning here afterwards) before any client code
 * renders, so there is no loading flash.
 */
export default async function NewPostPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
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

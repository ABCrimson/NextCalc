import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { prisma } from '@/lib/prisma';
import { UserProfileClient } from './user-profile-client';

/**
 * Generate dynamic metadata for user profile pages.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const t = await getTranslations('forum');

  return {
    title: `${t('userProfileTitle', { id })} | NextCalc Pro`,
    description: t('userProfileDescription'),
  };
}

/**
 * User Profile Page
 *
 * Server component that awaits params, responds 404 for an unknown user, and
 * passes the resolved id to the client component.
 */
export default async function UserProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await prisma.user.findUnique({ where: { id }, select: { id: true } });
  if (!user) {
    notFound();
  }
  return <UserProfileClient id={id} />;
}

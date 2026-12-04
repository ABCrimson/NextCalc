import { prisma } from '@nextcalc/database';
import type { Metadata } from 'next';
import { io } from 'next/cache';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { UserProfileClient } from './user-profile-client';

/**
 * Generate dynamic metadata for user profile pages.
 */
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('forum');

  return {
    title: t('userProfileTitle'),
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
  // Request time from here: the user row.
  await io();
  const user = await prisma.user.findUnique({ where: { id }, select: { id: true } });
  if (!user) {
    notFound();
  }
  return <UserProfileClient id={id} />;
}

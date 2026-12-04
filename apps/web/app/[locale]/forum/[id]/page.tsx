import { prisma } from '@nextcalc/database';
import type { Metadata } from 'next';
import { io } from 'next/cache';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { cache } from 'react';
import { PostDetailClient } from './post-detail-client';

/**
 * Reads the post once per request; `generateMetadata` and the page share the
 * result. Returns null for a missing or soft-deleted post.
 */
const getPost = cache(async (id: string) => {
  // Request time from here: the post row.
  await io();
  const post = await prisma.forumPost.findUnique({
    where: { id },
    select: { title: true, content: true, deletedAt: true },
  });
  return post && !post.deletedAt ? post : null;
});

/**
 * Generate dynamic metadata for forum post pages.
 *
 * Reads the post directly via Prisma (not through the GraphQL forumPost
 * resolver) so metadata generation doesn't double-fire the resolver's
 * view-count increment on every page view. Falls back to the generic
 * translated title when the post is missing/deleted or the DB read fails —
 * metadata must degrade gracefully rather than 500 the page.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const t = await getTranslations('forum');

  const post = await getPost(id).catch(() => null);

  // Bare titles only — the root layout applies the `%s | NextCalc Pro`
  // title template (app/[locale]/layout.tsx), so a manual suffix would double it.
  if (!post) {
    return {
      title: t('postTitle'),
      description: t('postDescription'),
    };
  }

  const excerpt = post.content.replace(/\s+/g, ' ').trim().slice(0, 160);

  return {
    title: post.title,
    description: excerpt || t('postDescription'),
  };
}

/**
 * Forum Post Detail Page
 *
 * Server component that awaits params, responds 404 for a missing or deleted
 * post, and passes the resolved id to the client component.
 */
export default async function PostDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await getPost(id))) {
    notFound();
  }
  return <PostDetailClient id={id} />;
}

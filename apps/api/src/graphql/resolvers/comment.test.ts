/**
 * Comment resolver rules on post visibility and closed threads.
 */

import { describe, expect, it, vi } from 'vitest';
import type { GraphQLContext } from '../../lib/context';
import { commentResolvers } from './comment';

const NOW = new Date('2026-11-01T12:00:00.000Z');

const user = {
  id: 'user1',
  email: 'user@example.com',
  name: 'Test User',
  image: null,
  bio: null,
  role: 'USER' as const,
  emailVerified: null,
  tokenVersion: 0,
  createdAt: NOW,
  updatedAt: NOW,
  deletedAt: null,
};

const post = {
  id: 'post1',
  userId: 'user2',
  isClosed: false,
  deletedAt: null,
};

function contextWith(prisma: Record<string, unknown>, signedIn = true): GraphQLContext {
  return { user: signedIn ? user : null, prisma } as unknown as GraphQLContext;
}

describe('Query.comments', () => {
  it('lists comments only while their post is not soft-deleted', async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    const ctx = contextWith({ comment: { findMany } }, false);

    await commentResolvers.Query.comments(null, { postId: 'post1' }, ctx);

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { postId: 'post1', parentId: null, deletedAt: null, post: { deletedAt: null } },
      }),
    );
  });
});

describe('Mutation.createComment', () => {
  it('rejects a comment on a closed post with FORBIDDEN, not NOT_FOUND', async () => {
    const create = vi.fn();
    const ctx = contextWith({
      forumPost: { findUnique: vi.fn().mockResolvedValue({ ...post, isClosed: true }) },
      comment: { findUnique: vi.fn(), create },
    });

    const attempt = commentResolvers.Mutation.createComment(
      null,
      { input: { postId: 'clh4k2x3w0000qzrmabcd1234', content: 'A reply' } },
      ctx,
    );

    await expect(attempt).rejects.toMatchObject({
      message: 'This thread is closed',
      extensions: { code: 'FORBIDDEN' },
    });
    expect(create).not.toHaveBeenCalled();
  });

  it('still reports a soft-deleted post as NOT_FOUND', async () => {
    const ctx = contextWith({
      forumPost: { findUnique: vi.fn().mockResolvedValue({ ...post, deletedAt: NOW }) },
      comment: { findUnique: vi.fn(), create: vi.fn() },
    });

    await expect(
      commentResolvers.Mutation.createComment(
        null,
        { input: { postId: 'clh4k2x3w0000qzrmabcd1234', content: 'A reply' } },
        ctx,
      ),
    ).rejects.toMatchObject({ extensions: { code: 'NOT_FOUND' } });
  });
});

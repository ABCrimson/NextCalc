/**
 * Comment resolver rules on post visibility, closed threads and page bounds.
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

  it('caps limit at 100, clamps a negative offset and orders by createdAt then id', async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    const ctx = contextWith({ comment: { findMany } }, false);

    await commentResolvers.Query.comments(
      null,
      { postId: 'post1', limit: 1_000_000, offset: -5 },
      ctx,
    );

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        take: 100,
        skip: 0,
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      }),
    );
  });

  it('raises a limit below 1 to 1', async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    const ctx = contextWith({ comment: { findMany } }, false);

    await commentResolvers.Query.comments(null, { postId: 'post1', limit: -3 }, ctx);

    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ take: 1 }));
  });
});

describe('Comment.replies', () => {
  const parent = { id: 'comment1' } as Parameters<typeof commentResolvers.Comment.replies>[0];

  function repliesContext() {
    const findMany = vi.fn().mockResolvedValue([]);
    const load = vi.fn().mockResolvedValue([]);
    const ctx = {
      user: null,
      prisma: { comment: { findMany } },
      loaders: { repliesByParentCommentId: { load } },
    } as unknown as GraphQLContext;
    return { ctx, findMany, load };
  }

  it('uses the batched loader for the default page', async () => {
    const { ctx, findMany, load } = repliesContext();
    await commentResolvers.Comment.replies(parent, { limit: 50, offset: 0 }, ctx);
    await commentResolvers.Comment.replies(parent, {}, ctx);
    expect(load).toHaveBeenCalledTimes(2);
    expect(load).toHaveBeenCalledWith('comment1');
    expect(findMany).not.toHaveBeenCalled();
  });

  it('queries directly, bounded and ordered, for custom args', async () => {
    const { ctx, findMany, load } = repliesContext();
    await commentResolvers.Comment.replies(parent, { limit: 500, offset: -1 }, ctx);
    expect(load).not.toHaveBeenCalled();
    expect(findMany).toHaveBeenCalledWith({
      where: { parentId: 'comment1', deletedAt: null },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: 100,
      skip: 0,
    });
  });

  it('passes a custom page through unchanged when it is in bounds', async () => {
    const { ctx, findMany } = repliesContext();
    await commentResolvers.Comment.replies(parent, { limit: 10, offset: 20 }, ctx);
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ take: 10, skip: 20 }));
  });
});

describe('Mutation.updateComment', () => {
  const comment = {
    id: 'comment1',
    userId: 'user1',
    postId: 'post1',
    deletedAt: null,
  };

  it('reports a comment whose post is soft-deleted as NOT_FOUND and never writes', async () => {
    const update = vi.fn();
    const ctx = contextWith({
      comment: {
        findUnique: vi.fn().mockResolvedValue({ ...comment, post: { deletedAt: NOW } }),
        update,
      },
    });

    await expect(
      commentResolvers.Mutation.updateComment(
        null,
        { id: 'comment1', input: { content: 'Edited' } },
        ctx,
      ),
    ).rejects.toMatchObject({ extensions: { code: 'NOT_FOUND' } });
    expect(update).not.toHaveBeenCalled();
  });

  it('updates a comment whose post is live', async () => {
    const update = vi.fn().mockResolvedValue({ ...comment, content: 'Edited' });
    const findUnique = vi.fn().mockResolvedValue({ ...comment, post: { deletedAt: null } });
    const ctx = contextWith({ comment: { findUnique, update } });

    await commentResolvers.Mutation.updateComment(
      null,
      { id: 'comment1', input: { content: 'Edited' } },
      ctx,
    );

    expect(findUnique).toHaveBeenCalledWith({
      where: { id: 'comment1' },
      include: { post: { select: { deletedAt: true } } },
    });
    expect(update).toHaveBeenCalledWith({
      where: { id: 'comment1' },
      data: { content: 'Edited' },
    });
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

/**
 * toggleUpvote under concurrent clicks (api-database-types-43): a unique
 * violation from a racing create is success, not a masked 500.
 */

import type { PrismaClient, User } from '@nextcalc/database';
import { describe, expect, it, vi } from 'vitest';
import type { GraphQLContext } from '../../lib/context';
import { upvoteResolvers } from './upvote';

function setup(opts: { deleted: number; createError?: unknown; count?: number }) {
  const deleteMany = vi.fn(async () => ({ count: opts.deleted }));
  const create = vi.fn(async () => {
    if (opts.createError) throw opts.createError;
    return {};
  });
  const count = vi.fn(async () => opts.count ?? 1);
  const prisma = {
    forumPost: { findUnique: vi.fn(async () => ({ id: 'p1', deletedAt: null })) },
    upvote: { deleteMany, create, count },
  } as unknown as PrismaClient;
  const context = {
    user: { id: 'me', email: 'me@example.com', role: 'USER' } as User,
    prisma,
    req: { headers: {} },
  } as unknown as GraphQLContext;
  return { context, deleteMany, create };
}

const args = { targetId: 'p1', targetType: 'POST' as const };
const toggle = (context: GraphQLContext) =>
  upvoteResolvers.Mutation.toggleUpvote(null, args, context);

describe('Mutation.toggleUpvote', () => {
  it('removes an existing upvote with a single deleteMany on the unique key', async () => {
    const { context, deleteMany, create } = setup({ deleted: 1, count: 0 });
    await expect(toggle(context)).resolves.toEqual({ upvoted: false, upvoteCount: 0 });
    expect(deleteMany).toHaveBeenCalledWith({
      where: { userId: 'me', targetId: 'p1', targetType: 'POST' },
    });
    expect(create).not.toHaveBeenCalled();
  });

  it('creates an upvote when none exists', async () => {
    const { context, create } = setup({ deleted: 0, count: 3 });
    await expect(toggle(context)).resolves.toEqual({ upvoted: true, upvoteCount: 3 });
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('treats a P2002 from a racing create as success', async () => {
    const { context } = setup({
      deleted: 0,
      count: 2,
      createError: Object.assign(new Error('Unique constraint failed'), { code: 'P2002' }),
    });
    await expect(toggle(context)).resolves.toEqual({ upvoted: true, upvoteCount: 2 });
  });

  it('rethrows other create errors', async () => {
    const { context } = setup({ deleted: 0, createError: new Error('boom') });
    await expect(toggle(context)).rejects.toThrow('boom');
  });
});

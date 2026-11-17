/**
 * Forum resolver tests.
 *
 * View counting (api-database-types-20): the view bump must finish before the
 * resolver returns, because on a serverless runtime the instance may freeze
 * once the response is sent, dropping any write still in flight. Repeat reads
 * by one viewer count once.
 *
 * Listing: HOT and TOP sort on the server over the whole filtered set, every
 * order ends in a unique key, and limit/offset are bounded.
 */

import type { PrismaClient } from '@nextcalc/database';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const seenViews = vi.hoisted(() => new Set<string>());

vi.mock('../../lib/cache', () => ({
  redis: null,
  markFirstView: vi.fn(async (key: string) => {
    if (seenViews.has(key)) return false;
    seenViews.add(key);
    return true;
  }),
}));

vi.mock('../../lib/logger', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import type { GraphQLContext } from '../../lib/context';
import { forumResolvers } from './forum';

const POST_ID = 'clh4k2x3w0007qzrmpost0001';
const NOW = new Date('2026-11-16T00:00:00.000Z');

let post: { id: string; views: number; deletedAt: Date | null };

function makeContext(ip: string | undefined, update = vi.fn()): GraphQLContext {
  return {
    user: null,
    prisma: {
      forumPost: {
        findUnique: vi.fn(async () => ({ ...post, createdAt: NOW, updatedAt: NOW })),
        update,
      },
    } as unknown as PrismaClient,
    loaders: {} as GraphQLContext['loaders'],
    req: ip === undefined ? { headers: {} } : { headers: {}, ip },
  };
}

beforeEach(() => {
  seenViews.clear();
  post = { id: POST_ID, views: 0, deletedAt: null };
});

describe('Query.forumPost view counting', () => {
  it('finishes the view increment before returning', async () => {
    let written = false;
    const update = vi.fn(
      () =>
        new Promise((resolve) =>
          setTimeout(() => {
            written = true;
            resolve({});
          }, 20),
        ),
    );
    await forumResolvers.Query.forumPost({}, { id: POST_ID }, makeContext('198.51.100.1', update));
    expect(update).toHaveBeenCalledOnce();
    expect(written).toBe(true);
  });

  it('counts one view per viewer', async () => {
    const update = vi.fn(async () => ({}));
    for (let i = 0; i < 3; i++) {
      await forumResolvers.Query.forumPost(
        {},
        { id: POST_ID },
        makeContext('198.51.100.1', update),
      );
    }
    await forumResolvers.Query.forumPost({}, { id: POST_ID }, makeContext('198.51.100.2', update));
    expect(update).toHaveBeenCalledTimes(2);
  });

  it('does not count a read with no viewer identity', async () => {
    const update = vi.fn(async () => ({}));
    const result = await forumResolvers.Query.forumPost(
      {},
      { id: POST_ID },
      makeContext(undefined, update),
    );
    expect(result.id).toBe(POST_ID);
    expect(update).not.toHaveBeenCalled();
  });

  it('still returns the post when the increment fails', async () => {
    const update = vi.fn(async () => {
      throw new Error('db down');
    });
    const result = await forumResolvers.Query.forumPost(
      {},
      { id: POST_ID },
      makeContext('198.51.100.3', update),
    );
    expect(result.id).toBe(POST_ID);
  });
});

// ---------------------------------------------------------------------------
// Listing: server-side sort, pagination bounds and unique order tiebreaks
// ---------------------------------------------------------------------------

const P1 = 'clh4k2x3w0010qzrmpost0001';
const P2 = 'clh4k2x3w0011qzrmpost0002';
const P3 = 'clh4k2x3w0012qzrmpost0003';

function listContext(rawIds: string[] = []) {
  const queryRaw = vi.fn(async (_strings: TemplateStringsArray, ..._values: unknown[]) =>
    rawIds.map((id) => ({ id })),
  );
  // findMany answers in an order unrelated to the raw query's order, as
  // `WHERE id IN (...)` does in Postgres.
  const findMany = vi.fn(async (args: { where?: { id?: { in?: string[] } } }) =>
    (args.where?.id?.in ?? [P1]).toSorted().map((id) => ({ id, createdAt: NOW })),
  );
  const count = vi.fn(async () => 3);
  const commentFindMany = vi.fn(async () => []);
  const ctx: GraphQLContext = {
    user: null,
    prisma: {
      $queryRaw: queryRaw,
      forumPost: { findMany, count },
      comment: { findMany: commentFindMany },
    } as unknown as PrismaClient,
    loaders: {} as GraphQLContext['loaders'],
    req: { headers: {} },
  };
  return { ctx, queryRaw, findMany, count, commentFindMany };
}

/** The SQL text and bound values of the first $queryRaw call. */
function rawCall(queryRaw: ReturnType<typeof listContext>['queryRaw']) {
  const [strings, ...values] = queryRaw.mock.calls[0] ?? [];
  return { sql: (strings ?? []).join('?'), values };
}

describe('Query.forumPosts sort', () => {
  it('NEW (the default) orders in Prisma with a unique id tiebreak and no raw query', async () => {
    const { ctx, queryRaw, findMany } = listContext();
    await forumResolvers.Query.forumPosts({}, {}, ctx);
    expect(queryRaw).not.toHaveBeenCalled();
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: [{ isPinned: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
      }),
    );
  });

  it.each(['TOP', 'HOT'] as const)(
    '%s selects the page with one raw query and keeps its order',
    async (sort) => {
      const { ctx, queryRaw, findMany } = listContext([P3, P1, P2]);
      const result = await forumResolvers.Query.forumPosts({}, { sort, limit: 3 }, ctx);

      expect(queryRaw).toHaveBeenCalledOnce();
      expect(findMany).toHaveBeenCalledOnce();
      expect(findMany.mock.calls[0]?.[0]).toMatchObject({
        where: { id: { in: [P3, P1, P2] } },
      });
      expect(result.nodes.map((p) => p.id)).toEqual([P3, P1, P2]);
      expect(result.pageInfo.totalCount).toBe(3);

      const { sql, values } = rawCall(queryRaw);
      expect(values).toContain(sort);
      expect(sql).toContain('"isPinned" DESC');
      expect(sql).toContain('"deletedAt" IS NULL');
      expect(sql).toMatch(/power\(/i);
    },
  );

  it('passes tag and escaped search filters to the raw query', async () => {
    const { ctx, queryRaw } = listContext([]);
    await forumResolvers.Query.forumPosts(
      {},
      { sort: 'TOP', tags: ['algebra'], searchQuery: '50%_of\\x' },
      ctx,
    );
    const { values } = rawCall(queryRaw);
    expect(values).toContainEqual(['algebra']);
    expect(values).toContain('%50\\%\\_of\\\\x%');
  });

  it('passes null filters when no tags or search are given', async () => {
    const { ctx, queryRaw } = listContext([]);
    await forumResolvers.Query.forumPosts({}, { sort: 'HOT' }, ctx);
    const { values } = rawCall(queryRaw);
    // The tag array and the search pattern are bound as SQL NULL wherever
    // they appear, so their IS NULL guards disable both filters.
    expect(values).toContain(null);
    expect(values.some((v) => Array.isArray(v))).toBe(false);
    expect(values.some((v) => typeof v === 'string' && v.startsWith('%'))).toBe(false);
  });

  it('returns no nodes without a second query when the raw page is empty', async () => {
    const { ctx, findMany } = listContext([]);
    const result = await forumResolvers.Query.forumPosts({}, { sort: 'TOP' }, ctx);
    expect(result.nodes).toEqual([]);
    expect(findMany).not.toHaveBeenCalled();
  });

  it('clamps a negative offset to 0', async () => {
    const { ctx, findMany } = listContext();
    const result = await forumResolvers.Query.forumPosts({}, { offset: -10 }, ctx);
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ skip: 0 }));
    expect(result.pageInfo.hasPreviousPage).toBe(false);
  });
});

describe('Query.forumPostsConnection order', () => {
  it('ends the order with a unique id tiebreak', async () => {
    const { ctx, findMany } = listContext();
    await forumResolvers.Query.forumPostsConnection({}, { first: 10 }, ctx);
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: [{ isPinned: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
      }),
    );
  });
});

describe('ForumPost.comments custom path', () => {
  const parent = { id: POST_ID } as Parameters<typeof forumResolvers.ForumPost.comments>[0];

  it('caps limit at 100, clamps a negative offset and orders by createdAt then id', async () => {
    const { ctx, commentFindMany } = listContext();
    await forumResolvers.ForumPost.comments(parent, { limit: 1_000_000, offset: -4 }, ctx);
    expect(commentFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        take: 100,
        skip: 0,
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      }),
    );
  });

  it('raises a limit below 1 to 1', async () => {
    const { ctx, commentFindMany } = listContext();
    await forumResolvers.ForumPost.comments(parent, { limit: 0 }, ctx);
    expect(commentFindMany).toHaveBeenCalledWith(expect.objectContaining({ take: 1 }));
  });
});

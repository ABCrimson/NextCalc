/**
 * Forum post view counting (api-database-types-20).
 *
 * The view bump must finish before the resolver returns: on a serverless
 * runtime the instance may freeze once the response is sent, dropping any
 * write still in flight. Repeat reads by one viewer count once.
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

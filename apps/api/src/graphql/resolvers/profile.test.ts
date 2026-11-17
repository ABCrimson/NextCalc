/**
 * Profile resolvers executed through the real schema.
 *
 * Calling resolvers directly cannot catch drift between what a resolver returns
 * and what the SDL declares, so these tests run operations through
 * makeExecutableSchema(typeDefs, resolvers) — the same shape server.ts builds —
 * with Prisma rows shaped like the database columns (nullable `icon` and
 * `topic`, fractional `score`).
 */

import { createRequire } from 'node:module';
import { makeExecutableSchema } from '@graphql-tools/schema';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../lib/subscription', () => ({
  pubsub: { asyncIterableIterator: vi.fn(), publish: vi.fn() },
  SUBSCRIPTION_EVENTS: {},
  publishWorksheetUpdate: vi.fn(),
  publishUserWorksheetsChanged: vi.fn(),
  publishCalculationCompleted: vi.fn(),
  subscriptionFilters: {},
}));

vi.mock('../../lib/cache', () => ({
  markFirstView: vi.fn().mockResolvedValue(true),
  redisHealthCheck: vi.fn(),
  rateLimit: vi.fn(),
}));

import type { GraphQLContext } from '../../lib/context';
import { typeDefs } from '../schema';
import { resolvers } from './index';
import { profileResolvers } from './profile';

// @graphql-tools/schema loads graphql's CommonJS build under vitest; executing
// with the ESM build would trip graphql's cross-realm instanceof guard.
const { graphql } = createRequire(import.meta.url)('graphql') as typeof import('graphql');

const schema = makeExecutableSchema({ typeDefs, resolvers });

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

function contextWith(prisma: Record<string, unknown>): GraphQLContext {
  return { user, prisma } as unknown as GraphQLContext;
}

describe('userProfile through the schema', () => {
  it('returns an achievement whose icon column is null', async () => {
    const prisma = {
      userProgress: { findUnique: vi.fn().mockResolvedValue({ id: 'up1', userId: 'user1' }) },
      worksheet: { count: vi.fn().mockResolvedValue(0) },
      forumPost: { count: vi.fn().mockResolvedValue(0) },
      calculationHistory: { count: vi.fn().mockResolvedValue(0) },
      userAchievement: {
        findMany: vi.fn().mockResolvedValue([
          {
            earnedAt: NOW,
            achievement: {
              id: 'a1',
              name: 'First Steps',
              description: 'Solve one problem',
              type: 'MILESTONE',
              icon: null,
              points: 10,
              badgeUrl: null,
            },
          },
        ]),
      },
    };

    const result = await graphql({
      schema,
      source: '{ userProfile(userId: "user1") { recentAchievements { id icon points } } }',
      contextValue: contextWith(prisma),
    });

    expect(result.errors).toBeUndefined();
    expect(result.data).toEqual({
      userProfile: { recentAchievements: [{ id: 'a1', icon: null, points: 10 }] },
    });
  });
});

describe('userAnalytics through the schema', () => {
  it('returns a session with a null topic and a fractional score', async () => {
    const findSessions = vi.fn().mockResolvedValue([
      {
        id: 's1',
        topic: null,
        score: 87.5,
        accuracy: 92.25,
        totalTime: 300,
        completedAt: NOW,
      },
    ]);
    const prisma = {
      userProgress: { findUnique: vi.fn().mockResolvedValue({ id: 'up1', userId: 'user1' }) },
      topicProgress: { findMany: vi.fn().mockResolvedValue([]) },
      practiceSession: { findMany: findSessions },
      attempt: { findMany: vi.fn().mockResolvedValue([]) },
    };

    const result = await graphql({
      schema,
      source: `{
        userAnalytics(userId: "user1") {
          accuracyTrend { date accuracy }
          practiceHistory { id topic score accuracy totalTime }
        }
      }`,
      contextValue: contextWith(prisma),
    });

    expect(result.errors).toBeUndefined();
    expect(result.data).toEqual({
      userAnalytics: {
        accuracyTrend: [{ date: '2026-11-01', accuracy: 92.25 }],
        practiceHistory: [{ id: 's1', topic: null, score: 87.5, accuracy: 92.25, totalTime: 300 }],
      },
    });
  });

  it('reads only completed sessions whose score and accuracy are recorded', async () => {
    const findSessions = vi.fn().mockResolvedValue([]);
    const prisma = {
      userProgress: { findUnique: vi.fn().mockResolvedValue({ id: 'up1', userId: 'user1' }) },
      topicProgress: { findMany: vi.fn().mockResolvedValue([]) },
      practiceSession: { findMany: findSessions },
      attempt: { findMany: vi.fn().mockResolvedValue([]) },
    };

    await graphql({
      schema,
      source: '{ userAnalytics(userId: "user1") { practiceHistory { id } } }',
      contextValue: contextWith(prisma),
    });

    expect(findSessions).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          userProgressId: 'up1',
          completedAt: { not: null },
          score: { not: null },
          accuracy: { not: null },
        },
      }),
    );
  });
});

describe('updateProfile validation', () => {
  const run = (input: { name?: string; bio?: string | null }) => {
    const update = vi.fn().mockResolvedValue(user);
    const result = profileResolvers.Mutation.updateProfile(null, { input }, {
      user,
      prisma: { user: { update } },
    } as unknown as GraphQLContext);
    return { update, result };
  };

  it('rejects a 101-character name without writing', async () => {
    const { update, result } = run({ name: 'x'.repeat(101) });
    await expect(result).rejects.toMatchObject({ extensions: { code: 'BAD_USER_INPUT' } });
    expect(update).not.toHaveBeenCalled();
  });

  it('rejects a whitespace-only name without writing', async () => {
    const { update, result } = run({ name: '   ' });
    await expect(result).rejects.toMatchObject({ extensions: { code: 'BAD_USER_INPUT' } });
    expect(update).not.toHaveBeenCalled();
  });

  it('rejects a bio over 500 characters without writing', async () => {
    const { update, result } = run({ bio: 'x'.repeat(501) });
    await expect(result).rejects.toMatchObject({ extensions: { code: 'BAD_USER_INPUT' } });
    expect(update).not.toHaveBeenCalled();
  });

  it('clears the bio when bio is null', async () => {
    const { update, result } = run({ bio: null });
    await result;
    expect(update).toHaveBeenCalledWith({ where: { id: 'user1' }, data: { bio: null } });
  });

  it('writes the trimmed values', async () => {
    const { update, result } = run({ name: '  Ada  ', bio: ' hi ' });
    await result;
    expect(update).toHaveBeenCalledWith({
      where: { id: 'user1' },
      data: { name: 'Ada', bio: 'hi' },
    });
  });
});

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

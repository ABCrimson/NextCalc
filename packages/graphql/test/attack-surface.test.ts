/**
 * Attack-surface integration suite.
 *
 * Builds the production server with createApolloServer() and runs each known
 * attack query through ApolloServer.executeOperation, once as an anonymous
 * caller and once as a signed-in USER who owns none of the data. An in-memory
 * Prisma double sits behind the real DataLoaders, so field resolvers, the
 * cost and depth guard, schema nullability and error formatting all run as
 * they do in production. Each test asserts the defended outcome; the owner
 * controls prove the double serves the private rows the attacks look for.
 */

import type { PrismaClient, User } from '@nextcalc/database';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const cacheSpies = vi.hoisted(() => ({
  redisHealthCheck: vi.fn(),
}));

vi.mock('../src/lib/cache', () => ({
  redis: null,
  queryCache: { invalidateByPrefix: vi.fn().mockResolvedValue(undefined) },
  markFirstView: vi.fn().mockResolvedValue(true),
  redisHealthCheck: cacheSpies.redisHealthCheck,
  rateLimit: vi.fn().mockResolvedValue({ allowed: true, remaining: 99, resetAt: new Date() }),
}));

vi.mock('../src/lib/logger', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import type { GraphQLContext } from '../src/lib/context';
import { createDataLoaders } from '../src/lib/dataloaders';
import { MAX_QUERY_COMPLEXITY } from '../src/plugins/performance-monitoring';
import { createApolloServer } from '../src/server';

// ---------------------------------------------------------------------------
// In-memory Prisma double
// ---------------------------------------------------------------------------

type Row = Record<string, unknown>;

/**
 * Matches the subset of Prisma `where` shapes the resolvers and loaders on
 * these paths use: equality, `{ in }` and `{ not }`. Relation filters, ranges
 * and OR/AND/NOT are not evaluated (they pass), which only ever widens what
 * the double returns, so a defended outcome cannot come from the double.
 */
function matches(row: Row, where: Row | undefined): boolean {
  if (!where) return true;
  return Object.entries(where).every(([key, cond]) => {
    if (key === 'OR' || key === 'AND' || key === 'NOT') return true;
    if (cond !== null && typeof cond === 'object' && !(cond instanceof Date)) {
      if ('in' in cond && Array.isArray(cond.in)) return cond.in.includes(row[key]);
      if ('not' in cond) return row[key] !== cond.not;
      return true;
    }
    return row[key] === cond;
  });
}

function table(rows: Row[]) {
  return {
    findMany: vi.fn(async (args?: { where?: Row; take?: number; skip?: number }) => {
      const found = rows.filter((r) => matches(r, args?.where));
      const skip = args?.skip ?? 0;
      return args?.take === undefined ? found.slice(skip) : found.slice(skip, skip + args.take);
    }),
    findUnique: vi.fn(
      async (args: { where: Row }) => rows.find((r) => matches(r, args.where)) ?? null,
    ),
    count: vi.fn(
      async (args?: { where?: Row }) => rows.filter((r) => matches(r, args?.where)).length,
    ),
    groupBy: vi.fn(async () => []),
  };
}

// Real cuid2 ids (Prisma's @default(cuid(2))): 24 characters, starting with a letter.
const OWNER_ID = 'tz4a98xxat96iws9zmbrgj3a';
const ATTACKER_ID = 'pfh0haxfpzowht3oi213cqos';
const ADMIN_ID = 'nc6bzmkmd014706rfda898to';
const POST_ID = 'h4m2kq9w0vx7n3c8b1z5r6ty';
const COMMENT_ID = 'wq8r2m5n7b3v9c1x4z6l0kjh';
const FOLDER_ID = 'gd3f6h9j2k5l8m1n4p7q0rst';
const PUBLIC_WS = 'yb7n4m1q8w5e2r9t6u3i0opa';
const PRIVATE_WS = 'ke2r5t8y1u4i7o0p3a6s9dfg';
const PROGRESS_ID = 'mx5c8v1b4n7m0q3w6e9r2tyu';
const SESSION_FULL = 'ra9s2d5f8g1h4j7k0l3z6xcv';
const SESSION_PARTIAL = 'jq1w4e7r0t3y6u9i2o5p8asd';
const ACHIEVEMENT_ID = 'bv6n9m2q5w8e1r4t7y0u3iop';
const SHARED_CALC_ID = 'lc0x3v6b9n2m5q8w1e4r7tyu';

const NOW = new Date('2026-11-16T00:00:00.000Z');
const PRIVATE_SECRET = 'private-content-of-the-owner';
const DB_ERROR = 'connect ECONNREFUSED db.internal.example:5432';

const user = (id: string, role: 'USER' | 'ADMIN' = 'USER'): User => ({
  id,
  email: `${id}@example.com`,
  emailVerified: null,
  name: id,
  image: null,
  bio: null,
  role,
  tokenVersion: 0,
  createdAt: NOW,
  updatedAt: NOW,
});

const OWNER = user(OWNER_ID);
const ATTACKER = user(ATTACKER_ID);
const ADMIN = user(ADMIN_ID, 'ADMIN');

const worksheet = (id: string, visibility: 'PUBLIC' | 'PRIVATE', secret: string): Row => ({
  id,
  title: `title-${id}`,
  description: null,
  content: [{ id: `cell-${id}`, kind: 'text', content: secret, createdAt: 1, updatedAt: 1 }],
  visibility,
  views: 0,
  version: 0,
  folderId: FOLDER_ID,
  userId: OWNER_ID,
  createdAt: NOW,
  updatedAt: NOW,
  deletedAt: null,
});

/** Fresh delegates and rows for one test. */
const makePrisma = () => ({
  user: table([OWNER, ATTACKER, ADMIN]),
  forumPost: table([
    {
      id: POST_ID,
      title: 'post',
      content: 'body',
      tags: [],
      views: 0,
      isPinned: false,
      isClosed: false,
      userId: OWNER_ID,
      createdAt: NOW,
      updatedAt: NOW,
      deletedAt: null,
    },
  ]),
  comment: table([
    {
      id: COMMENT_ID,
      content: 'comment',
      postId: POST_ID,
      parentId: null,
      userId: OWNER_ID,
      createdAt: NOW,
      updatedAt: NOW,
      deletedAt: null,
    },
  ]),
  folder: table([
    {
      id: FOLDER_ID,
      name: 'owner-folder',
      description: null,
      parentId: null,
      userId: OWNER_ID,
      createdAt: NOW,
      updatedAt: NOW,
    },
  ]),
  worksheet: table([
    worksheet(PUBLIC_WS, 'PUBLIC', 'public-content'),
    worksheet(PRIVATE_WS, 'PRIVATE', PRIVATE_SECRET),
  ]),
  worksheetShare: table([
    {
      id: 'share-1',
      worksheetId: PUBLIC_WS,
      sharedWith: 'collaborator@example.com',
      permission: 'VIEW',
      createdAt: NOW,
    },
  ]),
  userProgress: table([
    {
      id: PROGRESS_ID,
      userId: OWNER_ID,
      problemsSolved: 3,
      totalPoints: 40,
      streak: 1,
      longestStreak: 2,
      level: 1,
      experience: 40,
      lastActive: NOW,
    },
  ]),
  userAchievement: table([
    {
      id: 'ua-1',
      userProgressId: PROGRESS_ID,
      earnedAt: NOW,
      achievement: {
        id: ACHIEVEMENT_ID,
        name: 'First steps',
        description: 'Solve a problem',
        type: 'MILESTONE',
        icon: null,
        points: 10,
        badgeUrl: null,
      },
    },
  ]),
  topicProgress: table([]),
  practiceSession: table([
    // Topic drawn from all topics (null) and a fractional score.
    {
      id: SESSION_FULL,
      userProgressId: PROGRESS_ID,
      topic: null,
      score: 87.5,
      accuracy: 0.875,
      totalTime: 120,
      completedAt: NOW,
    },
    // Completed without a recorded accuracy.
    {
      id: SESSION_PARTIAL,
      userProgressId: PROGRESS_ID,
      topic: null,
      score: 87.5,
      accuracy: null,
      totalTime: 60,
      completedAt: NOW,
    },
  ]),
  attempt: table([]),
  calculationHistory: table([]),
  sharedCalculation: table([
    {
      id: SHARED_CALC_ID,
      shortCode: 'Ab3dE5fG',
      latex: 'x^2',
      expression: 'x^2',
      title: null,
      description: null,
      result: null,
      createdAt: NOW,
      expiresAt: null,
      userId: OWNER_ID,
      user: { id: OWNER_ID, name: OWNER_ID, image: null },
    },
  ]),
  upvote: table([]),
  $queryRaw: vi.fn().mockRejectedValue(new Error(DB_ERROR)),
});

let prisma: ReturnType<typeof makePrisma>;

beforeEach(() => {
  cacheSpies.redisHealthCheck.mockResolvedValue({
    status: 'unhealthy',
    latency: 3,
    error: 'getaddrinfo ENOTFOUND redis.internal.example',
  });
  prisma = makePrisma();
});

function makeContext(viewer: User | null): GraphQLContext {
  // The double implements only the delegates these operations reach.
  const client = prisma as unknown as PrismaClient;
  return {
    user: viewer,
    prisma: client,
    loaders: createDataLoaders(client),
    req: { headers: {}, ip: '203.0.113.7' },
  };
}

async function run(query: string, viewer: User | null, variables?: Record<string, unknown>) {
  const server = createApolloServer();
  const response = await server.executeOperation(
    { query, ...(variables ? { variables } : {}) },
    { contextValue: makeContext(viewer) },
  );
  if (response.body.kind !== 'single') throw new Error('expected a single result');
  return response.body.singleResult;
}

const errorCodes = (result: Awaited<ReturnType<typeof run>>) =>
  (result.errors ?? []).map((e) => e.extensions?.['code']);

const attackers: ReadonlyArray<[string, User | null]> = [
  ['anonymous', null],
  ['a signed-in non-owner', ATTACKER],
];

// ---------------------------------------------------------------------------
// api-database-types-02 — User.email on author edges and user(id)
// ---------------------------------------------------------------------------

describe('User.email is hidden from everyone but the user and admins (api-database-types-02)', () => {
  const viaForumAuthor = '{ forumPosts { nodes { user { id email } } } }';
  const viaCommentAuthor = `{ comments(postId: "${POST_ID}") { user { id email } } }`;
  const viaUserQuery = `{ user(id: "${OWNER_ID}") { id email } }`;

  it.each(attackers)('forumPosts author email is null for %s', async (_label, viewer) => {
    const result = await run(viaForumAuthor, viewer);
    expect(result.errors).toBeUndefined();
    expect(result.data).toEqual({
      forumPosts: { nodes: [{ user: { id: OWNER_ID, email: null } }] },
    });
  });

  it.each(attackers)('comments author email is null for %s', async (_label, viewer) => {
    const result = await run(viaCommentAuthor, viewer);
    expect(result.errors).toBeUndefined();
    expect(result.data).toEqual({ comments: [{ user: { id: OWNER_ID, email: null } }] });
  });

  it.each(attackers)('user(id) reveals no email to %s', async (_label, viewer) => {
    const result = await run(viaUserQuery, viewer);
    expect(result.data).toEqual({ user: null });
    expect(errorCodes(result)).toEqual(['FORBIDDEN']);
    expect(JSON.stringify(result)).not.toContain(OWNER.email);
  });

  it('the author sees their own email on the same edge (control)', async () => {
    const result = await run(viaForumAuthor, OWNER);
    expect(result.data).toEqual({
      forumPosts: { nodes: [{ user: { id: OWNER_ID, email: OWNER.email } }] },
    });
  });
});

// ---------------------------------------------------------------------------
// api-database-types-01 — private worksheets through folder traversal
// ---------------------------------------------------------------------------

describe('field traversal reaches no PRIVATE worksheet (api-database-types-01)', () => {
  const viaAuthorFolders =
    '{ forumPosts { nodes { user { folders { worksheets { id content } } } } } }';
  const viaWorksheetFolder =
    '{ publicWorksheets { nodes { id folder { worksheets { id content } } } } }';

  it.each(attackers)('forumPosts → user → folders is empty for %s', async (_label, viewer) => {
    const result = await run(viaAuthorFolders, viewer);
    expect(result.errors).toBeUndefined();
    expect(result.data).toEqual({ forumPosts: { nodes: [{ user: { folders: [] } }] } });
    expect(JSON.stringify(result)).not.toContain(PRIVATE_SECRET);
  });

  it.each(attackers)('publicWorksheets → folder is null for %s', async (_label, viewer) => {
    const result = await run(viaWorksheetFolder, viewer);
    expect(result.errors).toBeUndefined();
    expect(result.data).toEqual({ publicWorksheets: { nodes: [{ id: PUBLIC_WS, folder: null }] } });
    expect(JSON.stringify(result)).not.toContain(PRIVATE_SECRET);
  });

  it('the owner reaches the private worksheet on the same paths (control)', async () => {
    for (const query of [viaAuthorFolders, viaWorksheetFolder]) {
      const result = await run(query, OWNER);
      expect(result.errors).toBeUndefined();
      expect(JSON.stringify(result.data)).toContain(PRIVATE_SECRET);
    }
  });
});

// ---------------------------------------------------------------------------
// api-database-types-07 — share recipients on public worksheets
// ---------------------------------------------------------------------------

describe('Worksheet.shares is empty for non-owners (api-database-types-07)', () => {
  const query = '{ publicWorksheets { nodes { shares { sharedWith permission } } } }';

  it.each(attackers)('publicWorksheets shares is [] for %s', async (_label, viewer) => {
    const result = await run(query, viewer);
    expect(result.errors).toBeUndefined();
    expect(result.data).toEqual({ publicWorksheets: { nodes: [{ shares: [] }] } });
  });

  it('the owner sees the recipients (control)', async () => {
    const result = await run(query, OWNER);
    expect(result.data).toEqual({
      publicWorksheets: {
        nodes: [{ shares: [{ sharedWith: 'collaborator@example.com', permission: 'VIEW' }] }],
      },
    });
  });
});

// ---------------------------------------------------------------------------
// api-database-types-10 — fragment cost and unbounded limits
// ---------------------------------------------------------------------------

describe('cost guard and page caps (api-database-types-10)', () => {
  // 100 posts × 100 comments × 100 replies, hidden behind a named fragment.
  const viaFragment = /* GraphQL */ `
    query {
      forumPosts(limit: 100) { nodes { ...Thread } }
    }
    fragment Thread on ForumPost {
      comments(limit: 100) { replies(limit: 100) { id content user { name } } }
    }
  `;
  const nestedHugeLimit = `{
    comments(postId: "${POST_ID}", limit: 1000000) {
      id replies(limit: 1000000) { id replies(limit: 1000000) { id content } }
    }
  }`;
  const flatHugeLimit = `{ comments(postId: "${POST_ID}", limit: 1000000) { id } }`;

  it.each(attackers)(
    'rejects a named-fragment fan-out before execution for %s',
    async (_label, viewer) => {
      const result = await run(viaFragment, viewer);
      expect(result.data).toBeUndefined();
      expect(errorCodes(result)).toEqual(['GRAPHQL_VALIDATION_FAILED']);
      expect(result.errors?.[0]?.extensions?.['complexity']).toBeGreaterThan(MAX_QUERY_COMPLEXITY);
      expect(prisma.forumPost.findMany).not.toHaveBeenCalled();
    },
  );

  it.each(attackers)(
    'rejects nested comments(limit: 1000000) before execution for %s',
    async (_label, viewer) => {
      const result = await run(nestedHugeLimit, viewer);
      expect(result.data).toBeUndefined();
      expect(errorCodes(result)).toEqual(['GRAPHQL_VALIDATION_FAILED']);
      expect(prisma.comment.findMany).not.toHaveBeenCalled();
    },
  );

  it.each(attackers)(
    'caps a flat comments(limit: 1000000) at 100 rows for %s',
    async (_label, viewer) => {
      const result = await run(flatHugeLimit, viewer);
      expect(result.errors).toBeUndefined();
      expect(prisma.comment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ take: 100, skip: 0 }),
      );
    },
  );
});

// ---------------------------------------------------------------------------
// api-database-types-11 — nullable Prisma columns behind profile fields
// ---------------------------------------------------------------------------

describe('profile queries resolve nullable columns (api-database-types-11)', () => {
  const analytics = `{
    userAnalytics(userId: "${OWNER_ID}") {
      accuracyTrend { date accuracy }
      practiceHistory { id topic score accuracy totalTime completedAt }
      topicMastery { topic }
      streakHistory { date }
    }
  }`;
  const profile = `{
    userProfile(userId: "${OWNER_ID}") {
      user { id email }
      progress { id problemsSolved }
      recentAchievements { id name icon points badgeUrl }
      worksheetCount forumPostCount calculationCount
    }
  }`;

  it('userAnalytics returns a null-topic, 87.5-score session without errors', async () => {
    const result = await run(analytics, OWNER);
    expect(result.errors).toBeUndefined();
    expect(result.data).toEqual({
      userAnalytics: {
        accuracyTrend: [{ date: '2026-11-16', accuracy: 0.875 }],
        practiceHistory: [
          {
            id: SESSION_FULL,
            topic: null,
            score: 87.5,
            accuracy: 0.875,
            totalTime: 120,
            // graphql-scalars' DateTime serializes to a Date; JSON encoding makes it ISO text.
            completedAt: NOW,
          },
        ],
        topicMastery: [],
        streakHistory: [],
      },
    });
    // The resolver asks the database to skip sessions without a score or accuracy.
    expect(prisma.practiceSession.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ score: { not: null }, accuracy: { not: null } }),
      }),
    );
  });

  it('userProfile returns an achievement with a null icon without errors', async () => {
    const result = await run(profile, OWNER);
    expect(result.errors).toBeUndefined();
    expect(result.data).toEqual({
      userProfile: {
        user: { id: OWNER_ID, email: OWNER.email },
        progress: { id: PROGRESS_ID, problemsSolved: 3 },
        recentAchievements: [
          { id: ACHIEVEMENT_ID, name: 'First steps', icon: null, points: 10, badgeUrl: null },
        ],
        worksheetCount: 2,
        forumPostCount: 1,
        calculationCount: 0,
      },
    });
  });

  it.each([
    ['anonymous', null, 'UNAUTHENTICATED'],
    ['a signed-in non-owner', ATTACKER, 'FORBIDDEN'],
  ] as const)('profile data of another user is refused to %s', async (_label, viewer, code) => {
    for (const query of [analytics, profile]) {
      const result = await run(query, viewer);
      expect(errorCodes(result)).toEqual([code]);
      expect(JSON.stringify(result)).not.toContain(OWNER.email);
    }
  });
});

// ---------------------------------------------------------------------------
// api-database-types-26 — health leaks driver errors
// ---------------------------------------------------------------------------

describe('health hides driver errors from non-admins (api-database-types-26)', () => {
  const query = '{ health { status database { status error } redis { status error } version } }';

  it.each(attackers)('health returns no error strings to %s', async (_label, viewer) => {
    const result = await run(query, viewer);
    expect(result.errors).toBeUndefined();
    expect(result.data).toMatchObject({
      health: {
        status: 'unhealthy',
        database: { status: 'unhealthy', error: null },
        redis: { status: 'unhealthy', error: null },
      },
    });
  });

  it('an admin sees the driver errors (control)', async () => {
    const result = await run(query, ADMIN);
    expect(result.data).toMatchObject({
      health: { database: { error: DB_ERROR }, redis: { error: expect.any(String) } },
    });
  });
});

// ---------------------------------------------------------------------------
// shared-calculation.ts — executed through the server
// ---------------------------------------------------------------------------

describe('sharedCalculation through the server', () => {
  it.each(attackers)('returns the share with a PublicUser author to %s', async (_label, viewer) => {
    const result = await run(
      '{ sharedCalculation(shortCode: "Ab3dE5fG") { shortCode latex user { id name image } } }',
      viewer,
    );
    expect(result.errors).toBeUndefined();
    expect(result.data).toEqual({
      sharedCalculation: {
        shortCode: 'Ab3dE5fG',
        latex: 'x^2',
        user: { id: OWNER_ID, name: OWNER_ID, image: null },
      },
    });
  });

  it('PublicUser has no email field to select', async () => {
    const result = await run(
      '{ sharedCalculation(shortCode: "Ab3dE5fG") { user { email } } }',
      null,
    );
    expect(result.data).toBeUndefined();
    expect(errorCodes(result)).toEqual(['GRAPHQL_VALIDATION_FAILED']);
  });
});

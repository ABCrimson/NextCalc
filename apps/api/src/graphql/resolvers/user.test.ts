/**
 * User field tests at the operation level.
 *
 * Runs real operations through ApolloServer.executeOperation against the
 * production schema, with an in-memory Prisma double behind the real
 * DataLoaders. A User is reachable from public author edges, so the tests
 * assert on what a whole query returns to a given viewer.
 */

import type { PrismaClient, User } from '@nextcalc/database';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../lib/cache', () => ({
  redis: null,
  queryCache: { invalidateByPrefix: vi.fn().mockResolvedValue(undefined) },
  markFirstView: vi.fn().mockResolvedValue(true),
  redisHealthCheck: vi.fn().mockResolvedValue({ status: 'healthy', latency: 1 }),
  rateLimit: vi.fn().mockResolvedValue({ allowed: true, remaining: 99, resetAt: new Date() }),
}));

vi.mock('../../lib/logger', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import type { GraphQLContext } from '../../lib/context';
import { createDataLoaders } from '../../lib/dataloaders';
import { createApolloServer } from '../../server';

type Row = Record<string, unknown>;

/** Matches the subset of Prisma `where` shapes the user and forum paths use. */
function matches(row: Row, where: Row | undefined): boolean {
  if (!where) return true;
  return Object.entries(where).every(([key, cond]) => {
    if (cond !== null && typeof cond === 'object' && !(cond instanceof Date)) {
      const c = cond as { in?: unknown[] };
      return c.in ? c.in.includes(row[key]) : true;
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
  };
}

const NOW = new Date('2026-11-16T00:00:00.000Z');

const AUTHOR_ID = 'tz4a98xxat96iws9zmbrgj3a';
const OTHER_ID = 'pfh0haxfpzowht3oi213cqos';
const ADMIN_ID = 'nc6bzmkmd014706rfda898to';
const POST_ID = 'h4m2kq9w0vx7n3c8b1z5r6ty';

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

let db: { user: Row[]; forumPost: Row[] };
let prisma: {
  user: ReturnType<typeof table>;
  forumPost: ReturnType<typeof table>;
  $queryRaw: ReturnType<typeof vi.fn>;
};

beforeEach(() => {
  db = {
    user: [user(AUTHOR_ID), user(OTHER_ID), user(ADMIN_ID, 'ADMIN')],
    forumPost: [
      {
        id: POST_ID,
        title: 'post',
        content: 'body',
        tags: [],
        views: 0,
        isPinned: false,
        isClosed: false,
        userId: AUTHOR_ID,
        createdAt: NOW,
        updatedAt: NOW,
        deletedAt: null,
      },
    ],
  };
  prisma = {
    user: table(db.user),
    forumPost: table(db.forumPost),
    $queryRaw: vi.fn().mockResolvedValue([{ total: 7 }]),
  };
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

// ---------------------------------------------------------------------------
// api-database-types-02 — User.email on public author edges
// ---------------------------------------------------------------------------

describe('User.email visibility (api-database-types-02)', () => {
  const viaForumAuthor = /* GraphQL */ `
    query {
      forumPosts {
        nodes { user { id email } }
      }
    }
  `;
  const byId = /* GraphQL */ `
    query ($id: ID!) {
      user(id: $id) { id email }
    }
  `;

  it('anonymous readers get a null email on forum post authors', async () => {
    const result = await run(viaForumAuthor, null);
    expect(result.errors).toBeUndefined();
    expect(result.data).toEqual({
      forumPosts: { nodes: [{ user: { id: AUTHOR_ID, email: null } }] },
    });
  });

  it('another signed-in user gets a null email on forum post authors', async () => {
    const result = await run(viaForumAuthor, user(OTHER_ID));
    expect(result.errors).toBeUndefined();
    expect(JSON.stringify(result.data)).not.toContain(`${AUTHOR_ID}@example.com`);
  });

  it('the author sees their own email on their post', async () => {
    const result = await run(viaForumAuthor, user(AUTHOR_ID));
    expect(result.data).toEqual({
      forumPosts: { nodes: [{ user: { id: AUTHOR_ID, email: `${AUTHOR_ID}@example.com` } }] },
    });
  });

  it('an admin sees the email on author edges and on user(id)', async () => {
    const edge = await run(viaForumAuthor, user(ADMIN_ID, 'ADMIN'));
    expect(JSON.stringify(edge.data)).toContain(`${AUTHOR_ID}@example.com`);

    const direct = await run(byId, user(ADMIN_ID, 'ADMIN'), { id: AUTHOR_ID });
    expect(direct.errors).toBeUndefined();
    expect(direct.data).toEqual({ user: { id: AUTHOR_ID, email: `${AUTHOR_ID}@example.com` } });
  });

  it('user(id) by another user or anonymously never returns the email', async () => {
    for (const viewer of [null, user(OTHER_ID)]) {
      const result = await run(byId, viewer, { id: AUTHOR_ID });
      expect(JSON.stringify(result)).not.toContain(`${AUTHOR_ID}@example.com`);
      expect(result.data?.['user'] ?? null).toBeNull();
    }
  });

  it('me returns the viewer’s own email', async () => {
    const result = await run('query { me { id email } }', user(AUTHOR_ID));
    expect(result.errors).toBeUndefined();
    expect(result.data).toEqual({ me: { id: AUTHOR_ID, email: `${AUTHOR_ID}@example.com` } });
  });
});

// ---------------------------------------------------------------------------
// outside A054.0 — profile counters
// ---------------------------------------------------------------------------

describe('User.forumPostCount and User.totalUpvotes', () => {
  it('forumPostCount counts only posts that are not deleted', async () => {
    db.forumPost.push({ ...db.forumPost[0], id: 'qz8x1c4v7b2n5m9k3j6h0g1f', deletedAt: NOW });
    const result = await run('query { me { forumPostCount } }', user(AUTHOR_ID));
    expect(result.errors).toBeUndefined();
    expect(result.data).toEqual({ me: { forumPostCount: 1 } });
    expect(prisma.forumPost.count).toHaveBeenCalledWith({
      where: { userId: AUTHOR_ID, deletedAt: null },
    });
  });

  it('totalUpvotes returns the raw count for the user’s live posts', async () => {
    const result = await run('query { me { totalUpvotes } }', user(AUTHOR_ID));
    expect(result.errors).toBeUndefined();
    expect(result.data).toEqual({ me: { totalUpvotes: 7 } });

    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    const [strings, ...values] = prisma.$queryRaw.mock.calls[0] ?? [];
    const sql = (strings as readonly string[]).join('?');
    expect(sql).toContain('FROM upvotes u JOIN forum_posts p ON p.id = u."targetId"');
    expect(sql).toContain(`u."targetType" = 'POST'`);
    expect(sql).toContain('p."deletedAt" IS NULL');
    // The user id travels as a bound parameter, never spliced into the SQL text.
    expect(values).toEqual([AUTHOR_ID]);
    expect(sql).not.toContain(AUTHOR_ID);
  });

  it('totalUpvotes is 0 when the query returns no row', async () => {
    prisma.$queryRaw.mockResolvedValueOnce([]);
    const result = await run('query { me { totalUpvotes } }', user(AUTHOR_ID));
    expect(result.data).toEqual({ me: { totalUpvotes: 0 } });
  });
});

// ---------------------------------------------------------------------------
// api-database-types-10 — uncapped list arguments on User fields
// ---------------------------------------------------------------------------

describe('User list arguments are clamped (api-database-types-10)', () => {
  it('forumPosts(limit: 1000000) asks Prisma for at most 100 rows', async () => {
    const result = await run('query { me { forumPosts(limit: 1000000) { id } } }', user(AUTHOR_ID));
    expect(result.errors).toBeUndefined();
    expect(prisma.forumPost.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ take: 100, skip: 0 }),
    );
  });

  it('forumPosts with a negative offset starts at row 0', async () => {
    await run('query { me { forumPosts(limit: 5, offset: -3) { id } } }', user(AUTHOR_ID));
    expect(prisma.forumPost.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ take: 5, skip: 0 }),
    );
  });

  it('worksheets(limit: 1000000) asks Prisma for at most 100 rows', async () => {
    const worksheet = table([]);
    Object.assign(prisma, { worksheet });
    const result = await run('query { me { worksheets(limit: 1000000) { id } } }', user(AUTHOR_ID));
    expect(result.errors).toBeUndefined();
    expect(worksheet.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ take: 100, skip: 0 }),
    );
  });

  it('worksheets(limit: 0) asks for at least one row instead of falling back to 20', async () => {
    const worksheet = table([]);
    Object.assign(prisma, { worksheet });
    await run('query { me { worksheets(limit: 0) { id } } }', user(AUTHOR_ID));
    expect(worksheet.findMany).toHaveBeenCalledWith(expect.objectContaining({ take: 1 }));
  });
});

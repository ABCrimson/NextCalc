/**
 * Worksheet access-control tests at the operation level.
 *
 * Runs real operations through ApolloServer.executeOperation (queries) and
 * graphql-js `subscribe` (subscriptions) against the production schema, with
 * an in-memory Prisma double behind the real DataLoaders. Field traversal is
 * the attack surface here, so resolver-by-resolver unit calls are not enough:
 * the tests assert on what a whole query returns to a given viewer.
 */

import { createRequire } from 'node:module';
import type { ExecutionResult } from 'graphql';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const cacheSpies = vi.hoisted(() => ({
  /** Sentinel: no mutation may pay a keyspace SCAN for a cache nothing reads. */
  invalidateByPrefix: vi.fn().mockResolvedValue(undefined),
  /** In-memory stand-in for the Redis SET NX view-dedupe marker. */
  seenViews: new Set<string>(),
}));

vi.mock('../../lib/cache', () => ({
  redis: null,
  queryCache: { invalidateByPrefix: cacheSpies.invalidateByPrefix },
  markFirstView: vi.fn(async (key: string) => {
    if (cacheSpies.seenViews.has(key)) return false;
    cacheSpies.seenViews.add(key);
    return true;
  }),
  redisHealthCheck: vi.fn().mockResolvedValue({ status: 'healthy', latency: 1 }),
  rateLimit: vi.fn().mockResolvedValue({ allowed: true, remaining: 99, resetAt: new Date() }),
}));

vi.mock('../../lib/logger', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import type { PrismaClient, User } from '@nextcalc/database';
import type { GraphQLContext } from '../../lib/context';
import { createDataLoaders } from '../../lib/dataloaders';
import { publishWorksheetUpdate } from '../../lib/subscription';
import { createApolloServer, schema } from '../../server';

// The schema is built by @graphql-tools, which Vitest loads as an external
// Node module, so it carries Node's copy of graphql-js. Subscribing with the
// copy Vite transforms for this file would fail graphql's cross-realm check;
// require() resolves the same copy the schema came from.
const { parse, subscribe } = createRequire(import.meta.url)('graphql') as typeof import('graphql');

// ---------------------------------------------------------------------------
// In-memory Prisma double
// ---------------------------------------------------------------------------

type Row = Record<string, unknown>;

/** Matches the subset of Prisma `where` shapes the resolvers and loaders use. */
function matches(row: Row, where: Row | undefined): boolean {
  if (!where) return true;
  return Object.entries(where).every(([key, cond]) => {
    if (key === 'OR' || key === 'AND' || key === 'NOT') return true;
    if (cond !== null && typeof cond === 'object' && !(cond instanceof Date)) {
      const c = cond as { in?: unknown[]; not?: unknown };
      if (c.in) return c.in.includes(row[key]);
      if ('not' in c) return row[key] !== c.not;
      return true;
    }
    return row[key] === cond;
  });
}

function table(rows: Row[]) {
  return {
    findMany: vi.fn(async (args?: { where?: Row; take?: number }) => {
      const found = rows.filter((r) => matches(r, args?.where));
      return args?.take ? found.slice(0, args.take) : found;
    }),
    findUnique: vi.fn(async (args: { where: Row; include?: Record<string, boolean> }) => {
      const row = rows.find((r) => matches(r, args.where));
      if (!row) return null;
      if (args.include?.['shares']) {
        return { ...row, shares: db.worksheetShare.filter((s) => s['worksheetId'] === row['id']) };
      }
      return row;
    }),
    findFirst: vi.fn(async (args?: { where?: Row }) => {
      return rows.find((r) => matches(r, args?.where)) ?? null;
    }),
    count: vi.fn(
      async (args?: { where?: Row }) => rows.filter((r) => matches(r, args?.where)).length,
    ),
    update: vi.fn(async (args: { where: Row; data: Row }) => {
      const row = rows.find((r) => matches(r, args.where));
      if (!row) throw new Error('not found');
      for (const [k, v] of Object.entries(args.data)) {
        if (v !== null && typeof v === 'object' && 'increment' in v) {
          row[k] = (row[k] as number) + (v as { increment: number }).increment;
        } else {
          row[k] = v;
        }
      }
      return { ...row };
    }),
    updateMany: vi.fn(async (args: { where: Row; data: Row }) => {
      const found = rows.filter((r) => matches(r, args.where));
      for (const row of found) {
        for (const [k, v] of Object.entries(args.data)) {
          if (v !== null && typeof v === 'object' && 'increment' in v) {
            row[k] = (row[k] as number) + (v as { increment: number }).increment;
          } else {
            row[k] = v;
          }
        }
      }
      return { count: found.length };
    }),
  };
}

const NOW = new Date('2026-11-16T00:00:00.000Z');

const OWNER_ID = 'clh4k2x3w0000qzrmowner001';
const ATTACKER_ID = 'clh4k2x3w0000qzrmattack01';
const COLLAB_ID = 'clh4k2x3w0000qzrmcollab01';
const ADMIN_ID = 'clh4k2x3w0000qzrmadmin001';
const OWNER_FOLDER = 'clh4k2x3w0003qzrmfold0001';
const ATTACKER_FOLDER = 'clh4k2x3w0003qzrmfold0002';
const PUBLIC_WS = 'clh4k2x3w0005qzrmwspub001';
const PRIVATE_WS = 'clh4k2x3w0005qzrmwspriv01';
const ATTACKER_WS = 'clh4k2x3w0005qzrmwsatk001';

const user = (id: string, role: 'USER' | 'ADMIN' = 'USER'): User =>
  ({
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
  }) as User;

const worksheet = (id: string, userId: string, visibility: string, folderId: string | null) => ({
  id,
  title: `title-${id}`,
  description: null,
  content: [
    { id: `cell-${id}`, kind: 'text', content: `content-${id}`, createdAt: 1, updatedAt: 1 },
  ],
  visibility,
  views: 0,
  version: 0,
  folderId,
  userId,
  createdAt: NOW,
  updatedAt: NOW,
  deletedAt: null,
});

let db: {
  user: Row[];
  folder: Row[];
  worksheet: Row[];
  worksheetShare: Row[];
};

function makePrisma(): PrismaClient {
  return {
    user: table(db.user),
    folder: table(db.folder),
    worksheet: table(db.worksheet),
    worksheetShare: {
      ...table(db.worksheetShare),
      // Enforces @@unique([worksheetId, sharedWith]) as PostgreSQL would.
      create: vi.fn(async (args: { data: Row }) => {
        const clash = db.worksheetShare.some(
          (s) =>
            s['worksheetId'] === args.data['worksheetId'] &&
            s['sharedWith'] === args.data['sharedWith'],
        );
        if (clash) throw Object.assign(new Error('Unique constraint failed'), { code: 'P2002' });
        const row = { id: `share-${db.worksheetShare.length + 1}`, createdAt: NOW, ...args.data };
        db.worksheetShare.push(row);
        return { ...row };
      }),
    },
    auditLog: { create: vi.fn(async (args: { data: Row }) => args.data) },
  } as unknown as PrismaClient;
}

function makeContext(viewer: User | null, ip = '203.0.113.7'): GraphQLContext {
  const prisma = makePrisma();
  return { user: viewer, prisma, loaders: createDataLoaders(prisma), req: { headers: {}, ip } };
}

beforeEach(() => {
  cacheSpies.invalidateByPrefix.mockClear();
  cacheSpies.seenViews.clear();
  db = {
    user: [user(OWNER_ID), user(ATTACKER_ID), user(COLLAB_ID), user(ADMIN_ID, 'ADMIN')],
    folder: [
      {
        id: OWNER_FOLDER,
        name: 'owner-folder',
        description: null,
        parentId: null,
        userId: OWNER_ID,
        createdAt: NOW,
        updatedAt: NOW,
      },
      {
        id: ATTACKER_FOLDER,
        name: 'attacker-folder',
        description: null,
        parentId: null,
        userId: ATTACKER_ID,
        createdAt: NOW,
        updatedAt: NOW,
      },
    ],
    worksheet: [
      worksheet(PUBLIC_WS, OWNER_ID, 'PUBLIC', OWNER_FOLDER),
      worksheet(PRIVATE_WS, OWNER_ID, 'PRIVATE', OWNER_FOLDER),
      worksheet(ATTACKER_WS, ATTACKER_ID, 'PRIVATE', ATTACKER_FOLDER),
    ],
    worksheetShare: [
      {
        id: 'share-1',
        worksheetId: PUBLIC_WS,
        sharedWith: 'collaborator@example.com',
        permission: 'VIEW',
        createdAt: NOW,
      },
      {
        id: 'share-2',
        worksheetId: PRIVATE_WS,
        sharedWith: `${COLLAB_ID}@example.com`,
        permission: 'VIEW',
        createdAt: NOW,
      },
    ],
  };
});

async function run(
  query: string,
  viewer: User | null,
  variables?: Record<string, unknown>,
  ip?: string,
) {
  const server = createApolloServer();
  const response = await server.executeOperation(
    { query, ...(variables ? { variables } : {}) },
    { contextValue: makeContext(viewer, ip) },
  );
  if (response.body.kind !== 'single') throw new Error('expected a single result');
  return response.body.singleResult;
}

// ---------------------------------------------------------------------------
// api-database-types-01 — private worksheets reachable through field traversal
// ---------------------------------------------------------------------------

describe('field-level authorization on folder edges (api-database-types-01)', () => {
  const viaUserFolders = /* GraphQL */ `
    query {
      publicWorksheets {
        nodes { user { folders { name worksheets { id content visibility } } } }
      }
    }
  `;
  const viaWorksheetFolder = /* GraphQL */ `
    query {
      publicWorksheets {
        nodes { folder { name worksheets { id content } children { id } } }
      }
    }
  `;

  it('anonymous User.folders on a public author returns no folders', async () => {
    const result = await run(viaUserFolders, null);
    expect(result.errors).toBeUndefined();
    expect(JSON.stringify(result.data)).not.toContain(`content-${PRIVATE_WS}`);
    expect(result.data).toEqual({ publicWorksheets: { nodes: [{ user: { folders: [] } }] } });
  });

  it('anonymous Worksheet.folder on a public worksheet returns null', async () => {
    const result = await run(viaWorksheetFolder, null);
    expect(result.errors).toBeUndefined();
    expect(JSON.stringify(result.data)).not.toContain(`content-${PRIVATE_WS}`);
    expect(result.data).toEqual({ publicWorksheets: { nodes: [{ folder: null }] } });
  });

  it('another signed-in user cannot reach the owner folder either', async () => {
    const a = await run(viaUserFolders, user(ATTACKER_ID));
    const b = await run(viaWorksheetFolder, user(ATTACKER_ID));
    expect(JSON.stringify([a.data, b.data])).not.toContain(`content-${PRIVATE_WS}`);
  });

  it('the owner still sees their folders and the private worksheet in them', async () => {
    const result = await run(viaUserFolders, user(OWNER_ID));
    expect(result.errors).toBeUndefined();
    const folders = (
      result.data as {
        publicWorksheets: { nodes: Array<{ user: { folders: Array<{ worksheets: unknown[] }> } }> };
      }
    ).publicWorksheets.nodes[0]?.user.folders;
    expect(folders).toHaveLength(1);
    expect(folders?.[0]?.worksheets).toHaveLength(2);
  });

  it('an admin sees the folder through Worksheet.folder', async () => {
    const result = await run(viaWorksheetFolder, user(ADMIN_ID, 'ADMIN'));
    expect(result.errors).toBeUndefined();
    expect(JSON.stringify(result.data)).toContain(`content-${PRIVATE_WS}`);
  });

  it("Folder.worksheets hides a foreign worksheet placed in the owner's folder", async () => {
    // A row written before updateWorksheet checked folder ownership.
    const planted = db.worksheet.find((w) => w['id'] === ATTACKER_WS);
    if (planted) planted['folderId'] = OWNER_FOLDER;
    const result = await run(viaUserFolders, user(OWNER_ID));
    expect(JSON.stringify(result.data)).not.toContain(ATTACKER_WS);
  });
});

// ---------------------------------------------------------------------------
// api-database-types-07 — collaborator emails on public worksheets
// ---------------------------------------------------------------------------

describe('Worksheet.shares visibility (api-database-types-07)', () => {
  const query = /* GraphQL */ `
    query {
      publicWorksheets { nodes { shares { sharedWith permission } } }
    }
  `;

  it('anonymous viewers get no shares', async () => {
    const result = await run(query, null);
    expect(result.errors).toBeUndefined();
    expect(result.data).toEqual({ publicWorksheets: { nodes: [{ shares: [] }] } });
  });

  it('a non-owner signed-in viewer gets no shares', async () => {
    const result = await run(query, user(ATTACKER_ID));
    expect(result.data).toEqual({ publicWorksheets: { nodes: [{ shares: [] }] } });
  });

  it('the owner and an admin see the shares', async () => {
    for (const viewer of [user(OWNER_ID), user(ADMIN_ID, 'ADMIN')]) {
      const result = await run(query, viewer);
      expect(result.data).toEqual({
        publicWorksheets: {
          nodes: [{ shares: [{ sharedWith: 'collaborator@example.com', permission: 'VIEW' }] }],
        },
      });
    }
  });
});

// ---------------------------------------------------------------------------
// api-database-types-08 — moving a worksheet into someone else's folder
// ---------------------------------------------------------------------------

describe('updateWorksheet folder ownership (api-database-types-08)', () => {
  const mutation = /* GraphQL */ `
    mutation Move($id: ID!, $folderId: ID) {
      updateWorksheet(id: $id, input: { folderId: $folderId }) { id }
    }
  `;

  it('rejects a folderId that belongs to another user and leaves the row alone', async () => {
    const result = await run(mutation, user(ATTACKER_ID), {
      id: ATTACKER_WS,
      folderId: OWNER_FOLDER,
    });
    expect(result.errors?.[0]?.extensions?.['code']).toBe('NOT_FOUND');
    expect(db.worksheet.find((w) => w['id'] === ATTACKER_WS)?.['folderId']).toBe(ATTACKER_FOLDER);
  });

  it('accepts a folder the caller owns and a null folderId', async () => {
    const own = await run(mutation, user(OWNER_ID), { id: PRIVATE_WS, folderId: OWNER_FOLDER });
    expect(own.errors).toBeUndefined();
    const root = await run(mutation, user(OWNER_ID), { id: PRIVATE_WS, folderId: null });
    expect(root.errors).toBeUndefined();
    expect(db.worksheet.find((w) => w['id'] === PRIVATE_WS)?.['folderId']).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// api-database-types-04 / -06 — subscriptions
// ---------------------------------------------------------------------------

const SUBSCRIPTION = parse(/* GraphQL */ `
  subscription Watch($worksheetId: ID!) {
    worksheetUpdated(worksheetId: $worksheetId) { id visibility content }
  }
`);

type Stream = AsyncGenerator<ExecutionResult, void, void>;

async function open(viewer: User | null, worksheetId: string) {
  return subscribe({
    schema,
    document: SUBSCRIPTION,
    variableValues: { worksheetId },
    contextValue: makeContext(viewer),
  });
}

function isStream(value: unknown): value is Stream {
  return typeof value === 'object' && value !== null && Symbol.asyncIterator in value;
}

/** Resolves with the next event, or with 'timeout' when none arrives in time. */
async function nextOrTimeout(stream: Stream, ms = 100) {
  return Promise.race([
    stream.next(),
    new Promise<'timeout'>((resolve) => setTimeout(() => resolve('timeout'), ms)),
  ]);
}

const streams: Stream[] = [];
afterEach(async () => {
  await Promise.all(streams.splice(0).map((s) => s.return()));
});

describe('worksheetUpdated authorization (api-database-types-04)', () => {
  it("refuses to subscribe to another user's private worksheet", async () => {
    const result = await open(user(ATTACKER_ID), PRIVATE_WS);
    if (isStream(result)) streams.push(result);
    expect(isStream(result)).toBe(false);
    expect((result as ExecutionResult).errors?.[0]?.extensions?.['code']).toBe('FORBIDDEN');
  });

  it('refuses anonymous subscribers', async () => {
    const result = await open(null, PUBLIC_WS);
    if (isStream(result)) streams.push(result);
    expect((result as ExecutionResult).errors?.[0]?.extensions?.['code']).toBe('UNAUTHENTICATED');
  });

  it('allows the owner, an admin, a share recipient, and anyone on a public worksheet', async () => {
    for (const [viewer, id] of [
      [user(OWNER_ID), PRIVATE_WS],
      [user(ADMIN_ID, 'ADMIN'), PRIVATE_WS],
      [user(COLLAB_ID), PRIVATE_WS],
      [user(ATTACKER_ID), PUBLIC_WS],
    ] as const) {
      const result = await open(viewer, id);
      expect(isStream(result)).toBe(true);
      if (isStream(result)) streams.push(result);
    }
  });

  it('stops delivering to a non-owner once the worksheet turns private', async () => {
    const result = await open(user(ATTACKER_ID), PUBLIC_WS);
    if (!isStream(result)) throw new Error('expected a stream');
    streams.push(result);
    const pending = nextOrTimeout(result);
    await publishWorksheetUpdate(PUBLIC_WS, worksheet(PUBLIC_WS, OWNER_ID, 'PRIVATE', null));
    expect(await pending).toBe('timeout');
  });
});

describe('worksheetUpdated delivery (api-database-types-06)', () => {
  it('delivers no event, and no error, for updates to a different worksheet', async () => {
    const result = await open(user(OWNER_ID), PRIVATE_WS);
    if (!isStream(result)) throw new Error('expected a stream');
    streams.push(result);
    const pending = nextOrTimeout(result);
    await publishWorksheetUpdate(PUBLIC_WS, worksheet(PUBLIC_WS, OWNER_ID, 'PUBLIC', null));
    expect(await pending).toBe('timeout');
  });

  it('delivers the update for the watched worksheet', async () => {
    const result = await open(user(OWNER_ID), PRIVATE_WS);
    if (!isStream(result)) throw new Error('expected a stream');
    streams.push(result);
    const pending = nextOrTimeout(result, 1000);
    await publishWorksheetUpdate(PRIVATE_WS, worksheet(PRIVATE_WS, OWNER_ID, 'PRIVATE', null));
    const event = await pending;
    expect(event).not.toBe('timeout');
    const value = (event as IteratorResult<ExecutionResult>).value as ExecutionResult;
    expect(value.errors).toBeUndefined();
    expect(value.data).toMatchObject({ worksheetUpdated: { id: PRIVATE_WS } });
  });
});

// ---------------------------------------------------------------------------
// api-database-types-16 — no keyspace SCAN on worksheet mutations
// ---------------------------------------------------------------------------

describe('worksheet mutations skip cache invalidation (api-database-types-16)', () => {
  it('update and delete never run a prefix invalidation', async () => {
    const updated = await run(
      /* GraphQL */ `mutation U($id: ID!) { updateWorksheet(id: $id, input: { title: "t" }) { id } }`,
      user(OWNER_ID),
      { id: PRIVATE_WS },
    );
    expect(updated.errors).toBeUndefined();
    const deleted = await run(
      /* GraphQL */ `mutation D($id: ID!) { deleteWorksheet(id: $id) }`,
      user(OWNER_ID),
      { id: PRIVATE_WS },
    );
    expect(deleted.errors).toBeUndefined();
    expect(cacheSpies.invalidateByPrefix).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// api-database-types-20 — view counter integrity
// ---------------------------------------------------------------------------

describe('incrementWorksheetViews (api-database-types-20)', () => {
  const mutation = /* GraphQL */ `mutation V($id: ID!) { incrementWorksheetViews(id: $id) }`;
  const views = (id: string) => db.worksheet.find((w) => w['id'] === id)?.['views'];

  it('answers a private id exactly like a missing one and does not count it', async () => {
    const hidden = await run(mutation, null, { id: PRIVATE_WS });
    const missing = await run(mutation, null, { id: 'clh4k2x3w0005qzrmwsnone01' });
    expect(hidden.errors?.[0]?.extensions?.['code']).toBe('NOT_FOUND');
    expect(missing.errors?.[0]?.extensions?.['code']).toBe('NOT_FOUND');
    expect(hidden.errors?.[0]?.message.replace(PRIVATE_WS, 'ID')).toBe(
      missing.errors?.[0]?.message.replace('clh4k2x3w0005qzrmwsnone01', 'ID'),
    );
    expect(views(PRIVATE_WS)).toBe(0);
  });

  it('a repeat from the same viewer does not inflate the count', async () => {
    for (let i = 0; i < 5; i++) {
      const result = await run(mutation, null, { id: PUBLIC_WS }, '198.51.100.1');
      expect(result.data).toEqual({ incrementWorksheetViews: true });
    }
    expect(views(PUBLIC_WS)).toBe(1);
    await run(mutation, user(ATTACKER_ID), { id: PUBLIC_WS }, '198.51.100.1');
    await run(mutation, null, { id: PUBLIC_WS }, '198.51.100.2');
    expect(views(PUBLIC_WS)).toBe(3);
  });

  it('a repeat on a private id still answers NOT_FOUND', async () => {
    await run(mutation, null, { id: PRIVATE_WS });
    const again = await run(mutation, null, { id: PRIVATE_WS });
    expect(again.errors?.[0]?.extensions?.['code']).toBe('NOT_FOUND');
  });
});

// ---------------------------------------------------------------------------
// api-database-types-34 — share matching, EDIT permission, duplicate shares
// ---------------------------------------------------------------------------

describe('worksheet shares (api-database-types-34)', () => {
  const read = /* GraphQL */ `query R($id: ID!) { worksheet(id: $id) { id } }`;
  const edit = /* GraphQL */ `
    mutation E($id: ID!, $input: UpdateWorksheetInput!) {
      updateWorksheet(id: $id, input: $input) { id title }
    }
  `;
  const share = /* GraphQL */ `
    mutation S($input: ShareWorksheetInput!) {
      shareWorksheet(input: $input) { id sharedWith permission }
    }
  `;
  const privateShare = () => db.worksheetShare.find((s) => s['worksheetId'] === PRIVATE_WS);

  it('matches a share email case-insensitively', async () => {
    const row = privateShare();
    if (row) row['sharedWith'] = `${COLLAB_ID}@Example.COM`;
    const result = await run(read, user(COLLAB_ID), { id: PRIVATE_WS });
    expect(result.errors).toBeUndefined();
    expect(result.data).toEqual({ worksheet: { id: PRIVATE_WS } });
  });

  it('matches a share that names the viewer by user id', async () => {
    const row = privateShare();
    if (row) row['sharedWith'] = COLLAB_ID;
    const result = await run(read, user(COLLAB_ID), { id: PRIVATE_WS });
    expect(result.errors).toBeUndefined();
  });

  it('lets an EDIT share holder edit the content, but not a VIEW holder', async () => {
    const viewOnly = await run(edit, user(COLLAB_ID), { id: PRIVATE_WS, input: { title: 'v' } });
    expect(viewOnly.errors?.[0]?.extensions?.['code']).toBe('FORBIDDEN');

    const row = privateShare();
    if (row) row['permission'] = 'EDIT';
    const content = [
      { id: 'c1', kind: 'text', content: 'edited', createdAt: 1, updatedAt: 2 },
      {
        id: 'c2',
        kind: 'math',
        input: 'n = 2^64',
        result: '18446744073709551616',
        latex: null,
        variables: [{ name: 'n', value: { $bigint: '18446744073709551616' } }],
        status: 'success',
        errorMessage: null,
        createdAt: 1,
        updatedAt: 2,
      },
    ];
    const edited = await run(edit, user(COLLAB_ID), {
      id: PRIVATE_WS,
      input: { title: 'e', content },
    });
    expect(edited.errors).toBeUndefined();
    expect(edited.data).toEqual({ updateWorksheet: { id: PRIVATE_WS, title: 'e' } });
    // The cell array is stored as sent, bigint tag included.
    expect(db.worksheet.find((w) => w['id'] === PRIVATE_WS)?.['content']).toEqual(content);

    const legacy = await run(edit, user(COLLAB_ID), {
      id: PRIVATE_WS,
      input: { content: { cells: [] } },
    });
    expect(legacy.errors?.[0]?.extensions?.['code']).toBe('BAD_USER_INPUT');
  });

  it('keeps visibility and folder changes with the owner', async () => {
    const row = privateShare();
    if (row) row['permission'] = 'EDIT';
    for (const input of [{ visibility: 'PUBLIC' }, { folderId: null }]) {
      const result = await run(edit, user(COLLAB_ID), { id: PRIVATE_WS, input });
      expect(result.errors?.[0]?.extensions?.['code']).toBe('FORBIDDEN');
    }
    expect(db.worksheet.find((w) => w['id'] === PRIVATE_WS)?.['visibility']).toBe('PRIVATE');
  });

  it('stores an email recipient lowercased and answers a duplicate share with CONFLICT', async () => {
    const input = {
      worksheetId: PUBLIC_WS,
      sharedWith: 'New.Person@Example.com',
      permission: 'EDIT',
    };
    const first = await run(share, user(OWNER_ID), { input });
    expect(first.errors).toBeUndefined();
    expect(first.data).toMatchObject({
      shareWorksheet: { sharedWith: 'new.person@example.com', permission: 'EDIT' },
    });

    const again = await run(share, user(OWNER_ID), {
      input: { ...input, sharedWith: 'new.person@EXAMPLE.com' },
    });
    expect(again.errors?.[0]?.extensions?.['code']).toBe('CONFLICT');
  });
});

// ---------------------------------------------------------------------------
// api-database-types-19 / -10 — stable page order and clamped paging arguments
// ---------------------------------------------------------------------------

describe('worksheet listing order and paging bounds (api-database-types-19, -10)', () => {
  /** Runs one query and returns the `findMany` arguments the resolver sent to Prisma. */
  async function findManyArgs(
    query: string,
    viewer: User | null,
    variables?: Record<string, unknown>,
  ) {
    const context = makeContext(viewer);
    const response = await createApolloServer().executeOperation(
      { query, ...(variables ? { variables } : {}) },
      { contextValue: context },
    );
    if (response.body.kind !== 'single') throw new Error('expected a single result');
    expect(response.body.singleResult.errors).toBeUndefined();
    const calls = vi.mocked(context.prisma.worksheet.findMany).mock.calls;
    // The mock's call args are typed as Prisma's generic findMany args; narrow to the fields asserted here.
    return calls[0]?.[0] as { orderBy?: unknown; skip?: number; take?: number } | undefined;
  }

  const tiebreak = { id: 'desc' };
  const mine = /* GraphQL */ `query Q { worksheets { nodes { id } } }`;
  const gallery = /* GraphQL */ `query Q { publicWorksheets { nodes { id } } }`;
  const mineConn = /* GraphQL */ `query Q { worksheetsConnection { totalCount } }`;
  const galleryConn = /* GraphQL */ `query Q { publicWorksheetsConnection { totalCount } }`;

  it('breaks updatedAt ties by id in the offset list and the cursor list', async () => {
    const offsetArgs = await findManyArgs(mine, user(OWNER_ID));
    expect(offsetArgs?.orderBy).toEqual([{ updatedAt: 'desc' }, tiebreak]);
    const cursorArgs = await findManyArgs(mineConn, user(OWNER_ID));
    expect(cursorArgs?.orderBy).toEqual([{ updatedAt: 'desc' }, tiebreak]);
  });

  it('breaks views and updatedAt ties by id in both gallery lists', async () => {
    const expected = [{ views: 'desc' }, { updatedAt: 'desc' }, tiebreak];
    expect((await findManyArgs(gallery, null))?.orderBy).toEqual(expected);
    expect((await findManyArgs(galleryConn, null))?.orderBy).toEqual(expected);
  });

  it('clamps a negative offset to 0 and a non-positive limit to 1', async () => {
    const q = /* GraphQL */ `query Q($limit: Int, $offset: Int) {
      publicWorksheets(limit: $limit, offset: $offset) { nodes { id } }
    }`;
    const negative = await findManyArgs(q, null, { limit: -3, offset: -5 });
    expect(negative?.skip).toBe(0);
    expect(negative?.take).toBe(1);
    const zero = await findManyArgs(q, null, { limit: 0, offset: 40 });
    expect(zero?.take).toBe(1);
    expect(zero?.skip).toBe(40);
    const big = await findManyArgs(q, null, { limit: 1000, offset: 0 });
    expect(big?.take).toBe(100);
  });

  it('clamps the owner list the same way', async () => {
    const q = /* GraphQL */ `query Q($limit: Int, $offset: Int) {
      worksheets(limit: $limit, offset: $offset) { nodes { id } }
    }`;
    const args = await findManyArgs(q, user(OWNER_ID), { limit: -1, offset: -9 });
    expect(args?.skip).toBe(0);
    expect(args?.take).toBe(1);
  });

  it('rejects a forged cursor on the cursor lists instead of restarting at page 1', async () => {
    const q = /* GraphQL */ `query Q($after: String) { worksheetsConnection(after: $after) { totalCount } }`;
    const result = await run(q, user(OWNER_ID), { after: 'not-a-cursor' });
    expect(result.errors?.[0]?.extensions?.['code']).toBe('BAD_USER_INPUT');
  });
});

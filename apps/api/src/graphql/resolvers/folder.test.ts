/**
 * Folder ownership tests: re-parenting (api-database-types-08) and the
 * field-level checks on Folder edges (api-database-types-01).
 */

import type { Folder, PrismaClient, User, Worksheet } from '@nextcalc/database';
import { describe, expect, it, vi } from 'vitest';
import type { GraphQLContext } from '../../lib/context';
import type { DataLoaders } from '../../lib/dataloaders';
import { folderResolvers } from './folder';

const NOW = new Date('2026-11-16T00:00:00.000Z');
const OWN_FOLDER = 'clh4k2x3w0003qzrmfold0001';
const OWN_TARGET = 'clh4k2x3w0003qzrmfold0003';
const VICTIM_FOLDER = 'clh4k2x3w0003qzrmfold0002';

const user = (id: string, role: 'USER' | 'ADMIN' = 'USER') =>
  ({ id, email: `${id}@example.com`, role }) as User;

const folder = (id: string, userId: string, parentId: string | null = null): Folder => ({
  id,
  name: `name-${id}`,
  description: null,
  parentId,
  userId,
  createdAt: NOW,
  updatedAt: NOW,
});

const folders: Record<string, Folder> = {
  [OWN_FOLDER]: folder(OWN_FOLDER, 'me'),
  [OWN_TARGET]: folder(OWN_TARGET, 'me'),
  [VICTIM_FOLDER]: folder(VICTIM_FOLDER, 'victim'),
};

function makeContext(
  viewer: User | null,
  loaders: Partial<DataLoaders> = {},
  worksheetFindMany: (args: unknown) => Promise<Worksheet[]> = async () => [],
) {
  const update = vi.fn(async ({ data }: { data: Partial<Folder> }) => ({
    ...folders[OWN_FOLDER],
    ...data,
  }));
  const prisma = {
    folder: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => folders[where.id] ?? null),
      findFirst: vi.fn(async () => null),
      update,
    },
    worksheet: { findMany: vi.fn(worksheetFindMany) },
  } as unknown as PrismaClient;
  const context = {
    user: viewer,
    prisma,
    loaders: {
      folderById: { load: vi.fn(async (id: string) => folders[id] ?? null) },
      ...loaders,
    } as unknown as DataLoaders,
    req: { headers: {} },
  } satisfies GraphQLContext;
  return { context, update, worksheetFindMany: vi.mocked(prisma.worksheet.findMany) };
}

describe('Mutation.updateFolder parent ownership (api-database-types-08)', () => {
  it("refuses to move a folder under another user's folder", async () => {
    const { context, update } = makeContext(user('me'));
    await expect(
      folderResolvers.Mutation.updateFolder(
        null,
        { id: OWN_FOLDER, input: { parentId: VICTIM_FOLDER } },
        context,
      ),
    ).rejects.toMatchObject({ extensions: { code: 'NOT_FOUND' } });
    expect(update).not.toHaveBeenCalled();
  });

  it('moves a folder under another folder of the same owner', async () => {
    const { context, update } = makeContext(user('me'));
    await folderResolvers.Mutation.updateFolder(
      null,
      { id: OWN_FOLDER, input: { parentId: OWN_TARGET } },
      context,
    );
    expect(update).toHaveBeenCalledOnce();
  });
});

describe('Folder field resolvers (api-database-types-01)', () => {
  const owned = folder(OWN_FOLDER, 'me', VICTIM_FOLDER);
  // The loaders filter on the owner in SQL, so they only ever return the owner's rows.
  const worksheets = [{ id: 'mine', userId: 'me' }] as Worksheet[];
  const children = [folder('child-mine', 'me')];
  const worksheetLoad = vi.fn(async (_key: string) => worksheets);
  const childrenLoad = vi.fn(async (_key: string) => children);
  const loaders = {
    worksheetsByFolderId: { load: worksheetLoad },
    childFoldersByParentId: { load: childrenLoad },
  } as unknown as Partial<DataLoaders>;

  it('returns nothing to a viewer who does not own the folder', async () => {
    for (const viewer of [null, user('stranger')]) {
      const { context } = makeContext(viewer, loaders);
      expect(await folderResolvers.Folder.worksheets(owned, undefined, context)).toEqual([]);
      expect(await folderResolvers.Folder.children(owned, undefined, context)).toEqual([]);
      expect(await folderResolvers.Folder.parent(owned, undefined, context)).toBeNull();
    }
  });

  it('asks the loaders for the folder owner only (compound key), not rows another user filed under the folder', async () => {
    worksheetLoad.mockClear();
    childrenLoad.mockClear();
    const { context } = makeContext(user('me'), loaders);
    const ws = await folderResolvers.Folder.worksheets(owned, undefined, context);
    expect(ws.map((w) => w.id)).toEqual(['mine']);
    const kids = await folderResolvers.Folder.children(owned, undefined, context);
    expect(kids.map((f) => f.id)).toEqual(['child-mine']);
    expect(worksheetLoad).toHaveBeenCalledWith(`${OWN_FOLDER}:me`);
    expect(childrenLoad).toHaveBeenCalledWith(`${OWN_FOLDER}:me`);
    // The parent belongs to someone else (a pre-existing cross-owner link).
    expect(await folderResolvers.Folder.parent(owned, undefined, context)).toBeNull();
  });

  it('lets an admin see the folder contents', async () => {
    const { context } = makeContext(user('admin', 'ADMIN'), loaders);
    const ws = await folderResolvers.Folder.worksheets(owned, undefined, context);
    expect(ws.map((w) => w.id)).toEqual(['mine']);
    expect(await folderResolvers.Folder.parent(owned, undefined, context)).toEqual(
      folders[VICTIM_FOLDER],
    );
  });
});

describe('Folder.worksheets paging (api-database-types-18)', () => {
  const owned = folder(OWN_FOLDER, 'me');
  const page = [{ id: 'w6', userId: 'me' }] as Worksheet[];
  const load = vi.fn(async (_key: string) => [] as Worksheet[]);
  const loaders = { worksheetsByFolderId: { load } } as unknown as Partial<DataLoaders>;

  it('queries directly with take and skip for non-default arguments', async () => {
    load.mockClear();
    const { context, worksheetFindMany } = makeContext(user('me'), loaders, async () => page);
    const result = await folderResolvers.Folder.worksheets(owned, { limit: 5, offset: 5 }, context);
    expect(result).toBe(page);
    expect(worksheetFindMany).toHaveBeenCalledWith({
      where: { folderId: OWN_FOLDER, userId: 'me', deletedAt: null },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      take: 5,
      skip: 5,
    });
    expect(load).not.toHaveBeenCalled();
  });

  it('uses the loader for the default arguments', async () => {
    load.mockClear();
    const { context, worksheetFindMany } = makeContext(user('me'), loaders);
    await folderResolvers.Folder.worksheets(owned, { limit: 50, offset: 0 }, context);
    await folderResolvers.Folder.worksheets(owned, {}, context);
    expect(load).toHaveBeenCalledTimes(2);
    expect(load).toHaveBeenCalledWith(`${OWN_FOLDER}:me`);
    expect(worksheetFindMany).not.toHaveBeenCalled();
  });

  it('clamps limit to 1..100 and offset to 0 or more', async () => {
    const { context, worksheetFindMany } = makeContext(user('me'), loaders);
    await folderResolvers.Folder.worksheets(owned, { limit: 5000, offset: -3 }, context);
    await folderResolvers.Folder.worksheets(owned, { limit: 0, offset: 1 }, context);
    expect(worksheetFindMany).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ take: 100, skip: 0 }),
    );
    expect(worksheetFindMany).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ take: 1, skip: 1 }),
    );
  });

  it('still returns [] to a non-owner viewer without querying', async () => {
    const { context, worksheetFindMany } = makeContext(user('stranger'), loaders);
    expect(
      await folderResolvers.Folder.worksheets(owned, { limit: 5, offset: 5 }, context),
    ).toEqual([]);
    expect(worksheetFindMany).not.toHaveBeenCalled();
  });
});

describe('Folder name uniqueness (api-database-types-23)', () => {
  it('backs root folders with a partial unique index, since NULL parentIds never collide', async () => {
    const { readFile } = await import('node:fs/promises');
    const schema = await readFile(
      new URL('../../../../../packages/database/prisma/schema.prisma', import.meta.url),
      'utf8',
    );
    const model = schema.slice(schema.indexOf('model Folder {'));
    const body = model.slice(0, model.indexOf('\n}'));
    expect(body).toContain('@@unique([userId, name, parentId])');
    expect(body).toMatch(/@@unique\(\[userId, name\],[^\n]*where: \{ parentId: null \}\)/);
  });

  it('maps a unique violation from a concurrent rename to a validation error, not a 500', async () => {
    const { context, update } = makeContext(user('me'));
    update.mockRejectedValueOnce(Object.assign(new Error('Unique constraint'), { code: 'P2002' }));
    await expect(
      folderResolvers.Mutation.updateFolder(
        null,
        { id: OWN_FOLDER, input: { name: 'Math' } },
        context,
      ),
    ).rejects.toMatchObject({ extensions: { code: 'BAD_USER_INPUT', field: 'name' } });
  });
});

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

function makeContext(viewer: User | null, loaders: Partial<DataLoaders> = {}) {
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
  return { context, update };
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
  const worksheets = [
    { id: 'mine', userId: 'me' },
    { id: 'planted', userId: 'victim' },
  ] as Worksheet[];
  const children = [folder('child-mine', 'me'), folder('child-planted', 'victim')];
  const loaders = {
    worksheetsByFolderId: { load: vi.fn(async () => worksheets) },
    childFoldersByParentId: { load: vi.fn(async () => children) },
  } as unknown as Partial<DataLoaders>;

  it('returns nothing to a viewer who does not own the folder', async () => {
    for (const viewer of [null, user('stranger')]) {
      const { context } = makeContext(viewer, loaders);
      expect(await folderResolvers.Folder.worksheets(owned, undefined, context)).toEqual([]);
      expect(await folderResolvers.Folder.children(owned, undefined, context)).toEqual([]);
      expect(await folderResolvers.Folder.parent(owned, undefined, context)).toBeNull();
    }
  });

  it('shows the owner only their own rows, not rows another user filed under the folder', async () => {
    const { context } = makeContext(user('me'), loaders);
    const ws = await folderResolvers.Folder.worksheets(owned, undefined, context);
    expect(ws.map((w) => w.id)).toEqual(['mine']);
    const kids = await folderResolvers.Folder.children(owned, undefined, context);
    expect(kids.map((f) => f.id)).toEqual(['child-mine']);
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

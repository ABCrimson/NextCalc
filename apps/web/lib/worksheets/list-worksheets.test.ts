import { beforeEach, describe, expect, it, vi } from 'vitest';

const { findMany, queryRaw } = vi.hoisted(() => ({ findMany: vi.fn(), queryRaw: vi.fn() }));

vi.mock('@nextcalc/database', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@nextcalc/database')>()),
  prisma: { worksheet: { findMany }, $queryRaw: queryRaw },
}));

import { listWorksheets } from './list-worksheets';

const date = new Date('2026-01-02T03:04:05.000Z');
const row = (id: string) => ({
  id,
  title: `T ${id}`,
  description: null,
  visibility: 'PRIVATE',
  views: 1,
  version: 2,
  createdAt: date,
  updatedAt: date,
});

beforeEach(() => {
  findMany.mockReset();
  queryRaw.mockReset();
});

describe('listWorksheets', () => {
  it('never selects content and takes cell counts from the raw query', async () => {
    findMany.mockResolvedValue([row('a'), row('b')]);
    queryRaw.mockResolvedValue([
      { id: 'a', cellCount: 7n },
      { id: 'b', cellCount: 0 },
    ]);

    const result = await listWorksheets('u1');

    const args = findMany.mock.calls[0]?.[0];
    expect(args.select).not.toHaveProperty('content');
    expect(args.where).toEqual({ userId: 'u1', deletedAt: null });
    expect(args.take).toBe(100);
    expect(result.map((w) => w.cellCount)).toEqual([7, 0]);
    expect(result[0]?.createdAt).toBe('2026-01-02T03:04:05.000Z');
    // Ids are bound as parameters, never interpolated into the SQL text
    const [strings, ...values] = queryRaw.mock.calls[0] ?? [];
    expect(strings.join('?')).toContain('jsonb_array_length');
    expect(values).toEqual([['a', 'b']]);
  });

  it('skips the raw query when the user has no worksheets', async () => {
    findMany.mockResolvedValue([]);
    expect(await listWorksheets('u1', { take: 5 })).toEqual([]);
    expect(queryRaw).not.toHaveBeenCalled();
  });

  it('counts a worksheet missing from the raw result as empty', async () => {
    findMany.mockResolvedValue([row('a')]);
    queryRaw.mockResolvedValue([]);
    expect((await listWorksheets('u1'))[0]?.cellCount).toBe(0);
  });
});

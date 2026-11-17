import { beforeEach, describe, expect, it, vi } from 'vitest';

const { prismaMock, authMock } = vi.hoisted(() => ({
  prismaMock: {
    worksheet: { create: vi.fn(), update: vi.fn(), findUnique: vi.fn() },
  },
  authMock: vi.fn(),
}));

vi.mock('@nextcalc/database', () => ({ prisma: prismaMock }));
vi.mock('@/auth', () => ({ auth: authMock }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

import { MAX_WORKSHEET_CELLS_JSON_LENGTH } from '@/lib/validations/learning';
import { loadWorksheet, saveWorksheet } from './worksheet';

function form(entries: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [key, value] of Object.entries(entries)) fd.set(key, value);
  return fd;
}

const mathCell = {
  id: 'c1',
  kind: 'math',
  createdAt: 1,
  updatedAt: 2,
  input: 'n = 2^70',
  result: '1180591620717411303424',
  latex: null,
  variables: [{ name: 'n', value: { $bigint: '1180591620717411303424' } }],
  status: 'success',
  errorMessage: null,
};

beforeEach(() => {
  authMock.mockResolvedValue({ user: { id: 'user-1' } });
  prismaMock.worksheet.create.mockResolvedValue({ id: 'ws-1' });
});

describe('saveWorksheet', () => {
  it('stores well-formed cells, keeping bigint bindings in their JSON encoding', async () => {
    const result = await saveWorksheet(
      { success: false },
      form({ title: 'T', cells: JSON.stringify([mathCell]) }),
    );

    expect(result).toEqual({ success: true, data: { worksheetId: 'ws-1', version: 0 } });
    const stored = prismaMock.worksheet.create.mock.calls[0]?.[0] as { data: { content: unknown } };
    expect(stored.data.content).toEqual([mathCell]);
  });

  it('accepts a binding valued Infinity (x = 10^400) in its JSON encoding', async () => {
    const infinite = {
      ...mathCell,
      input: 'x = 10^400',
      result: 'Infinity',
      variables: [{ name: 'x', value: { $number: 'Infinity' } }],
    };
    const result = await saveWorksheet(
      { success: false },
      form({ title: 'T', cells: JSON.stringify([infinite]) }),
    );

    expect(result).toEqual({ success: true, data: { worksheetId: 'ws-1', version: 0 } });
  });

  it('rejects cells that do not match the worksheet cell shape', async () => {
    const result = await saveWorksheet(
      { success: false },
      form({ title: 'T', cells: JSON.stringify([{ kind: 'evil', payload: 'x' }]) }),
    );

    expect(result).toMatchObject({ success: false, code: 'INVALID' });
    expect(prismaMock.worksheet.create).not.toHaveBeenCalled();
  });

  it('rejects a cells payload over the size cap', async () => {
    const text = {
      id: 't1',
      kind: 'text',
      createdAt: 1,
      updatedAt: 1,
      content: 'x'.repeat(MAX_WORKSHEET_CELLS_JSON_LENGTH),
    };
    const result = await saveWorksheet(
      { success: false },
      form({ title: 'T', cells: JSON.stringify([text]) }),
    );

    expect(result).toMatchObject({ success: false, code: 'INVALID' });
    expect(prismaMock.worksheet.create).not.toHaveBeenCalled();
  });

  describe('after a failed conditional update (P2025)', () => {
    // A stand-in for the table: findUnique answers only when every field of
    // its where clause matches the stored row, as Prisma's unique filter does.
    const stored = { id: 'ws-9', userId: 'user-2', version: 7, deletedAt: null as Date | null };
    beforeEach(() => {
      prismaMock.worksheet.update.mockRejectedValue(
        Object.assign(new Error('Record to update not found.'), { code: 'P2025' }),
      );
      prismaMock.worksheet.findUnique.mockImplementation(
        async ({ where }: { where: Record<string, unknown> }) =>
          Object.entries(where).every(
            ([key, value]) => stored[key as keyof typeof stored] === value,
          )
            ? { version: stored.version }
            : null,
      );
    });
    const save = () =>
      saveWorksheet(
        { success: false },
        form({ title: 'T', cells: '[]', worksheetId: 'ws-9', expectedVersion: '3' }),
      );

    it("reveals neither the existence nor the version of another user's worksheet", async () => {
      expect(await save()).toEqual({
        success: false,
        error: 'Worksheet not found',
        code: 'NOT_FOUND',
      });
    });

    it('reports a version conflict on an own worksheet', async () => {
      authMock.mockResolvedValue({ user: { id: 'user-2' } });
      expect(await save()).toMatchObject({
        success: false,
        code: 'CONFLICT',
        data: { worksheetId: 'ws-9', conflict: true, serverVersion: 7 },
      });
    });

    it('treats an own deleted worksheet as not found, not as a conflict', async () => {
      authMock.mockResolvedValue({ user: { id: 'user-2' } });
      stored.deletedAt = new Date();
      try {
        expect(await save()).toMatchObject({ success: false, code: 'NOT_FOUND' });
      } finally {
        stored.deletedAt = null;
      }
    });
  });
});

describe('loadWorksheet', () => {
  function storedWorksheet(content: unknown) {
    return {
      id: 'ws-1',
      title: 'T',
      content,
      version: 3,
      visibility: 'PUBLIC',
      userId: 'owner',
      deletedAt: null,
      shares: [],
    };
  }

  it('returns validated cells with bigint bindings decoded', async () => {
    prismaMock.worksheet.findUnique.mockResolvedValue(storedWorksheet([mathCell]));

    const result = await loadWorksheet({ success: false }, form({ worksheetId: 'ws-1' }));

    expect(result.success).toBe(true);
    expect(result.data?.cells[0]).toMatchObject({
      kind: 'math',
      variables: [{ name: 'n', value: 1180591620717411303424n }],
    });
  });

  it('loads a legacy row whose non-finite binding was stored as null, decoding it to NaN', async () => {
    prismaMock.worksheet.findUnique.mockResolvedValue(
      storedWorksheet([
        { ...mathCell, input: 'x = log(0)', variables: [{ name: 'x', value: null }] },
      ]),
    );

    const result = await loadWorksheet({ success: false }, form({ worksheetId: 'ws-1' }));

    expect(result.success).toBe(true);
    const cell = result.data?.cells[0];
    expect(cell?.kind === 'math' && Number.isNaN(cell.variables[0]?.value)).toBe(true);
  });

  it('refuses stored content that is not a valid cell list instead of handing it to the editor', async () => {
    prismaMock.worksheet.findUnique.mockResolvedValue(
      storedWorksheet([{ id: 'c1', kind: 'math', input: 42 }]),
    );

    const result = await loadWorksheet({ success: false }, form({ worksheetId: 'ws-1' }));

    expect(result).toMatchObject({ success: false, code: 'INVALID' });
  });

  describe('a private worksheet', () => {
    function privateWorksheet(sharedWith: string) {
      return {
        ...storedWorksheet([mathCell]),
        visibility: 'PRIVATE',
        shares: [{ sharedWith, permission: 'VIEW' }],
      };
    }
    const load = () => loadWorksheet({ success: false }, form({ worksheetId: 'ws-1' }));

    it('opens for a viewer whose email matches an email share, ignoring case', async () => {
      prismaMock.worksheet.findUnique.mockResolvedValue(privateWorksheet('Ana@Example.com'));
      authMock.mockResolvedValue({ user: { id: 'user-ana', email: 'ana@example.com' } });

      expect(await load()).toMatchObject({ success: true, data: { isOwner: false } });
    });

    it('opens for a viewer named by user id', async () => {
      prismaMock.worksheet.findUnique.mockResolvedValue(privateWorksheet('user-ana'));
      authMock.mockResolvedValue({ user: { id: 'user-ana', email: 'ana@example.com' } });

      expect(await load()).toMatchObject({ success: true });
    });

    it('stays hidden from a viewer the share does not name', async () => {
      prismaMock.worksheet.findUnique.mockResolvedValue(privateWorksheet('Ana@Example.com'));
      authMock.mockResolvedValue({ user: { id: 'user-bo', email: 'bo@example.com' } });

      expect(await load()).toEqual({ success: false, error: 'Worksheet not found' });
    });

    it('does not treat a user id share as an email match', async () => {
      // An id never contains '@', so it is compared verbatim, never lowercased.
      prismaMock.worksheet.findUnique.mockResolvedValue(privateWorksheet('USER-ANA'));
      authMock.mockResolvedValue({ user: { id: 'user-ana', email: 'ana@example.com' } });

      expect(await load()).toEqual({ success: false, error: 'Worksheet not found' });
    });

    it('stays hidden from a signed-out viewer', async () => {
      prismaMock.worksheet.findUnique.mockResolvedValue(privateWorksheet('Ana@Example.com'));
      authMock.mockResolvedValue(null);

      expect(await load()).toEqual({ success: false, error: 'Worksheet not found' });
    });
  });
});

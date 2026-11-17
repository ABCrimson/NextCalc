import { beforeEach, describe, expect, it, vi } from 'vitest';

const { authMock, listMock } = vi.hoisted(() => ({ authMock: vi.fn(), listMock: vi.fn() }));

vi.mock('@/auth', () => ({ auth: authMock }));
vi.mock('@/lib/worksheets/list-worksheets', () => ({ listWorksheets: listMock }));

import { GET } from './route';

beforeEach(() => {
  authMock.mockReset();
  listMock.mockReset();
});

describe('GET /api/worksheets', () => {
  it('returns an empty list without reading the database when signed out', async () => {
    authMock.mockResolvedValue(null);

    const response = await GET();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ worksheets: [] });
    expect(listMock).not.toHaveBeenCalled();
  });

  it("returns the signed-in user's worksheets", async () => {
    authMock.mockResolvedValue({ user: { id: 'u1' } });
    listMock.mockResolvedValue([{ id: 'w1', cellCount: 3 }]);

    const response = await GET();

    expect(await response.json()).toEqual({ worksheets: [{ id: 'w1', cellCount: 3 }] });
    expect(listMock).toHaveBeenCalledWith('u1');
  });
});

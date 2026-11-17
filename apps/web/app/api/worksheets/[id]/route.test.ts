import { beforeEach, describe, expect, it, vi } from 'vitest';

const { authMock, findUnique, update } = vi.hoisted(() => ({
  authMock: vi.fn(),
  findUnique: vi.fn(),
  update: vi.fn(),
}));

vi.mock('@/auth', () => ({ auth: authMock }));
vi.mock('@nextcalc/database', () => ({ prisma: { worksheet: { findUnique, update } } }));

import { DELETE } from './route';

const del = (id: string) =>
  DELETE(new Request('http://localhost/api/worksheets/x'), {
    params: Promise.resolve({ id }),
  });

beforeEach(() => {
  authMock.mockReset();
  findUnique.mockReset();
  update.mockReset();
  authMock.mockResolvedValue({ user: { id: 'u1' } });
});

describe('DELETE /api/worksheets/[id]', () => {
  it('answers 401 when signed out', async () => {
    authMock.mockResolvedValue(null);
    expect((await del('w1')).status).toBe(401);
    expect(update).not.toHaveBeenCalled();
  });

  it("answers 404 for another user's worksheet and does not delete it", async () => {
    findUnique.mockResolvedValue({ userId: 'someone-else', deletedAt: null });
    expect((await del('w1')).status).toBe(404);
    expect(update).not.toHaveBeenCalled();
  });

  it('answers 404 for a missing or already deleted worksheet', async () => {
    findUnique.mockResolvedValueOnce(null);
    expect((await del('w1')).status).toBe(404);
    findUnique.mockResolvedValueOnce({ userId: 'u1', deletedAt: new Date() });
    expect((await del('w1')).status).toBe(404);
    expect(update).not.toHaveBeenCalled();
  });

  it("soft-deletes the owner's worksheet", async () => {
    findUnique.mockResolvedValue({ userId: 'u1', deletedAt: null });
    const response = await del('w1');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true });
    expect(update).toHaveBeenCalledWith({
      where: { id: 'w1' },
      data: { deletedAt: expect.any(Date) },
    });
  });
});

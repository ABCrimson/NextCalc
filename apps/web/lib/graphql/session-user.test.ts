import { beforeEach, describe, expect, it, vi } from 'vitest';

const findUnique = vi.hoisted(() => vi.fn());

vi.mock('@nextcalc/database', () => ({ prisma: { user: { findUnique } } }));

import { loadSessionUser } from './session-user';

describe('loadSessionUser', () => {
  beforeEach(() => {
    findUnique.mockReset();
  });

  it('queries the user by id with the ten-field select', async () => {
    const row = { id: 'u1', email: 'a@b.c' };
    findUnique.mockResolvedValueOnce(row);

    await expect(loadSessionUser('u1')).resolves.toBe(row);

    expect(findUnique).toHaveBeenCalledWith({
      where: { id: 'u1' },
      select: {
        id: true,
        email: true,
        emailVerified: true,
        name: true,
        image: true,
        bio: true,
        role: true,
        tokenVersion: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  });

  it('returns null for a missing row', async () => {
    findUnique.mockResolvedValueOnce(null);

    await expect(loadSessionUser('missing')).resolves.toBeNull();
  });
});

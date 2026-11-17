import { beforeEach, describe, expect, it, vi } from 'vitest';

const { prismaMock, authMock, progressMock } = vi.hoisted(() => ({
  prismaMock: {
    favorite: { findUnique: vi.fn(), create: vi.fn(), delete: vi.fn() },
  },
  authMock: vi.fn(),
  progressMock: vi.fn(),
}));

vi.mock('@nextcalc/database', () => ({ prisma: prismaMock }));
vi.mock('@/lib/learning/user-progress', () => ({ getOrCreateUserProgress: progressMock }));
vi.mock('@/auth', () => ({ auth: authMock }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

import { toggleBookmark } from './learn';

function toggle(definitionId: string) {
  const fd = new FormData();
  fd.set('definitionId', definitionId);
  return toggleBookmark({ success: false }, fd);
}

/** Every database call the action can make, for "touched nothing" checks. */
function databaseCalls(): number {
  return (
    progressMock.mock.calls.length +
    prismaMock.favorite.findUnique.mock.calls.length +
    prismaMock.favorite.create.mock.calls.length +
    prismaMock.favorite.delete.mock.calls.length
  );
}

beforeEach(() => {
  authMock.mockResolvedValue({ user: { id: 'user-1' } });
  progressMock.mockImplementation(async (userId: string) => ({ id: `progress-of-${userId}` }));
  prismaMock.favorite.findUnique.mockResolvedValue(null);
  prismaMock.favorite.create.mockResolvedValue({ id: 'fav-1' });
  prismaMock.favorite.delete.mockResolvedValue({ id: 'fav-1' });
});

describe('toggleBookmark', () => {
  it('refuses a signed-out caller without touching the database', async () => {
    authMock.mockResolvedValue(null);

    expect(await toggle('def-1')).toEqual({ success: false, error: 'Sign in to save bookmarks' });
    expect(databaseCalls()).toBe(0);
  });

  it('rejects a definition id over the 255-character limit without touching the database', async () => {
    expect(await toggle('d'.repeat(256))).toEqual({
      success: false,
      error: 'Failed to toggle bookmark',
    });
    expect(authMock).not.toHaveBeenCalled();
    expect(databaseCalls()).toBe(0);
  });

  it("reads and writes only the signed-in user's own bookmark", async () => {
    // The owner comes from the session; the form carries no user or progress id.
    expect(await toggle('def-1')).toEqual({ success: true, data: { isBookmarked: true } });

    expect(progressMock).toHaveBeenCalledExactlyOnceWith('user-1');
    expect(prismaMock.favorite.findUnique).toHaveBeenCalledWith({
      where: {
        userProgressId_definitionId: {
          userProgressId: 'progress-of-user-1',
          definitionId: 'def-1',
        },
      },
    });
    expect(prismaMock.favorite.create).toHaveBeenCalledWith({
      data: {
        userProgressId: 'progress-of-user-1',
        resourceType: 'DEFINITION',
        definitionId: 'def-1',
      },
    });
  });

  it('removes an existing bookmark found under the caller’s own progress row', async () => {
    prismaMock.favorite.findUnique.mockResolvedValue({ id: 'fav-7' });

    expect(await toggle('def-1')).toEqual({ success: true, data: { isBookmarked: false } });
    expect(prismaMock.favorite.delete).toHaveBeenCalledExactlyOnceWith({ where: { id: 'fav-7' } });
    expect(prismaMock.favorite.create).not.toHaveBeenCalled();
  });
});

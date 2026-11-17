import { beforeEach, describe, expect, it, vi } from 'vitest';

const { prismaMock, authMock } = vi.hoisted(() => ({
  prismaMock: {
    user: { findUnique: vi.fn(), update: vi.fn() },
  },
  authMock: vi.fn(),
}));

vi.mock('@nextcalc/database', () => ({
  prisma: prismaMock,
  UserRole: { USER: 'USER', ADMIN: 'ADMIN' },
}));
vi.mock('@/auth', () => ({ auth: authMock }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

import { AVATAR_ICONS } from '@/lib/profile/avatar-icons';
import { setAvatarIcon } from './profile';

const ICON = AVATAR_ICONS[0]?.path ?? '';

function databaseCalls(): number {
  return prismaMock.user.findUnique.mock.calls.length + prismaMock.user.update.mock.calls.length;
}

beforeEach(() => {
  authMock.mockResolvedValue({ user: { id: 'admin-1' } });
  prismaMock.user.findUnique.mockResolvedValue({ role: 'ADMIN' });
  prismaMock.user.update.mockResolvedValue({});
});

describe('setAvatarIcon', () => {
  it('has a whitelisted icon to test with', () => {
    expect(ICON).toMatch(/^\/icons\/levels\/.+\.svg$/);
  });

  it('refuses a signed-out caller without touching the database', async () => {
    authMock.mockResolvedValue(null);

    expect(await setAvatarIcon(ICON)).toEqual({
      success: false,
      error: 'Sign in to change your avatar',
    });
    expect(databaseCalls()).toBe(0);
  });

  it('refuses a signed-in user who is not the site owner (ADMIN), writing nothing', async () => {
    authMock.mockResolvedValue({ user: { id: 'user-2', role: 'ADMIN' } });
    // The role the session claims is ignored; the database row decides.
    prismaMock.user.findUnique.mockResolvedValue({ role: 'USER' });

    expect(await setAvatarIcon(ICON)).toEqual({
      success: false,
      error: 'Only the site owner can set an avatar icon',
    });
    expect(prismaMock.user.findUnique).toHaveBeenCalledWith({
      where: { id: 'user-2' },
      select: { role: true },
    });
    expect(prismaMock.user.update).not.toHaveBeenCalled();
  });

  it('refuses a session whose user row no longer exists', async () => {
    prismaMock.user.findUnique.mockResolvedValue(null);

    expect(await setAvatarIcon(ICON)).toMatchObject({ success: false });
    expect(prismaMock.user.update).not.toHaveBeenCalled();
  });

  it.each([
    ['an oversized path', `/icons/levels/${'x'.repeat(10_000)}.svg`],
    ['a path outside the catalogue', '/icons/levels/../../secret.svg'],
    ['an external URL', 'https://evil.example/avatar.svg'],
  ])('rejects %s before authenticating or touching the database', async (_label, iconPath) => {
    expect(await setAvatarIcon(iconPath)).toEqual({ success: false, error: 'Invalid avatar icon' });
    expect(authMock).not.toHaveBeenCalled();
    expect(databaseCalls()).toBe(0);
  });

  it("sets the owner's own avatar, never another user's", async () => {
    expect(await setAvatarIcon(ICON)).toEqual({ success: true, data: { image: ICON } });
    expect(prismaMock.user.update).toHaveBeenCalledExactlyOnceWith({
      where: { id: 'admin-1' },
      data: { image: ICON },
    });
  });
});

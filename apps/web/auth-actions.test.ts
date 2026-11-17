import { beforeEach, describe, expect, it, vi } from 'vitest';

const { auth, signOut, update } = vi.hoisted(() => ({
  auth: vi.fn(),
  signOut: vi.fn(),
  update: vi.fn(),
}));

vi.mock('@/auth', () => ({ auth, signOut }));
vi.mock('@nextcalc/database', () => ({ prisma: { user: { update } } }));

import { revokeAllSessions } from './auth-actions';

describe('revokeAllSessions', () => {
  beforeEach(() => {
    auth.mockReset();
    signOut.mockReset();
    update.mockReset();
  });

  it('increments the signed-in user tokenVersion and clears this session', async () => {
    auth.mockResolvedValue({ user: { id: 'u1' } });
    update.mockResolvedValue({});

    const result = await revokeAllSessions();

    expect(result).toEqual({ success: true });
    expect(update).toHaveBeenCalledWith({
      where: { id: 'u1' },
      data: { tokenVersion: { increment: 1 } },
    });
    expect(signOut).toHaveBeenCalledWith({ redirect: false });
  });

  it('refuses without a session and touches nothing', async () => {
    auth.mockResolvedValue(null);

    const result = await revokeAllSessions();

    expect(result.success).toBe(false);
    expect(update).not.toHaveBeenCalled();
    expect(signOut).not.toHaveBeenCalled();
  });
});

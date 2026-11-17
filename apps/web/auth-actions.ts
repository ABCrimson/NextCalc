'use server';

/**
 * Server Actions for session management.
 *
 * - revokeAllSessions: increments the signed-in user's `tokenVersion`, which
 *   makes the jwt callback in `auth.ts` reject every JWT minted before it,
 *   then clears the caller's own session cookie.
 */

import { prisma } from '@nextcalc/database';
import { auth, signOut } from '@/auth';
import type { ActionResult } from '@/lib/actions/types';

export async function revokeAllSessions(): Promise<ActionResult> {
  const session = await auth();
  if (!session?.user?.id) {
    return { success: false, error: 'Unauthorized' };
  }

  try {
    await prisma.user.update({
      where: { id: session.user.id },
      data: { tokenVersion: { increment: 1 } },
    });
  } catch (error) {
    console.error('revokeAllSessions error:', error);
    return { success: false, error: 'Failed to sign out other sessions' };
  }

  await signOut({ redirect: false });
  return { success: true };
}

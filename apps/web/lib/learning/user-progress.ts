import 'server-only';

import { prisma } from '@nextcalc/database';

/**
 * The user's UserProgress row, created on first use.
 *
 * Server-only helper for the learning Server Actions. It must never be
 * exported from a `'use server'` module: every async export of such a module
 * is a callable action, and this one trusts the `userId` it is given.
 */
export async function getOrCreateUserProgress(userId: string) {
  return prisma.userProgress.upsert({
    where: { userId },
    update: {},
    create: { userId },
  });
}

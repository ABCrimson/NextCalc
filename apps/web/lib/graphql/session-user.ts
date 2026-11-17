/**
 * Session user loader
 *
 * Loads the signed-in user row for a request. Wrapped in React `cache()` so every
 * caller in one server render (the RSC Apollo client, the NextAuth jwt callback)
 * shares a single `users` query per user id.
 */

import { prisma } from '@nextcalc/database';
import { cache } from 'react';

export const loadSessionUser = cache((id: string) =>
  prisma.user.findUnique({
    where: { id },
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
  }),
);

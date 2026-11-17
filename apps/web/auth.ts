/**
 * NextAuth.js v5 (next-auth@5.0.0-beta.32) Main Configuration
 *
 * Integrates with @auth/prisma-adapter over the shared @nextcalc/database client and extends the session with custom user data.
 *
 * @see https://authjs.dev/getting-started/session-management
 */

import { PrismaAdapter } from '@auth/prisma-adapter';
import { prisma, UserRole } from '@nextcalc/database';
import NextAuth from 'next-auth';
import type { JWT } from 'next-auth/jwt';
import { loadSessionUser } from '@/lib/graphql/session-user';
import { authConfig } from './auth.config';

/**
 * Type guard validating that an unknown value is a {@link UserRole}.
 * Used to safely narrow the role carried on the authenticated user/profile
 * without resorting to unchecked type assertions.
 */
function isUserRole(value: unknown): value is UserRole {
  return typeof value === 'string' && (Object.values(UserRole) as string[]).includes(value);
}

export const {
  handlers: { GET, POST },
  auth,
  signIn,
  signOut,
} = NextAuth({
  ...authConfig,
  // @auth/prisma-adapter declares its parameter as PrismaClient from @prisma/client, which
  // re-exports the never-generated .prisma/client (this schema's prisma-client generator writes
  // to packages/database/src/generated/prisma), so the type is `any` and no cast is needed.
  adapter: PrismaAdapter(prisma),
  session: {
    strategy: 'jwt',
    maxAge: 30 * 24 * 60 * 60, // 30 days
  },
  callbacks: {
    // The `session` payload of an `update` trigger comes from the client
    // (`useSession().update(data)`), so it is never read: an update only
    // re-reads the display fields from the database.
    async jwt({ token, user, trigger }): Promise<JWT | null> {
      const isSignIn = Boolean(user);

      // Initial sign in - add user data to token
      if (user) {
        // user.id is `string | undefined` on the base User type; it is always
        // present for the AdapterUser at initial sign-in. Guard instead of
        // asserting so a missing id can't silently become an empty token.id.
        if (user.id) token.id = user.id;
        token.role = isUserRole(user.role) ? user.role : UserRole.USER;
        // email/name/image are legitimately nullable (OAuth profiles may omit
        // them); the JWT fields are typed `string | null`, so coalesce any
        // `undefined` to `null` to match the declared field type exactly.
        token.email = user.email ?? null;
        token.name = user.name ?? null;
        token.picture = user.image ?? null;
      }

      // Every request re-reads the user row through loadSessionUser, whose
      // React cache() lets the RSC GraphQL client in the same server render
      // reuse this read (in route handlers and server actions it calls
      // through, one read per call). Sign-in stamps the current tokenVersion,
      // later requests are rejected once revokeAllSessions has incremented it,
      // a deleted user row ends the session, and the role always follows the
      // database.
      if (token.id) {
        let dbUser: Awaited<ReturnType<typeof loadSessionUser>>;
        try {
          dbUser = await loadSessionUser(token.id);
        } catch (error) {
          // Deliberate fail-open: when the database is unreachable the token
          // is kept as it is (no revocation, deletion or role check runs) so a
          // database outage does not sign every user out.
          console.warn('Database not available for token refresh:', error);
          return token;
        }

        if (!dbUser) return null;

        if (isSignIn) {
          token.version = dbUser.tokenVersion;
        } else if (dbUser.tokenVersion !== (token.version ?? 0)) {
          return null;
        }

        token.role = dbUser.role;

        if (trigger === 'update') {
          token.name = dbUser.name;
          token.email = dbUser.email;
          token.picture = dbUser.image;
        }
      }

      return token;
    },
    async session({ session, token }) {
      if (token && session.user) {
        // Return a fresh user object: the callback's parameter type also covers the
        // database-session shape whose user.email is a non-null string.
        return {
          ...session,
          user: {
            id: token.id,
            role: token.role,
            email: token.email ?? null,
            name: token.name ?? null,
            image: token.picture ?? null,
          },
        };
      }
      return session;
    },
  },
  events: {
    async signIn({ user, isNewUser, profile }) {
      if (user.id) {
        try {
          // Sync name and image from the latest OAuth provider profile
          if (!isNewUser && profile) {
            const providerName = profile.name as string | undefined;
            const providerImage = (profile.picture ?? profile['avatar_url']) as string | undefined;
            const updates: Record<string, string> = {};
            if (providerName && providerName !== user.name) {
              updates['name'] = providerName;
            }
            // Custom same-origin avatars (paths like /icons/levels/*.svg) are user-curated and must survive OAuth sign-ins.
            const imageIsSyncable = !user.image || user.image.startsWith('http');
            if (providerImage && imageIsSyncable && providerImage !== user.image) {
              updates['image'] = providerImage;
            }
            if (Object.keys(updates).length > 0) {
              await prisma.user.update({
                where: { id: user.id },
                data: updates,
              });
            }
          }

          // Log sign-in event
          await prisma.auditLog.create({
            data: {
              userId: user.id,
              action: isNewUser ? 'register' : 'signin',
              entity: 'user',
              entityId: user.id,
              metadata: {
                email: user.email,
                provider: 'oauth',
              },
            },
          });
        } catch (error) {
          // Database not available - skip audit log
          console.warn('Database not available for audit log:', error);
        }
      }
    },
    async signOut(params) {
      // Log sign-out event
      const token = 'token' in params ? params.token : null;
      if (token?.id) {
        try {
          await prisma.auditLog.create({
            data: {
              userId: token.id,
              action: 'signout',
              entity: 'user',
              entityId: token.id,
            },
          });
        } catch (error) {
          // Database not available - skip audit log
          console.warn('Database not available for audit log:', error);
        }
      }
    },
  },
  debug: process.env.NODE_ENV === 'development',
});

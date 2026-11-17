/**
 * NextAuth.js v5 base configuration, shared by proxy.ts and auth.ts
 *
 * It holds only what needs no database:
 * - OAuth providers (Google, GitHub) — only enabled when credentials are set
 * - The secret (AUTH_SECRET) and the sign-in page
 *
 * auth.ts adds the session strategy, the Prisma adapter and the callbacks.
 * Route protection lives in proxy.ts, which builds locale-aware redirects.
 *
 * @see https://authjs.dev/getting-started
 */

import type { NextAuthConfig } from 'next-auth';
import type { Provider } from 'next-auth/providers';
import GitHub from 'next-auth/providers/github';
import Google from 'next-auth/providers/google';

// Only include providers whose credentials are configured.
// Accept multiple env-var naming conventions (AUTH_*, *_CLIENT_*, legacy *_ID/*_SECRET).
const providers: Provider[] = [];

const githubId = (
  process.env['AUTH_GITHUB_ID'] ||
  process.env['GITHUB_CLIENT_ID'] ||
  process.env['GITHUB_ID'] ||
  ''
).trim();
const githubSecret = (
  process.env['AUTH_GITHUB_SECRET'] ||
  process.env['GITHUB_CLIENT_SECRET'] ||
  process.env['GITHUB_SECRET'] ||
  ''
).trim();

if (githubId && githubSecret) {
  providers.push(
    GitHub({
      clientId: githubId,
      clientSecret: githubSecret,
    }),
  );
}

const googleId = (
  process.env['AUTH_GOOGLE_ID'] ||
  process.env['GOOGLE_CLIENT_ID'] ||
  process.env['GOOGLE_ID'] ||
  ''
).trim();
const googleSecret = (
  process.env['AUTH_GOOGLE_SECRET'] ||
  process.env['GOOGLE_CLIENT_SECRET'] ||
  process.env['GOOGLE_SECRET'] ||
  ''
).trim();

if (googleId && googleSecret) {
  providers.push(
    Google({
      clientId: googleId,
      clientSecret: googleSecret,
    }),
  );
}

const secret = process.env['AUTH_SECRET']?.trim();
if (!secret && process.env['NODE_ENV'] === 'production') {
  throw new Error('AUTH_SECRET environment variable must be set in production');
}

export const authConfig = {
  ...(secret ? { secret } : {}),
  providers,
  pages: {
    signIn: '/auth/signin',
  },
} satisfies NextAuthConfig;

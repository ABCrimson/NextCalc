import { expect, test as setup } from '@playwright/test';
import { encode } from 'next-auth/jwt';
import {
  AUTH_ENV_SKIP_REASON,
  AUTH_STORAGE_STATE,
  E2E_USER,
  hasAuthEnv,
  SESSION_COOKIE,
} from './auth-state';

/**
 * Signs the e2e user in without an OAuth round trip: the app uses JWT sessions
 * (auth.ts), so a session is a cookie holding a JWT encrypted with AUTH_SECRET.
 * The token carries the user row's current tokenVersion, which the jwt callback
 * checks on every request.
 *
 * `@nextcalc/database` is an ES module (it uses `import.meta`) while Playwright
 * loads this package's specs as CommonJS, so it is imported dynamically: Node
 * then loads it as ESM, and only when the setup actually runs.
 */
setup('sign in the e2e user', async ({ page, baseURL }) => {
  setup.skip(!hasAuthEnv, AUTH_ENV_SKIP_REASON);
  const secret = process.env['AUTH_SECRET']?.trim();
  if (!secret || !baseURL) throw new Error('AUTH_SECRET and baseURL are required');
  const { disconnectDatabase, prisma, UserRole } = await import('@nextcalc/database');

  try {
    const user = await prisma.user.upsert({
      where: { email: E2E_USER.email },
      update: { role: UserRole.USER },
      create: { email: E2E_USER.email, name: E2E_USER.name, role: UserRole.USER },
      select: { id: true, email: true, name: true, role: true, tokenVersion: true },
    });

    const sessionToken = await encode({
      secret,
      salt: SESSION_COOKIE,
      token: {
        sub: user.id,
        id: user.id,
        role: user.role,
        email: user.email,
        name: user.name,
        version: user.tokenVersion,
      },
    });

    await page.context().addCookies([
      {
        name: SESSION_COOKIE,
        value: sessionToken,
        url: baseURL,
        httpOnly: true,
        sameSite: 'Lax',
      },
    ]);

    // The server accepts the cookie: the session endpoint returns the user.
    const session = await page.request.get('/api/auth/session');
    expect(session.ok()).toBe(true);
    expect(await session.json()).toMatchObject({ user: { email: E2E_USER.email } });

    await page.context().storageState({ path: AUTH_STORAGE_STATE });
  } finally {
    await disconnectDatabase();
  }
});

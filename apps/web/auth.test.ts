import { UserRole } from '@nextcalc/database';
import type { NextAuthConfig } from 'next-auth';
import type { JWT } from 'next-auth/jwt';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadSessionUser } from '@/lib/graphql/session-user';

const { findUnique, captured } = vi.hoisted(() => ({
  findUnique: vi.fn(),
  captured: { config: undefined as NextAuthConfig | undefined },
}));

vi.mock('@nextcalc/database', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@nextcalc/database')>()),
  prisma: { user: { findUnique } },
}));
// Wrap the real loader in a spy so a test can prove the jwt callback reads the
// row through loadSessionUser (the cache()-shared read), not an inline query.
// vi.fn(impl) keeps calling through after the config's mockReset between tests.
vi.mock('@/lib/graphql/session-user', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/graphql/session-user')>();
  return { loadSessionUser: vi.fn(actual.loadSessionUser) };
});
vi.mock('@auth/prisma-adapter', () => ({ PrismaAdapter: () => ({}) }));
vi.mock('next-auth', () => ({
  default: (config: NextAuthConfig) => {
    captured.config = config;
    return {
      handlers: { GET: vi.fn(), POST: vi.fn() },
      auth: vi.fn(),
      signIn: vi.fn(),
      signOut: vi.fn(),
    };
  },
}));

type JwtParams = Parameters<NonNullable<NonNullable<NextAuthConfig['callbacks']>['jwt']>>[0];

async function runJwt(params: Partial<JwtParams> & { token: JWT }): Promise<JWT | null> {
  await import('./auth');
  const jwt = captured.config?.callbacks?.jwt;
  if (!jwt) throw new Error('jwt callback not registered');
  return (await jwt(params as JwtParams)) as JWT | null;
}

const victimRow = {
  tokenVersion: 0,
  role: UserRole.ADMIN,
  name: 'Victim',
  email: 'victim@example.com',
  image: null,
};

const attackerToken: JWT = {
  id: 'attacker',
  role: UserRole.USER,
  version: 0,
  name: 'Attacker',
  email: 'attacker@example.com',
  picture: null,
};

describe('auth session callback', () => {
  type SessionParams = Parameters<
    NonNullable<NonNullable<NextAuthConfig['callbacks']>['session']>
  >[0];

  async function runSession(token: JWT): Promise<{ user: Record<string, unknown> }> {
    await import('./auth');
    const session = captured.config?.callbacks?.session;
    if (!session) throw new Error('session callback not registered');
    const params = {
      session: { user: { id: '', role: UserRole.USER }, expires: '' },
      token,
    } as unknown as SessionParams;
    return (await session(params)) as unknown as { user: Record<string, unknown> };
  }

  it('exposes missing profile fields as null, not empty strings', async () => {
    const token = { id: 'u1', role: UserRole.USER, version: 0 } as JWT;
    const { user } = await runSession(token);

    expect(user['image']).toBeNull();
    expect(user['name']).toBeNull();
    expect(user['email']).toBeNull();
    expect(user['id']).toBe('u1');
  });

  it('passes present profile fields through', async () => {
    const { user } = await runSession({ ...attackerToken, picture: '/a.png' });

    expect(user['image']).toBe('/a.png');
    expect(user['name']).toBe('Attacker');
    expect(user['email']).toBe('attacker@example.com');
  });
});

describe('auth jwt callback', () => {
  beforeEach(() => {
    findUnique.mockReset();
  });

  it('reads the user row through the shared loadSessionUser loader', async () => {
    findUnique.mockResolvedValue({ ...victimRow, tokenVersion: 0, role: UserRole.USER });

    await runJwt({ token: { ...attackerToken, id: 'u1', version: 0 } });

    expect(vi.mocked(loadSessionUser)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(loadSessionUser)).toHaveBeenCalledWith('u1');
    // The query is loadSessionUser's ten-field select, not a narrower inline one.
    expect(findUnique).toHaveBeenCalledTimes(1);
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

  it('ignores identity and authorization fields in a client session update', async () => {
    findUnique.mockResolvedValue({ ...victimRow, role: UserRole.USER, name: 'Attacker' });

    const token = await runJwt({
      token: { ...attackerToken },
      trigger: 'update',
      session: { id: 'victim', role: UserRole.ADMIN, version: 7, name: 'Forged' },
    });

    expect(token?.id).toBe('attacker');
    expect(token?.role).toBe(UserRole.USER);
    expect(token?.version).toBe(0);
    // Display fields come from the database row, never from the client payload.
    expect(token?.name).toBe('Attacker');
  });

  it('refreshes display fields from the database on a session update', async () => {
    findUnique.mockResolvedValue({
      tokenVersion: 0,
      role: UserRole.USER,
      name: 'Renamed',
      email: 'new@example.com',
      image: '/icons/levels/level-3.svg',
    });

    const token = await runJwt({ token: { ...attackerToken }, trigger: 'update', session: {} });

    expect(token?.name).toBe('Renamed');
    expect(token?.email).toBe('new@example.com');
    expect(token?.picture).toBe('/icons/levels/level-3.svg');
  });

  it('mints the token with the current database tokenVersion at sign-in', async () => {
    findUnique.mockResolvedValue({ ...victimRow, tokenVersion: 3, role: UserRole.USER });

    const token = await runJwt({
      token: {} as JWT,
      user: { id: 'u1', email: 'u1@example.com', name: 'U1', image: null },
      trigger: 'signIn',
    });

    expect(token).not.toBeNull();
    expect(token?.version).toBe(3);

    // The next request with that token is still valid.
    findUnique.mockResolvedValue({ ...victimRow, tokenVersion: 3, role: UserRole.USER });
    const refreshed = await runJwt({ token: token as JWT });
    expect(refreshed).not.toBeNull();
  });

  it('rejects a token whose version is behind the database after revocation', async () => {
    findUnique.mockResolvedValue({ ...victimRow, tokenVersion: 1, role: UserRole.USER });

    const token = await runJwt({ token: { ...attackerToken, version: 0 } });

    expect(token).toBeNull();
  });

  it('ends the session of a user whose row was deleted', async () => {
    findUnique.mockResolvedValue(null);

    const token = await runJwt({ token: { ...attackerToken, id: 'u1', version: 0 } });

    expect(findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'u1' } }));
    expect(token).toBeNull();
  });

  it('keeps the session of a user whose row matches the token', async () => {
    findUnique.mockResolvedValue({ ...victimRow, tokenVersion: 0, role: UserRole.USER });

    const token = await runJwt({ token: { ...attackerToken, id: 'u1', version: 0 } });

    expect(token).not.toBeNull();
    expect(token?.id).toBe('u1');
    expect(token?.role).toBe(UserRole.USER);
  });

  it('refuses a sign-in whose user row is missing', async () => {
    findUnique.mockResolvedValue(null);

    const token = await runJwt({
      token: {} as JWT,
      user: { id: 'u1', email: 'u1@example.com', name: 'U1', image: null },
      trigger: 'signIn',
    });

    expect(token).toBeNull();
  });

  it('keeps the token when the database is unreachable', async () => {
    findUnique.mockRejectedValue(new Error('connection refused'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const token = await runJwt({ token: { ...attackerToken } });

    expect(token?.id).toBe('attacker');
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});

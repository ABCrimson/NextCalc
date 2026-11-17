import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

async function loadConfig() {
  vi.resetModules();
  return (await import('./auth.config')).authConfig;
}

describe('authConfig', () => {
  beforeEach(() => {
    for (const name of [
      'AUTH_SECRET',
      'NEXTAUTH_SECRET',
      'AUTH_GOOGLE_ID',
      'AUTH_GOOGLE_SECRET',
      'GOOGLE_ID',
      'GOOGLE_SECRET',
      'AUTH_GITHUB_ID',
      'AUTH_GITHUB_SECRET',
      'GITHUB_CLIENT_ID',
      'GITHUB_CLIENT_SECRET',
      'GITHUB_ID',
      'GITHUB_SECRET',
    ]) {
      vi.stubEnv(name, '');
    }
    vi.stubEnv('GOOGLE_CLIENT_ID', 'google-id');
    vi.stubEnv('GOOGLE_CLIENT_SECRET', 'google-secret');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('signs in with Google without forcing the consent screen or requesting offline access', async () => {
    const config = await loadConfig();
    const google = config.providers.find(
      (p) => typeof p === 'object' && 'id' in p && p.id === 'google',
    ) as { options?: { authorization?: unknown } } | undefined;

    expect(google).toBeDefined();
    const params = JSON.stringify(google?.options?.authorization ?? {});
    expect(params).not.toContain('consent');
    expect(params).not.toContain('offline');
  });

  it('leaves route protection to proxy.ts instead of an unused authorized callback', async () => {
    const config = await loadConfig();
    expect('callbacks' in config).toBe(false);
  });

  it('reads the secret from AUTH_SECRET', async () => {
    vi.stubEnv('AUTH_SECRET', ' s3cret ');
    const config = await loadConfig();
    expect(config.secret).toBe('s3cret');
  });

  it('requires AUTH_SECRET in production and does not accept the NextAuth v4 name', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('NEXTAUTH_SECRET', 'legacy');
    await expect(loadConfig()).rejects.toThrow('AUTH_SECRET');
  });
});

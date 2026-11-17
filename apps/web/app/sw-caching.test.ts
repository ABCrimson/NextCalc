import type { RouteMatchCallbackOptions, RuntimeCaching } from 'serwist';
import { NetworkOnly } from 'serwist';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const ORIGIN = 'https://nextcalc.example';

/** Loads the production rule list: `defaultCache` branches on NODE_ENV at import time. */
async function loadProductionCaching() {
  vi.resetModules();
  vi.stubEnv('NODE_ENV', 'production');
  return import('./sw-caching');
}

/** Mirrors Serwist's router: the first rule whose method and matcher accept the request wins. */
function firstMatch(rules: RuntimeCaching[], href: string, init: RequestInit = {}) {
  const url = new URL(href);
  const request = new Request(url, init);
  const method = request.method;
  const sameOrigin = url.origin === ORIGIN;
  return rules.find((rule) => {
    if ((rule.method ?? 'GET') !== method) return false;
    const { matcher } = rule;
    if (matcher instanceof RegExp) return matcher.test(url.href);
    if (typeof matcher === 'string') return new URL(matcher, ORIGIN).href === url.href;
    return Boolean(matcher({ url, request, sameOrigin } as unknown as RouteMatchCallbackOptions));
  });
}

describe('service worker runtime caching', () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it.each([
    '/api/progress',
    '/api/favorites?limit=10',
    '/api/worksheets/abc',
    '/api/auth/session',
    '/api/export.json',
  ])('never stores per-user API response %s in Cache Storage', async (path) => {
    const { runtimeCaching } = await loadProductionCaching();
    const rule = firstMatch(runtimeCaching, `${ORIGIN}${path}`);
    expect(rule?.handler).toBeInstanceOf(NetworkOnly);
  });

  it('keeps the default caching for static assets', async () => {
    const { runtimeCaching } = await loadProductionCaching();
    const rule = firstMatch(runtimeCaching, `${ORIGIN}/_next/static/chunks/app.js`);
    expect(rule?.handler).not.toBeInstanceOf(NetworkOnly);
  });
});

describe('clearRuntimeCaches', () => {
  function fakeStorage(names: string[]) {
    const store = new Set(names);
    return {
      keys: vi.fn(async () => [...store]),
      delete: vi.fn(async (name: string) => store.delete(name)),
      remaining: () => [...store],
    };
  }

  it('deletes every runtime cache and keeps the precache', async () => {
    const { clearRuntimeCaches } = await import('./sw-caching');
    const storage = fakeStorage([
      'serwist-precache-v2-scope',
      'apis',
      'pages',
      'pages-rsc',
      'others',
    ]);
    const deleted = await clearRuntimeCaches(
      storage as unknown as CacheStorage,
      'serwist-precache-v2-scope',
    );
    expect(deleted).toEqual(['apis', 'pages', 'pages-rsc', 'others']);
    expect(storage.remaining()).toEqual(['serwist-precache-v2-scope']);
  });

  it("keeps Serwist's own precache name by default", async () => {
    const { clearRuntimeCaches } = await import('./sw-caching');
    const { cacheNames } = await import('serwist');
    const storage = fakeStorage([cacheNames.precache, 'pages']);
    await clearRuntimeCaches(storage as unknown as CacheStorage);
    expect(storage.remaining()).toEqual([cacheNames.precache]);
  });
});

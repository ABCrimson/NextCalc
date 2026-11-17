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

describe('offline fallback', () => {
  /**
   * The part of Serwist's `handlerDidError` param a fallback matcher reads. Node's
   * Request always reports `destination: ''`, so the browser's value is set here.
   */
  function failedRequest(path: string, destination: RequestDestination) {
    const request = new Request(`${ORIGIN}${path}`);
    Object.defineProperty(request, 'destination', { value: destination });
    return { request };
  }

  it('covers exactly the locales the app routes', async () => {
    const { OFFLINE_LOCALES } = await import('./sw-offline');
    const { routing } = await import('@/i18n/routing');
    expect(OFFLINE_LOCALES).toEqual(routing.locales);
  });

  it.each([
    ['/de/plot', '/de/~offline'],
    ['/ja', '/ja/~offline'],
    ['/zh/solver/ode', '/zh/~offline'],
    ['/', '/en/~offline'],
    ['/plot', '/en/~offline'],
    ['/deutsch/plot', '/en/~offline'],
  ])('sends a failed navigation to %s to %s', async (path, expected) => {
    const { offlineFallbackUrl } = await import('./sw-offline');
    expect(offlineFallbackUrl(path)).toBe(expected);
  });

  it('precaches one localized offline page per locale under one revision', async () => {
    const { OFFLINE_LOCALES, offlinePrecacheEntries } = await import('./sw-offline');
    const entries = offlinePrecacheEntries('abc123');
    expect(entries).toEqual(
      OFFLINE_LOCALES.map((locale) => ({ url: `/${locale}/~offline`, revision: 'abc123' })),
    );
  });

  it('serves every fallback URL from the precache list', async () => {
    const { offlineFallbackEntries, offlinePrecacheEntries } = await import('./sw-offline');
    const precached = new Set(offlinePrecacheEntries('r').map((entry) => entry.url));
    for (const { url } of offlineFallbackEntries) expect(precached.has(url)).toBe(true);
  });

  it.each([
    ['/de/plot-never-visited', '/de/~offline'],
    ['/', '/en/~offline'],
    ['/fr/matrix', '/fr/~offline'],
  ])('picks the first matching fallback for a document request to %s', async (path, expected) => {
    const { offlineFallbackEntries } = await import('./sw-offline');
    // PrecacheFallbackPlugin walks the entries in order and serves the first match.
    const match = offlineFallbackEntries.find((entry) =>
      entry.matcher(failedRequest(path, 'document')),
    );
    expect(match?.url).toBe(expected);
  });

  it('gives no fallback to failed non-document requests', async () => {
    const { offlineFallbackEntries } = await import('./sw-offline');
    const param = failedRequest('/de/_next/static/chunks/app.js', 'script');
    expect(offlineFallbackEntries.some((entry) => entry.matcher(param))).toBe(false);
  });
});

import { defaultCache } from '@serwist/next/worker';
import type { RuntimeCaching } from 'serwist';
import { cacheNames, NetworkOnly } from 'serwist';

/**
 * Runtime caching rules for the service worker.
 *
 * Serwist's `defaultCache` stores same-origin `/api/` GET responses in a
 * NetworkFirst `apis` cache. Those responses carry per-user data (the
 * worksheets list, GraphQL, the session), so a NetworkOnly rule for `/api/` comes first and
 * the API never reaches Cache Storage. The remaining defaults apply unchanged.
 */
export const runtimeCaching: RuntimeCaching[] = [
  {
    matcher: ({ sameOrigin, url: { pathname } }) => sameOrigin && pathname.startsWith('/api/'),
    handler: new NetworkOnly(),
  },
  ...defaultCache,
];

/** The cache that `defaultCache` used for `/api/` responses before the NetworkOnly rule existed. */
export const LEGACY_API_CACHE = 'apis';

/**
 * Message a page posts to the active service worker on sign-out:
 * `navigator.serviceWorker.controller?.postMessage({ type: CLEAR_USER_CACHES_MESSAGE })`.
 * When the message carries a MessagePort, the worker answers `{ cleared: true }`
 * on it once the caches are gone.
 */
export const CLEAR_USER_CACHES_MESSAGE = 'nextcalc:clear-user-caches';

/**
 * Deletes every runtime cache (pages, RSC payloads, API responses, assets) and
 * keeps only the precache, which holds the build's static files and the
 * offline fallback and carries no user data.
 */
export async function clearRuntimeCaches(
  storage: CacheStorage,
  precacheName: string = cacheNames.precache,
): Promise<string[]> {
  const names = (await storage.keys()).filter((name) => name !== precacheName);
  await Promise.all(names.map((name) => storage.delete(name)));
  return names;
}

import type { PrecacheEntry, SerwistGlobalConfig } from 'serwist';
import { addEventListeners, createSerwist, RuntimeCache } from 'serwist';
// Relative specifiers only: @serwist/next bundles this file through its own webpack
// child compilation, and its types and docs do not promise that the `@/` alias resolves there.
import { CLEAR_USER_CACHES_MESSAGE } from '../lib/sw/messages';
import { clearRuntimeCaches, LEGACY_API_CACHE, runtimeCaching } from './sw-caching';
import { offlineFallbackEntries } from './sw-offline';

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

// createSerwist() + addEventListeners() set up the worker; runtime caching and
// the offline fallback live in a RuntimeCache extension, precache entries
// under `precache`.
const serwist = createSerwist({
  precache: {
    entries: self.__SW_MANIFEST ?? [],
    // Evict stale precache buckets from prior SW versions; parallelize fetches.
    cleanupOutdatedCaches: true,
    concurrency: 10,
  },
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  disableDevLogs: true,
  extensions: [
    // A failed navigation gets its locale's offline page, which next.config.ts
    // precaches for every locale.
    new RuntimeCache(runtimeCaching, {
      fallbacks: { entries: offlineFallbackEntries },
    }),
  ],
});

addEventListeners(serwist);

// API responses are network-only, so a cache of them left by an earlier worker
// holds nothing but stale per-user data.
self.addEventListener('activate', (event) => {
  event.waitUntil(self.caches.delete(LEGACY_API_CACHE));
});

// On sign-out the page asks the worker to drop every runtime cache, so the
// next person on a shared device sees none of the previous user's pages or data.
self.addEventListener('message', (event) => {
  if (event.data?.type !== CLEAR_USER_CACHES_MESSAGE) return;
  event.waitUntil(
    clearRuntimeCaches(self.caches).then(() => {
      event.ports[0]?.postMessage({ cleared: true });
    }),
  );
});

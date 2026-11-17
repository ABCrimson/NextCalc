import type { PrecacheEntry, SerwistGlobalConfig } from 'serwist';
import { addEventListeners, createSerwist, RuntimeCache } from 'serwist';
import {
  CLEAR_USER_CACHES_MESSAGE,
  clearRuntimeCaches,
  LEGACY_API_CACHE,
  runtimeCaching,
} from './sw-caching';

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
    new RuntimeCache(runtimeCaching, {
      fallbacks: {
        entries: [
          {
            url: '/~offline',
            matcher({ request }) {
              return request.destination === 'document';
            },
          },
        ],
      },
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

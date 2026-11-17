/**
 * Message a page posts to the active service worker on sign-out:
 * `navigator.serviceWorker.controller?.postMessage({ type: CLEAR_USER_CACHES_MESSAGE })`.
 * When the message carries a MessagePort, the worker answers `{ cleared: true }`
 * on it once the caches are gone.
 *
 * It lives in `lib/` because both the worker (`app/sw.ts`) and the page
 * (`components/layout/navigation.tsx`) need it, and `components/` may not import `app/`.
 */
export const CLEAR_USER_CACHES_MESSAGE = 'nextcalc:clear-user-caches';

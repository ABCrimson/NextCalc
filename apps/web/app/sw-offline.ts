/**
 * Offline fallback for the service worker.
 *
 * The offline page lives under `app/[locale]/~offline`, so each locale has its
 * own URL. `next.config.ts` precaches all of them (`offlinePrecacheEntries`)
 * and `sw.ts` serves the one matching the failed navigation's locale
 * (`offlineFallbackEntries`). Serwist answers a fallback only from the
 * precache, so every fallback URL must be in the precache list.
 *
 * This module imports nothing: `next.config.ts` loads it in Node at build time
 * and the worker bundle stays free of next-intl. `sw-caching.test.ts` checks
 * that `OFFLINE_LOCALES` equals `routing.locales` from `@/i18n/routing`.
 */

/** Every locale the app routes, in `routing.locales` order. */
export const OFFLINE_LOCALES = ['en', 'ru', 'es', 'uk', 'de', 'fr', 'ja', 'zh'] as const;

type OfflineLocale = (typeof OFFLINE_LOCALES)[number];

const DEFAULT_OFFLINE_LOCALE: OfflineLocale = 'en';

function isOfflineLocale(segment: string): segment is OfflineLocale {
  return (OFFLINE_LOCALES as readonly string[]).includes(segment);
}

function offlinePageUrl(locale: OfflineLocale): string {
  return `/${locale}/~offline`;
}

/**
 * The offline page for a navigation to `pathname`: the page of the locale in the
 * path's first segment, or the default locale's page when that segment is not a
 * locale (the proxy would have redirected such a path to `/en/...`).
 */
export function offlineFallbackUrl(pathname: string): string {
  const segment = pathname.split('/')[1] ?? '';
  return offlinePageUrl(isOfflineLocale(segment) ? segment : DEFAULT_OFFLINE_LOCALE);
}

/** Precache entries (Serwist `additionalPrecacheEntries`) for every locale's offline page. */
export function offlinePrecacheEntries(revision: string): { url: string; revision: string }[] {
  return OFFLINE_LOCALES.map((locale) => ({ url: offlinePageUrl(locale), revision }));
}

/**
 * Fallback entries for Serwist's `RuntimeCache` `fallbacks.entries`: when a
 * document request fails, the entry whose URL is that request's offline page
 * matches. The matcher reads only `request` from `handlerDidError`'s param.
 */
export const offlineFallbackEntries: {
  url: string;
  matcher: (param: { request: Request }) => boolean;
}[] = OFFLINE_LOCALES.map((locale) => {
  const url = offlinePageUrl(locale);
  return {
    url,
    matcher: ({ request }) =>
      request.destination === 'document' &&
      offlineFallbackUrl(new URL(request.url).pathname) === url,
  };
});

/**
 * Routes that need a session, shared by the proxy (which sends signed-out
 * visitors to sign-in) and the sign-in page (whose guest link must not send
 * them straight back).
 */

import { routing } from '@/i18n/routing';

/** Routes that require a session, without the locale prefix; each also covers its sub-paths. */
export const PROTECTED_ROUTES = ['/worksheets', '/settings', '/forum/new', '/profile'] as const;

/** Matches the locale prefix of a pathname (`/de`, `/de/...`) and captures the locale. */
const LOCALE_PREFIX = new RegExp(`^/(${routing.locales.join('|')})(?=/|$)`);

/** Whether `path` (without the locale prefix) is a protected route or one of its sub-paths. */
export function isProtectedPath(path: string): boolean {
  return PROTECTED_ROUTES.some((route) => path === route || path.startsWith(`${route}/`));
}

/**
 * Splits a locale-prefixed pathname into its locale and the rest (`/` when
 * nothing follows the locale), or returns null when it carries no locale.
 */
export function splitLocale(pathname: string): { locale: string; path: string } | null {
  const locale = LOCALE_PREFIX.exec(pathname)?.[1];
  if (locale === undefined) return null;
  return { locale, path: pathname.slice(locale.length + 1) || '/' };
}

/**
 * Where the sign-in page's "continue without signing in" link goes.
 *
 * The base below only lets `URL` parse a relative value; the result never
 * carries a host, so an absolute or protocol-relative callback yields a path
 * of this app, never a link to another origin.
 *
 * @param callbackUrl - A same-origin path, already passed through `safeCallbackUrl`.
 * @param locale - The sign-in page's locale.
 * @returns The localized home (`/<locale>`) when the callback is `/` or a
 *   protected route, which would only send a guest back to sign-in; otherwise
 *   the callback's path, search and hash under the sign-in page's own locale,
 *   so the link never crosses the `[locale]` root param (spec 6.4, ruling 167).
 */
export function guestHref(callbackUrl: string, locale: string): string {
  const { pathname, search, hash } = new URL(callbackUrl, 'https://app.invalid');
  const path = splitLocale(pathname)?.path ?? pathname;
  return path === '/' || isProtectedPath(path) ? `/${locale}` : `/${locale}${path}${search}${hash}`;
}

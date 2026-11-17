/**
 * Permanent redirects for retired route aliases, served by `redirects()` in
 * next.config.ts. A redirect there runs before rendering, so it answers with a
 * real 308; `permanentRedirect()` inside a page under a segment with
 * `loading.tsx` can only answer 200 with a meta refresh, because the response
 * is already streaming.
 */

import type { NextConfig } from 'next';
import { routing } from '../i18n/routing';

type Redirect = Awaited<ReturnType<NonNullable<NextConfig['redirects']>>>[number];

/** `:locale` restricted to the app's locales, so no other first segment matches. */
const LOCALE_PARAM = `:locale(${routing.locales.join('|')})`;

/** Retired alias → current route, both without the locale prefix. */
export const LEGACY_ALIASES = {
  '/algorithms/crypto': '/algorithms/zero-knowledge',
  '/algorithms/graphs': '/algorithms/pagerank',
} as const;

export function legacyRedirects(): Redirect[] {
  return Object.entries(LEGACY_ALIASES).map(([from, to]) => ({
    source: `/${LOCALE_PARAM}${from}`,
    destination: `/:locale${to}`,
    permanent: true,
  }));
}

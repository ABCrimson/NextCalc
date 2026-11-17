import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { routing } from '@/i18n/routing';
import { LEGACY_ALIASES, legacyRedirects } from '@/lib/legacy-redirects';

/** The page file that serves `route` (no locale prefix) under `app/[locale]`. */
function pageFile(route: string): string {
  return join(__dirname, '..', 'app', '[locale]', ...route.split('/').filter(Boolean), 'page.tsx');
}

describe('legacyRedirects', () => {
  const locales = routing.locales.join('|');

  it('permanently redirects /:locale/algorithms/crypto and /:locale/algorithms/graphs', () => {
    expect(legacyRedirects()).toEqual([
      {
        source: `/:locale(${locales})/algorithms/crypto`,
        destination: '/:locale/algorithms/zero-knowledge',
        permanent: true,
      },
      {
        source: `/:locale(${locales})/algorithms/graphs`,
        destination: '/:locale/algorithms/pagerank',
        permanent: true,
      },
    ]);
  });

  it.each([
    ['/algorithms/crypto', '/algorithms/zero-knowledge'],
    ['/algorithms/graphs', '/algorithms/pagerank'],
  ] as const)('sends %s to %s, a route with a page', (alias, target) => {
    expect(LEGACY_ALIASES[alias]).toBe(target);
    expect(existsSync(pageFile(target))).toBe(true);
  });

  it.each(Object.keys(LEGACY_ALIASES))(
    'leaves no page at %s, which the redirect answers first',
    (alias) => {
      expect(existsSync(pageFile(alias))).toBe(false);
    },
  );
});

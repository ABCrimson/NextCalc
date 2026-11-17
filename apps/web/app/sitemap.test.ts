import { describe, expect, it } from 'vitest';
import { routing } from '@/i18n/routing';
import { APP_URL } from './[locale]/seo';
import sitemap from './sitemap';

describe('sitemap', () => {
  const entries = sitemap();

  it('builds every URL from the shared APP_URL', () => {
    expect(entries.length).toBeGreaterThan(0);
    for (const e of entries) expect(e.url.startsWith(`${APP_URL}/`)).toBe(true);
  });

  it('lists every routing locale', () => {
    for (const locale of routing.locales) {
      expect(entries.some((e) => e.url === `${APP_URL}/${locale}`)).toBe(true);
    }
  });

  it('points x-default at the default locale', () => {
    for (const e of entries) {
      const languages = e.alternates?.languages as Record<string, string> | undefined;
      expect(languages?.['x-default']).toBe(languages?.[routing.defaultLocale] ?? '');
    }
  });

  it('omits the permanently redirected algorithm routes', () => {
    for (const e of entries) {
      expect(e.url.endsWith('/algorithms/crypto')).toBe(false);
      expect(e.url.endsWith('/algorithms/graphs')).toBe(false);
    }
  });

  it('lists the zero-knowledge and pagerank pages in every locale', () => {
    for (const locale of routing.locales) {
      for (const slug of ['zero-knowledge', 'pagerank']) {
        expect(entries.some((e) => e.url === `${APP_URL}/${locale}/algorithms/${slug}`)).toBe(true);
      }
    }
  });
});

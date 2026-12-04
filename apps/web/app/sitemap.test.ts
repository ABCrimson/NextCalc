import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { routing } from '@/i18n/routing';
import { TOPICS } from '@/lib/learn/topics';
import { APP_URL } from './[locale]/seo';
import sitemap, { PRIVATE_ROUTES } from './sitemap';

describe('sitemap', () => {
  const entries = sitemap();

  it('builds every URL from the shared APP_URL', () => {
    expect(entries.length).toBeGreaterThan(0);
    for (const e of entries) expect(e.url.startsWith(`${APP_URL}/`)).toBe(true);
  });

  it('lists the static pages and learn topics in every locale, in a fixed order', () => {
    expect(entries).toHaveLength((36 + TOPICS.length) * routing.locales.length);
    expect(entries).toHaveLength(400);
    const prefix = `${APP_URL}/${routing.defaultLocale}`;
    const staticPaths = entries
      .filter((e) => e.url.startsWith(prefix) && !e.url.startsWith(`${prefix}/learn/`))
      .map((e) => e.url.slice(prefix.length));
    expect(staticPaths).toEqual([
      '',
      '/plot',
      '/solver',
      '/solver/ode',
      '/symbolic',
      '/symbolic/taylor',
      '/matrix',
      '/stats',
      '/complex',
      '/units',
      '/graphs-full',
      '/chaos',
      '/fourier',
      '/game-theory',
      '/pde',
      '/pde/3d',
      '/algorithms',
      '/algorithms/astar',
      '/algorithms/dijkstra',
      '/algorithms/graph-traversal',
      '/algorithms/meta-learning',
      '/algorithms/mst',
      '/algorithms/pagerank',
      '/algorithms/quantum',
      '/algorithms/transformers',
      '/algorithms/zero-knowledge',
      '/ml-algorithms',
      '/learn',
      '/practice',
      '/problems',
      '/problems/number-theory',
      '/formulas',
      '/templates',
      '/forum',
      '/worksheet',
      '/gpu-lab',
    ]);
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

  it('lists every static page or names it in PRIVATE_ROUTES', () => {
    const pages: string[] = [];
    const walk = (dir: string, route: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (entry.isFile() && entry.name === 'page.tsx') pages.push(route);
        else if (entry.isDirectory() && !entry.name.startsWith('[')) {
          walk(join(dir, entry.name), `${route}/${entry.name}`);
        }
      }
    };
    walk(join(__dirname, '[locale]'), '');
    expect(pages.length).toBeGreaterThan(30);

    const listedPaths = new Set(
      entries.map((e) => e.url.replace(`${APP_URL}/${routing.defaultLocale}`, '')),
    );
    const privateRoutes: readonly string[] = PRIVATE_ROUTES;
    for (const route of pages) {
      const listed = listedPaths.has(route);
      const priv = privateRoutes.includes(route);
      expect({ route, exactlyOne: listed !== priv }).toEqual({ route, exactlyOne: true });
    }
  });

  it('lists no private route', () => {
    for (const e of entries) {
      for (const route of PRIVATE_ROUTES) expect(e.url.endsWith(route)).toBe(false);
    }
  });

  it('lists every learn topic in every locale with alternates', () => {
    expect(TOPICS.length).toBeGreaterThan(0);
    for (const { slug } of TOPICS) {
      for (const locale of routing.locales) {
        const entry = entries.find((e) => e.url === `${APP_URL}/${locale}/learn/${slug}`);
        expect(entry).toBeDefined();
        const languages = entry?.alternates?.languages as Record<string, string> | undefined;
        expect(languages?.[locale]).toBe(`${APP_URL}/${locale}/learn/${slug}`);
        expect(languages?.['x-default']).toBe(`${APP_URL}/${routing.defaultLocale}/learn/${slug}`);
      }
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

describe('lastModified (the build date)', () => {
  const BUILD_DATE = '2026-11-19T00:00:00.000Z';
  // The home and forum URLs of every locale: dynamicContentPaths in sitemap.ts.
  const stamped = new Set(
    routing.locales.flatMap((locale) => [`${APP_URL}/${locale}`, `${APP_URL}/${locale}/forum`]),
  );

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('stamps the home and forum entries of every locale with BUILD_DATE and no other entry', () => {
    vi.stubEnv('BUILD_DATE', BUILD_DATE);
    const entries = sitemap();
    const dated = entries.filter((entry) => stamped.has(entry.url));
    const undated = entries.filter((entry) => !stamped.has(entry.url));
    expect(dated).toHaveLength(16);
    for (const entry of dated) expect(entry.lastModified).toEqual(new Date(BUILD_DATE));
    expect(undated).toHaveLength(384);
    for (const entry of undated) expect(entry).not.toHaveProperty('lastModified');
  });

  it('sets no lastModified when BUILD_DATE is not defined', () => {
    vi.stubEnv('BUILD_DATE', undefined);
    for (const entry of sitemap()) expect(entry).not.toHaveProperty('lastModified');
  });
});

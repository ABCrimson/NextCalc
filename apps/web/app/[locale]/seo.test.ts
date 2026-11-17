import { describe, expect, it } from 'vitest';
import { routing } from '@/i18n/routing';
import { APP_URL, getJsonLd, getLocaleAlternates, OG_LOCALES } from './seo';

describe('getJsonLd', () => {
  const nodes = getJsonLd('de') as ReadonlyArray<Record<string, unknown>>;

  it('never emits an invented aggregateRating', () => {
    expect(JSON.stringify(nodes)).not.toContain('aggregateRating');
    expect(JSON.stringify(nodes)).not.toContain('AggregateRating');
  });

  it('describes the application with a single node', () => {
    const apps = nodes.filter(
      (n) => n['@type'] === 'WebApplication' || n['@type'] === 'SoftwareApplication',
    );
    expect(apps).toHaveLength(1);
    expect(apps[0]?.['inLanguage']).toBe('de');
    expect(apps[0]?.['url']).toBe(`${APP_URL}/de`);
  });

  it('points sameAs at the real repository', () => {
    const org = nodes.find((n) => n['@type'] === 'Organization');
    expect(org?.['sameAs']).toEqual(['https://github.com/ABCrimson/NextCalc']);
  });
});

describe('getLocaleAlternates', () => {
  it('returns a canonical and one hreflang per routing locale plus x-default', () => {
    const alt = getLocaleAlternates('fr');
    expect(alt.canonical).toBe(`${APP_URL}/fr`);
    const languages = alt.languages as Record<string, string>;
    expect(Object.keys(languages).sort()).toEqual([...routing.locales, 'x-default'].sort());
    expect(languages['ja']).toBe(`${APP_URL}/ja`);
    expect(languages['x-default']).toBe(`${APP_URL}/${routing.defaultLocale}`);
  });

  it('appends the route path to every absolute URL', () => {
    const alt = getLocaleAlternates('fr', '/forum');
    expect(alt.canonical).toBe(`${APP_URL}/fr/forum`);
    const languages = alt.languages as Record<string, string>;
    expect(languages['de']).toBe(`${APP_URL}/de/forum`);
    expect(languages['x-default']).toBe(`${APP_URL}/${routing.defaultLocale}/forum`);
  });
});

describe('OG_LOCALES', () => {
  it('covers exactly the routing locales', () => {
    expect(Object.keys(OG_LOCALES).sort()).toEqual([...routing.locales].sort());
  });
});

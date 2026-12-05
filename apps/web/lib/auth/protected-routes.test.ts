import { describe, expect, it } from 'vitest';
import { guestHref, isProtectedPath, splitLocale } from '@/lib/auth/protected-routes';

describe('isProtectedPath', () => {
  it.each(['/worksheets', '/worksheets/abc', '/settings', '/forum/new', '/profile/x'])(
    'protects %s',
    (path) => {
      expect(isProtectedPath(path)).toBe(true);
    },
  );

  it.each(['/', '/worksheet', '/settings-help', '/forum', '/forum/abc', '/profiles'])(
    'leaves %s public',
    (path) => {
      expect(isProtectedPath(path)).toBe(false);
    },
  );
});

describe('splitLocale', () => {
  it('splits a locale-prefixed pathname', () => {
    expect(splitLocale('/de/settings')).toEqual({ locale: 'de', path: '/settings' });
    expect(splitLocale('/ja')).toEqual({ locale: 'ja', path: '/' });
  });

  it('returns null for an unprefixed pathname or a lookalike prefix', () => {
    expect(splitLocale('/settings')).toBeNull();
    expect(splitLocale('/english/settings')).toBeNull();
  });
});

describe('guestHref', () => {
  it('sends a guest whose callback is a protected route to the localized home', () => {
    expect(guestHref('/en/settings', 'en')).toBe('/en');
    expect(guestHref('/de/forum/new?draft=1#top', 'de')).toBe('/de');
    expect(guestHref('/fr/worksheets/abc', 'fr')).toBe('/fr');
  });

  it('sends a guest to an unprefixed protected callback’s localized home too', () => {
    expect(guestHref('/profile', 'uk')).toBe('/uk');
  });

  it('keeps a public callback’s path, search and hash under the page’s own locale', () => {
    expect(guestHref('/en/calculator?x=1', 'en')).toBe('/en/calculator?x=1');
    expect(guestHref('/es/forum', 'es')).toBe('/es/forum');
    expect(guestHref('/forum?x=1#c', 'en')).toBe('/en/forum?x=1#c');
  });

  it('swaps a foreign locale prefix for the page’s locale, so the link never crosses the [locale] param', () => {
    expect(guestHref('/de/forum/123', 'fr')).toBe('/fr/forum/123');
    expect(guestHref('/de/forum?x=1#c', 'fr')).toBe('/fr/forum?x=1#c');
  });

  it('never returns another origin: an absolute or protocol-relative callback becomes a path of this locale', () => {
    expect(guestHref('https://evil.example/forum?x=1', 'en')).toBe('/en/forum?x=1');
    expect(guestHref('//evil.example/forum', 'en')).toBe('/en/forum');
    expect(guestHref('https://evil.example/', 'en')).toBe('/en');
  });

  it('sends the bare "/" fallback to the localized home', () => {
    expect(guestHref('/', 'ru')).toBe('/ru');
  });
});

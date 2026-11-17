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

  it('keeps a public callback as it is', () => {
    expect(guestHref('/en/calculator?x=1', 'en')).toBe('/en/calculator?x=1');
    expect(guestHref('/es/forum', 'es')).toBe('/es/forum');
  });

  it('sends the bare "/" fallback to the localized home', () => {
    expect(guestHref('/', 'ru')).toBe('/ru');
  });
});

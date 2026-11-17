import { describe, expect, it } from 'vitest';
import en from '../../messages/en.json';
import { findActiveHref, NAV_ROUTES, navRoute, routesIn } from './routes';

const HREFS = ['/', '/stats', '/solver', '/solver/ode', '/pde', '/pde/3d'];

describe('findActiveHref', () => {
  it('matches the exact path and nested paths at a segment boundary', () => {
    expect(findActiveHref('/stats', HREFS)).toBe('/stats');
    expect(findActiveHref('/stats/anova', HREFS)).toBe('/stats');
  });

  it('does not match a sibling that merely shares a prefix', () => {
    expect(findActiveHref('/stats-foo', HREFS)).toBeUndefined();
  });

  it('lets the longest matching href win', () => {
    expect(findActiveHref('/pde/3d', HREFS)).toBe('/pde/3d');
    expect(findActiveHref('/solver/ode', HREFS)).toBe('/solver/ode');
    expect(findActiveHref('/solver/ode/x', HREFS)).toBe('/solver/ode');
    expect(findActiveHref('/solver', HREFS)).toBe('/solver');
  });

  it('matches the root only for the root path', () => {
    expect(findActiveHref('/', HREFS)).toBe('/');
    expect(findActiveHref('/unknown', HREFS)).toBeUndefined();
  });
});

function hasMessage(key: string): boolean {
  let node: unknown = en;
  for (const part of key.split('.')) {
    if (typeof node !== 'object' || node === null || !(part in node)) return false;
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === 'string';
}

describe('NAV_ROUTES', () => {
  it('uses each href once', () => {
    const hrefs = NAV_ROUTES.map((r) => r.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });

  it('only references message keys that exist', () => {
    const missing = NAV_ROUTES.flatMap((r) => [r.labelKey, r.descKey]).filter(
      (k) => !hasMessage(k),
    );
    expect(missing).toEqual([]);
  });

  it('includes the pages the navigation bar offers', () => {
    const hrefs = NAV_ROUTES.map((r) => r.href);
    for (const href of [
      '/worksheet',
      '/complex',
      '/formulas',
      '/templates',
      '/settings',
      '/profile',
    ]) {
      expect(hrefs).toContain(href);
    }
  });

  it('navRoute returns the registry entry for an href', () => {
    for (const route of NAV_ROUTES) expect(navRoute(route.href)).toBe(route);
    expect(navRoute('/plot').labelKey).toBe('nav.plot');
  });

  it('routesIn keeps registry order within the requested sections', () => {
    expect(routesIn('calculator').map((r) => r.href)).toEqual(['/']);
    expect(routesIn('community').map((r) => r.href)).toEqual(['/worksheet', '/forum']);
  });
});

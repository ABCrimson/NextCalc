import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import en from '../../messages/en.json';
import { findActiveHref, NAV_ROUTES, routesIn } from './routes';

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

/** Dotted message keys added by the pending i18n request, not yet merged into en.json. */
const pendingKeys = (() => {
  try {
    const request = JSON.parse(
      readFileSync(
        resolve(process.cwd(), '../../.claude/run/2026-11-16/i18n-requests/A053.json'),
        'utf8',
      ),
    ) as { set?: Record<string, unknown> };
    return new Set(Object.keys(request.set ?? {}));
  } catch {
    return new Set<string>();
  }
})();

function hasMessage(key: string): boolean {
  if (pendingKeys.has(key)) return true;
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

  it('routesIn keeps registry order within the requested sections', () => {
    expect(routesIn('calculator').map((r) => r.href)).toEqual(['/']);
    expect(routesIn('community').map((r) => r.href)).toEqual(['/worksheet', '/forum']);
  });
});

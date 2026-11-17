import { describe, expect, it } from 'vitest';
import { APP_URL } from './[locale]/seo';
import robots from './robots';

describe('robots', () => {
  it('derives the sitemap URL from APP_URL', () => {
    expect(robots().sitemap).toBe(`${APP_URL}/sitemap.xml`);
  });

  it('keeps /_next/ crawlable and blocks only API and admin routes', () => {
    const { rules } = robots();
    const rule = Array.isArray(rules) ? rules[0] : rules;
    expect(rule?.userAgent).toBe('*');
    expect(rule?.allow).toBe('/');
    expect(rule?.disallow).toEqual(['/api/', '/admin/']);
  });
});

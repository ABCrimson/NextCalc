import type { MetadataRoute } from 'next';
import { APP_URL } from './[locale]/seo';

/**
 * robots.txt for NextCalc Pro.
 *
 * Crawlers may fetch everything except API and admin routes; `/_next/` stays
 * crawlable so search engines can load the CSS and JS they need to render
 * pages. The sitemap URL is built from the same `APP_URL` as canonical and
 * JSON-LD URLs.
 *
 * @see https://nextjs.org/docs/app/api-reference/file-conventions/metadata/robots
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/api/', '/admin/'],
    },
    sitemap: `${APP_URL}/sitemap.xml`,
  };
}

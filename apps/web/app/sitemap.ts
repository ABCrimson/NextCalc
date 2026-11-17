import type { MetadataRoute } from 'next';
import { routing } from '@/i18n/routing';
import { TOPICS } from '@/lib/learn/topics';
import { APP_URL } from './[locale]/seo';

/**
 * Sitemap for NextCalc Pro.
 *
 * Lists exactly the public pages, once per locale in `routing.locales`, each with
 * hreflang alternates: the static routes below plus one page per learn topic
 * (`TOPICS`, the same table the topic page pre-renders from).
 *
 * Forum posts, shared calculations and problem detail pages are omitted on purpose:
 * posts and calculations are user content, and the problem browser links database rows by slug
 * (the math-engine bank ids resolve only as a fallback for old URLs).
 * Private and session-only routes are named in `PRIVATE_ROUTES` and marked noindex.
 * The sitemap is a single file; `generateSitemaps` is needed only above 50,000 URLs.
 *
 * @see https://nextjs.org/docs/app/api-reference/file-conventions/metadata/sitemap
 */

type ChangeFrequency = 'always' | 'hourly' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'never';

interface RouteConfig {
  path: string;
  changeFrequency: ChangeFrequency;
  priority: number;
}

/**
 * Pages that exist but are deliberately not listed: sign-in and the session-only pages (noindex)
 * and the service worker offline fallback `/~offline`.
 */
export const PRIVATE_ROUTES = [
  '/auth/signin',
  '/profile',
  '/settings',
  '/forum/new',
  '/worksheets',
  '/~offline',
] as const;

/**
 * All public static routes in the application, organized by category.
 * Dynamic routes ([id], [topic], [code]) are excluded; learn topics are added separately.
 */
const staticRoutes: RouteConfig[] = [
  // ─── Homepage ───────────────────────────────────────────────────────
  { path: '', changeFrequency: 'daily', priority: 1.0 },

  // ─── Core Calculator Tools ──────────────────────────────────────────
  { path: '/plot', changeFrequency: 'weekly', priority: 0.9 },
  { path: '/solver', changeFrequency: 'weekly', priority: 0.9 },
  { path: '/solver/ode', changeFrequency: 'weekly', priority: 0.8 },
  { path: '/symbolic', changeFrequency: 'weekly', priority: 0.9 },
  { path: '/symbolic/taylor', changeFrequency: 'weekly', priority: 0.8 },
  { path: '/matrix', changeFrequency: 'weekly', priority: 0.9 },
  { path: '/stats', changeFrequency: 'weekly', priority: 0.9 },
  { path: '/complex', changeFrequency: 'weekly', priority: 0.8 },
  { path: '/units', changeFrequency: 'weekly', priority: 0.8 },

  // ─── Visualization & Simulation ─────────────────────────────────────
  { path: '/graphs-full', changeFrequency: 'weekly', priority: 0.8 },
  { path: '/chaos', changeFrequency: 'weekly', priority: 0.7 },
  { path: '/fourier', changeFrequency: 'weekly', priority: 0.7 },
  { path: '/game-theory', changeFrequency: 'weekly', priority: 0.7 },
  { path: '/pde', changeFrequency: 'weekly', priority: 0.7 },
  { path: '/pde/3d', changeFrequency: 'weekly', priority: 0.7 },

  // ─── Algorithms ─────────────────────────────────────────────────────
  { path: '/algorithms', changeFrequency: 'weekly', priority: 0.8 },
  { path: '/algorithms/astar', changeFrequency: 'monthly', priority: 0.6 },
  { path: '/algorithms/dijkstra', changeFrequency: 'monthly', priority: 0.6 },
  { path: '/algorithms/graph-traversal', changeFrequency: 'monthly', priority: 0.6 },
  { path: '/algorithms/meta-learning', changeFrequency: 'monthly', priority: 0.6 },
  { path: '/algorithms/mst', changeFrequency: 'monthly', priority: 0.6 },
  { path: '/algorithms/pagerank', changeFrequency: 'monthly', priority: 0.6 },
  { path: '/algorithms/quantum', changeFrequency: 'monthly', priority: 0.6 },
  { path: '/algorithms/transformers', changeFrequency: 'monthly', priority: 0.6 },
  { path: '/algorithms/zero-knowledge', changeFrequency: 'monthly', priority: 0.6 },
  { path: '/ml-algorithms', changeFrequency: 'weekly', priority: 0.7 },

  // ─── Learning & Practice ────────────────────────────────────────────
  { path: '/learn', changeFrequency: 'weekly', priority: 0.8 },
  { path: '/practice', changeFrequency: 'weekly', priority: 0.7 },
  { path: '/problems', changeFrequency: 'weekly', priority: 0.7 },
  { path: '/problems/number-theory', changeFrequency: 'monthly', priority: 0.6 },
  { path: '/formulas', changeFrequency: 'monthly', priority: 0.7 },
  { path: '/templates', changeFrequency: 'monthly', priority: 0.6 },

  // ─── Community ──────────────────────────────────────────────────────
  { path: '/forum', changeFrequency: 'daily', priority: 0.7 },

  // ─── Tools ──────────────────────────────────────────────────────────
  { path: '/worksheet', changeFrequency: 'weekly', priority: 0.6 },
  { path: '/gpu-lab', changeFrequency: 'weekly', priority: 0.7 },
];

/**
 * Build alternates map for hreflang tags across all locales.
 */
function buildAlternates(path: string): Record<string, string> {
  const languages: Record<string, string> = {};
  for (const locale of routing.locales) {
    languages[locale] = `${APP_URL}/${locale}${path}`;
  }
  // x-default points to the default locale
  languages['x-default'] = `${APP_URL}/${routing.defaultLocale}${path}`;
  return languages;
}

/**
 * Routes that receive frequent user-generated content and benefit
 * from a `lastModified` timestamp so crawlers re-visit them sooner.
 */
const dynamicContentPaths = new Set(['', '/forum']);

export default function sitemap(): MetadataRoute.Sitemap {
  const entries: MetadataRoute.Sitemap = [];
  const now = new Date();

  const routes: RouteConfig[] = [
    ...staticRoutes,
    ...TOPICS.map(({ slug }) => ({
      path: `/learn/${slug}`,
      changeFrequency: 'monthly' as const,
      priority: 0.6,
    })),
  ];

  for (const route of routes) {
    for (const locale of routing.locales) {
      entries.push({
        url: `${APP_URL}/${locale}${route.path}`,
        ...(dynamicContentPaths.has(route.path) ? { lastModified: now } : {}),
        changeFrequency: route.changeFrequency,
        priority: route.priority,
        alternates: {
          languages: buildAlternates(route.path),
        },
      });
    }
  }

  return entries;
}

import type { MetadataRoute } from 'next';
import { routing } from '@/i18n/routing';
import { PROTECTED_ROUTES } from '@/lib/auth/protected-routes';
import { TOPICS } from '@/lib/learn/topics';
import type { NavHref } from '@/lib/nav/routes';
import { APP_URL } from './[locale]/seo';

/**
 * Sitemap for NextCalc Pro.
 *
 * Lists exactly the public pages, once per locale in `routing.locales`, each with
 * hreflang alternates: the static routes below (registered pages typed by `NavHref`, the rest
 * named by `unregisteredPage`) plus one page per learn topic
 * (`TOPICS`, the same table the topic page's generateStaticParams reads).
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
 * Pages that exist but are deliberately not listed: sign-in, the session-only pages (noindex;
 * `PROTECTED_ROUTES` is their single source) and the service worker offline fallback `/~offline`.
 */
export const PRIVATE_ROUTES = ['/auth/signin', ...PROTECTED_ROUTES, '/~offline'] as const;

/** A page registered in the nav registry: its path is the registry's `NavHref`, `''` for the home page. */
function navPage(href: NavHref, changeFrequency: ChangeFrequency, priority: number): RouteConfig {
  return { path: href === '/' ? '' : href, changeFrequency, priority };
}

/**
 * A public page the nav registry does not list (sub-pages and detail pages that neither the
 * navigation bar nor the command palette link to), so its path stays a plain string here.
 */
function unregisteredPage(
  path: string,
  changeFrequency: ChangeFrequency,
  priority: number,
): RouteConfig {
  return { path, changeFrequency, priority };
}

/**
 * All public static routes in the application, organized by category, in sitemap order.
 * Dynamic routes ([id], [topic], [code]) are excluded; learn topics are added separately.
 */
const staticRoutes: RouteConfig[] = [
  // ─── Homepage ───────────────────────────────────────────────────────
  navPage('/', 'daily', 1.0),

  // ─── Core Calculator Tools ──────────────────────────────────────────
  navPage('/plot', 'weekly', 0.9),
  navPage('/solver', 'weekly', 0.9),
  navPage('/solver/ode', 'weekly', 0.8),
  navPage('/symbolic', 'weekly', 0.9),
  unregisteredPage('/symbolic/taylor', 'weekly', 0.8),
  navPage('/matrix', 'weekly', 0.9),
  navPage('/stats', 'weekly', 0.9),
  navPage('/complex', 'weekly', 0.8),
  navPage('/units', 'weekly', 0.8),

  // ─── Visualization & Simulation ─────────────────────────────────────
  navPage('/graphs-full', 'weekly', 0.8),
  navPage('/chaos', 'weekly', 0.7),
  navPage('/fourier', 'weekly', 0.7),
  navPage('/game-theory', 'weekly', 0.7),
  navPage('/pde', 'weekly', 0.7),
  navPage('/pde/3d', 'weekly', 0.7),

  // ─── Algorithms ─────────────────────────────────────────────────────
  navPage('/algorithms', 'weekly', 0.8),
  unregisteredPage('/algorithms/astar', 'monthly', 0.6),
  unregisteredPage('/algorithms/dijkstra', 'monthly', 0.6),
  unregisteredPage('/algorithms/graph-traversal', 'monthly', 0.6),
  unregisteredPage('/algorithms/meta-learning', 'monthly', 0.6),
  unregisteredPage('/algorithms/mst', 'monthly', 0.6),
  unregisteredPage('/algorithms/pagerank', 'monthly', 0.6),
  unregisteredPage('/algorithms/quantum', 'monthly', 0.6),
  unregisteredPage('/algorithms/transformers', 'monthly', 0.6),
  unregisteredPage('/algorithms/zero-knowledge', 'monthly', 0.6),
  navPage('/ml-algorithms', 'weekly', 0.7),

  // ─── Learning & Practice ────────────────────────────────────────────
  navPage('/learn', 'weekly', 0.8),
  navPage('/practice', 'weekly', 0.7),
  navPage('/problems', 'weekly', 0.7),
  unregisteredPage('/problems/number-theory', 'monthly', 0.6),
  navPage('/formulas', 'monthly', 0.7),
  navPage('/templates', 'monthly', 0.6),

  // ─── Community ──────────────────────────────────────────────────────
  navPage('/forum', 'daily', 0.7),

  // ─── Tools ──────────────────────────────────────────────────────────
  navPage('/worksheet', 'weekly', 0.6),
  navPage('/gpu-lab', 'weekly', 0.7),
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
  // The build's date (buildEnv in lib/stack-env.ts, inlined through the `env`
  // option of next.config.ts): no clock read at render, so /sitemap.xml stays static.
  const buildDate = process.env['BUILD_DATE'];
  const lastModified = buildDate === undefined ? undefined : new Date(buildDate);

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
        ...(lastModified !== undefined && dynamicContentPaths.has(route.path)
          ? { lastModified }
          : {}),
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

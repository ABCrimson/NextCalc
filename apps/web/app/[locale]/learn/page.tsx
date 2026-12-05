import { getAllTopics, getDefinitionCountByTopic } from '@nextcalc/math-engine/knowledge';
import type { Metadata } from 'next';
import { cacheLife } from 'next/cache';
import { getTranslations } from 'next-intl/server';
import { localeFromParams } from '@/app/[locale]/locale-params';
import { LearnContent } from './learn-content';

/**
 * Metadata for the Learning Hub page.
 * Exported from the server component and rendered per request, as every route of this app is.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'learn' });
  return {
    // Bare title: the root layout's '%s | NextCalc Pro' template adds the brand.
    title: t('title'),
    description: t('description'),
    keywords: ['math learning', 'definitions', 'theorems', 'mathematics education'],
  };
}

/**
 * Cached data loader for the learning hub.
 *
 * The topic list and definition counts come from the static knowledge base
 * in math-engine and never change at runtime. The build prerenders /learn in
 * every locale and runs this `'use cache'` loader there; the result is stored
 * with the route's prerender (its resume data cache), and a request reads it
 * from there instead of running the loader (installed use-cache.md, "Runtime
 * caching considerations": "Values computed during prerendering are still
 * reused by later requests"). That holds until the route revalidates on the
 * `max` profile below or a new build replaces the prerender. A call the
 * prerender does not answer runs the loader and keeps the result in the
 * in-memory LRU of that server instance, which on a serverless host typically
 * does not persist across requests (same section).
 * The page still renders for each request (a blocking route) around this result.
 */
async function getLearnPageData() {
  'use cache';
  // The knowledge base changes only with a deployment, and the cache key
  // already includes the build id, so the longest profile is the true lifetime.
  cacheLife('max');

  const topicsReadonly = await getAllTopics();
  const definitionCountsMap = await getDefinitionCountByTopic();

  // Spread readonly array into a mutable string[] to satisfy LearnContentProps
  const topics: string[] = [...topicsReadonly];

  // Serialize Map → plain object to cross the server/client boundary
  const definitionCounts: Record<string, number> = {};
  for (const [k, v] of definitionCountsMap) {
    definitionCounts[k] = v;
  }

  return { topics, definitionCounts };
}

/**
 * LearnPage — thin server component.
 *
 * Keeps the unknown-locale 404 at page level; next-intl reads the request's
 * locale itself, so the page pins none.
 *
 * Delegates data fetching to a cached helper, then passes the serialized
 * data to the client component.
 */
export default async function LearnPage({ params }: { params: Promise<{ locale: string }> }) {
  // Keeps the unknown-locale 404 at page level (spec 6.4).
  await localeFromParams(params);
  const { topics, definitionCounts } = await getLearnPageData();
  return <LearnContent topics={topics} definitionCounts={definitionCounts} />;
}

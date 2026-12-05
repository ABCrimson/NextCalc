import { prisma } from '@nextcalc/database';
import { type Definition, getDefinitionsByTopic, MathTopic } from '@nextcalc/math-engine/knowledge';
import { getProblemsByTopic, type Problem } from '@nextcalc/math-engine/problems';
import { ArrowLeft, BookOpen, Code, Puzzle } from 'lucide-react';
import type { Metadata } from 'next';
import { cacheLife, io } from 'next/cache';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { localeFromParams } from '@/app/[locale]/locale-params';
import { auth } from '@/auth';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Link } from '@/i18n/navigation';
import { getTopicBySlug, TOPICS } from '@/lib/learn/topics';
import { BookmarkExplorerClient } from './bookmark-explorer-client';

/** Message keys (learn.difficultyLevels.*) for difficulty levels 1 to 5. */
const DIFFICULTY_KEYS = ['beginner', 'intermediate', 'advanced', 'expert', 'research'] as const;

/**
 * Every topic slug in the shared TOPICS table (the locale comes from the root layout's
 * generateStaticParams). The build lists each topic path; each one still renders per request,
 * because the root layout reads the CSP nonce and the theme cookie.
 */
export function generateStaticParams() {
  return TOPICS.map(({ slug }) => ({ topic: slug }));
}

/**
 * Generate metadata for topic page
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; topic: string }>;
}): Promise<Metadata> {
  const { topic: topicSlug } = await params;
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'learn' });
  const topic = getTopicBySlug(topicSlug)?.topic;

  // Bare titles: the root layout's '%s | NextCalc Pro' template adds the brand.
  if (!topic) {
    return {
      title: t('topicNotFound'),
    };
  }

  return {
    title: `${topic} · ${t('title')}`,
    description: t('topicMetaDescription', { topic }),
    keywords: [topic, 'mathematics', 'learning', 'definitions'],
  };
}

/**
 * Cached loader for static topic content (definitions + problems).
 *
 * Both `getDefinitionsByTopic` and `getProblemsByTopic` return data from the
 * static knowledge base in math-engine. The build prerenders every topic path of
 * generateStaticParams in every locale and runs this `'use cache'` loader there; each topic's
 * result is stored with that path's prerender (its resume data cache), and a request reads it
 * from there instead of running the loader (installed use-cache.md, "Runtime caching
 * considerations": "Values computed during prerendering are still reused by later requests").
 * That holds until the path revalidates on the loader's `max` profile or a new build replaces
 * the prerender. A call the prerender does not answer runs the loader and keeps the result in
 * the in-memory LRU of that server instance, which on a serverless host typically does not
 * persist across requests (same section).
 *
 * The user-specific bookmark data is intentionally NOT included here since it
 * depends on the current session.
 */
async function getTopicStaticContent(topic: MathTopic) {
  'use cache';
  // The knowledge base changes only with a deployment, and the cache key
  // already includes the build id, so the longest profile is the true lifetime.
  cacheLife('max');

  const definitions = getDefinitionsByTopic(topic);
  const problems = getProblemsByTopic(topic);

  return {
    definitions: [...definitions] as Definition[],
    problems: [...problems] as Problem[],
  };
}

/**
 * Topic-Specific Learning Page
 *
 * Server component that displays definitions and resources for a specific topic.
 */
export default async function TopicPage({
  params,
}: {
  params: Promise<{ locale: string; topic: string }>;
}) {
  const { topic: topicSlug } = await params;
  // Keeps the unknown-locale 404 at page level (spec 6.4).
  await localeFromParams(params);
  const t = await getTranslations('learn');
  const topic = getTopicBySlug(topicSlug)?.topic;

  if (!topic) {
    notFound();
  }

  const { definitions, problems } = await getTopicStaticContent(topic);

  // Fetch user's bookmarked definition IDs
  let bookmarkedIds: string[] = [];
  // Request time from here: the session and the bookmark reads.
  await io();
  const session = await auth();
  if (session?.user?.id) {
    const userProgress = await prisma.userProgress.findUnique({
      where: { userId: session.user.id },
      select: { id: true },
    });
    if (userProgress) {
      const bookmarks = await prisma.favorite.findMany({
        where: {
          userProgressId: userProgress.id,
          resourceType: 'DEFINITION',
          definitionId: { not: null },
        },
        select: { definitionId: true },
      });
      bookmarkedIds = bookmarks
        .map((b) => b.definitionId)
        .filter((id): id is string => id !== null);
    }
  }

  // Calculate difficulty distribution
  const difficultyDistribution = definitions.reduce(
    (acc, def) => {
      acc[def.difficulty] = (acc[def.difficulty] || 0) + 1;
      return acc;
    },
    {} as Record<number, number>,
  );

  return (
    <div className="container mx-auto py-8 px-4">
      {/* Back button */}
      <div className="mb-6">
        <Button variant="ghost" asChild>
          <Link href="/learn">
            <ArrowLeft className="size-4 mr-2" />
            {t('backToLearningHub')}
          </Link>
        </Button>
      </div>

      {/* Topic Header */}
      <div className="mb-8">
        <h1 className="text-4xl font-bold mb-2 font-serif">
          <span className="text-foreground">{topic}</span>
        </h1>
        <p className="text-lg text-muted-foreground">{t('knowledgeBase', { topic })}</p>
      </div>

      {/* Stats Overview */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <BookOpen className="size-5 text-blue-500" />
              {t('definitions')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold">{definitions.length}</div>
            <div className="mt-2 space-y-1">
              {Object.entries(difficultyDistribution).map(([level, count]) => (
                <div key={level} className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">
                    {t(`difficultyLevels.${DIFFICULTY_KEYS[Number(level) - 1] ?? 'beginner'}`)}
                  </span>
                  <Badge variant="outline" className="text-xs">
                    {count}
                  </Badge>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <Puzzle className="size-5 text-purple-500" />
              {t('practiceProblems')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold">{problems.length}</div>
            <p className="text-sm text-muted-foreground mt-2">{t('readyToSolve')}</p>
            <Button asChild variant="outline" size="sm" className="mt-3 w-full">
              <Link href={`/problems?topic=${encodeURIComponent(topic)}`}>
                {t('browseProblems')}
              </Link>
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <Code className="size-5 text-green-500" />
              {t('algorithms')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold">
              {topic === MathTopic.Calculus ? '8' : topic === MathTopic.LinearAlgebra ? '12' : '6'}
            </div>
            <p className="text-sm text-muted-foreground mt-2">{t('withVisualizations')}</p>
            <Button asChild variant="outline" size="sm" className="mt-3 w-full">
              <Link href="/algorithms">{t('exploreAlgorithms')}</Link>
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Knowledge Explorer */}
      <Card className="mb-8">
        <CardHeader>
          <CardTitle>{t('definitionsAndConcepts')}</CardTitle>
          <CardDescription>{t('definitionsAndConceptsHint')}</CardDescription>
        </CardHeader>
        <CardContent>
          <BookmarkExplorerClient definitions={definitions} bookmarkedIds={bookmarkedIds} />
        </CardContent>
      </Card>

      {/* Learning Resources */}
      <Card>
        <CardHeader>
          <CardTitle>{t('learningResources')}</CardTitle>
          <CardDescription>{t('learningResourcesHint')}</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Link
              href={`/problems?topic=${encodeURIComponent(topic)}&difficulty=1`}
              className="p-4 border border-border rounded-lg hover:bg-accent transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <h3 className="font-semibold mb-2">{t('beginnerProblems')}</h3>
              <p className="text-sm text-muted-foreground">{t('beginnerProblemsHint')}</p>
            </Link>

            <Link
              href={`/practice?topic=${encodeURIComponent(topic)}`}
              className="p-4 border border-border rounded-lg hover:bg-accent transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <h3 className="font-semibold mb-2">{t('practiceMode')}</h3>
              <p className="text-sm text-muted-foreground">{t('practiceModeHint')}</p>
            </Link>

            <Link
              href="/algorithms"
              className="p-4 border border-border rounded-lg hover:bg-accent transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <h3 className="font-semibold mb-2">{t('algorithmVisualizations')}</h3>
              <p className="text-sm text-muted-foreground">{t('algorithmVisualizationsHint')}</p>
            </Link>

            <div className="p-4 border rounded-lg bg-muted/50">
              <h3 className="font-semibold mb-2">{t('videoLectures')}</h3>
              <p className="text-sm text-muted-foreground">{t('videoLecturesHint')}</p>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

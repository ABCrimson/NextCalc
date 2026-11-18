'use client';

import { ArrowRight, Award, Bookmark, BookOpen, CheckCircle2, TrendingUp } from 'lucide-react';
import { m, useReducedMotion } from 'motion/react';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Link } from '@/i18n/navigation';
import { TOPICS, type TopicDefinition } from '@/lib/learn/topics';
import { useBookmarksStore, useIsBookmarked } from '@/lib/stores/bookmarks-store';

// ─── Types ────────────────────────────────────────────────────────────────────

/**
 * Props passed from the server component.
 * Map is serialized to a plain object to cross the server → client boundary.
 */
export interface LearnContentProps {
  /** Ordered list of topic names returned from the knowledge engine */
  topics: string[];
  /** Topic → definition count mapping (serialized from Map to plain object) */
  definitionCounts: Record<string, number>;
}

// ─── Animation Variants ───────────────────────────────────────────────────────

const heroVariants = {
  hidden: { opacity: 0, y: 24 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.5, ease: [0, 0, 0.2, 1] as [number, number, number, number] },
  },
} as const;

const statsContainerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.12,
      delayChildren: 0.15,
    },
  },
} as const;

const statsItemVariants = {
  hidden: { opacity: 0, y: 20 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.4, ease: [0, 0, 0.2, 1] as [number, number, number, number] },
  },
} as const;

const topicsContainerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.08,
      delayChildren: 0.05,
    },
  },
} as const;

const topicItemVariants = {
  hidden: { opacity: 0, y: 24 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.4, ease: [0, 0, 0.2, 1] as [number, number, number, number] },
  },
} as const;

const ctaVariants = {
  hidden: { opacity: 0, y: 20 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.5, ease: [0, 0, 0.2, 1] as [number, number, number, number] },
  },
} as const;

// ─── Stats Card ───────────────────────────────────────────────────────────────

interface StatCardProps {
  icon: ReactNode;
  title: string;
  value: ReactNode;
  label: string;
}

function StatCard({ icon, title, value, label }: StatCardProps) {
  return (
    <Card className="border-border bg-card">
      <CardHeader>
        <CardTitle className="text-lg flex items-center gap-2">
          {icon}
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="text-4xl font-bold">{value}</div>
        <p className="text-sm text-muted-foreground mt-1">{label}</p>
      </CardContent>
    </Card>
  );
}

// ─── Topic Card ───────────────────────────────────────────────────────────────

interface TopicCardProps {
  definition: TopicDefinition;
  definitionCount: number;
  shouldReduceMotion: boolean;
}

function TopicCard({ definition, definitionCount, shouldReduceMotion }: TopicCardProps) {
  const t = useTranslations('learn');
  const { topic, slug, color, icon, descriptionKey } = definition;
  const href = `/learn/${slug}`;
  const bookmarkId = `topic:${slug}`;
  const toggleBookmark = useBookmarksStore((s) => s.toggleBookmark);
  const isBookmarked = useIsBookmarked(bookmarkId);

  const hoverProps = shouldReduceMotion ? {} : { whileHover: { scale: 1.025, y: -3 } as const };

  return (
    <m.div {...hoverProps} transition={{ duration: 0.2, ease: [0, 0, 0.2, 1] }}>
      <div className="block h-full rounded-xl">
        <Card className="h-full relative overflow-hidden border-border group bg-card">
          {/* Subtle gradient wash on hover */}
          <div
            className={`absolute inset-0 opacity-0 group-hover:opacity-8 transition-opacity duration-300 bg-linear-to-br/oklab ${color}`}
            aria-hidden="true"
          />

          <CardHeader>
            <div className="flex items-start justify-between">
              <div className="flex flex-1 items-center gap-3 mb-2">
                {/* Gradient icon badge */}
                <div
                  className={`size-12 rounded-lg bg-linear-to-br/oklab ${color} flex items-center justify-center text-white text-2xl font-bold shrink-0`}
                >
                  <span aria-hidden="true">{icon}</span>
                </div>

                <div>
                  <CardTitle className="text-xl group-hover:text-primary transition-colors duration-200">
                    {/* The only link of the card: its ::after stretches over the whole card. */}
                    <Link
                      href={href}
                      className="rounded after:absolute after:inset-0 after:content-[''] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    >
                      {topic}
                    </Link>
                  </CardTitle>
                  <Badge variant="outline" className="mt-1">
                    {t('concepts', { count: definitionCount })}
                  </Badge>
                </div>
              </div>
              <div className="relative z-10 flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    toggleBookmark({
                      id: bookmarkId,
                      type: 'topic',
                      title: topic,
                      path: href,
                    })
                  }
                  className="p-1.5 rounded-md hover:bg-muted/60 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  aria-label={
                    isBookmarked
                      ? t('removeTopicBookmark', { topic })
                      : t('bookmarkTopic', { topic })
                  }
                  aria-pressed={isBookmarked}
                >
                  <Bookmark
                    className={`size-4 transition-colors ${isBookmarked ? 'fill-primary text-primary' : 'text-muted-foreground'}`}
                  />
                </button>
              </div>
            </div>
            <CardDescription className="mt-2">
              {t(`topicDescriptions.${descriptionKey}`)}
            </CardDescription>
          </CardHeader>

          <CardContent>
            <ul className="space-y-2" aria-label={t('availableContent', { topic })}>
              <li className="flex items-center gap-2 text-sm">
                <CheckCircle2
                  className="size-4 text-green-800 dark:text-green-400 shrink-0"
                  aria-hidden="true"
                />
                <span className="text-muted-foreground">{t('coreDefinitions')}</span>
              </li>
              <li className="flex items-center gap-2 text-sm">
                <CheckCircle2
                  className="size-4 text-green-800 dark:text-green-400 shrink-0"
                  aria-hidden="true"
                />
                <span className="text-muted-foreground">{t('keyTheorems')}</span>
              </li>
              <li className="flex items-center gap-2 text-sm">
                <CheckCircle2
                  className="size-4 text-green-800 dark:text-green-400 shrink-0"
                  aria-hidden="true"
                />
                <span className="text-muted-foreground">{t('practiceProblems')}</span>
              </li>
            </ul>
          </CardContent>
        </Card>
      </div>
    </m.div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

/**
 * LearnContent — client component that renders the full Learning Hub UI.
 *
 * Receives pre-fetched data from the server component to keep the page
 * statically optimizable while enabling Framer Motion animations.
 *
 * Accessibility:
 * - Respects prefers-reduced-motion for all Framer Motion animations.
 * - Each topic card has one stretched title link plus the bookmark button.
 * - Topic cards use <ul>/<li> for the feature list.
 * - Focus rings on all interactive elements: focus-visible:outline-2.
 * - Heading hierarchy: h1 → h2 (section headings).
 *
 * Keyboard navigation:
 * - Tab moves through each card's title link and bookmark button.
 * - Enter / Space activates links.
 * - No custom keyboard handlers required (native link semantics).
 */
export function LearnContent({ topics, definitionCounts }: LearnContentProps) {
  const t = useTranslations('learn');
  const shouldReduceMotion = useReducedMotion() ?? false;

  const visibleTopics = TOPICS.filter((def) => topics.includes(def.topic));
  const totalDefinitions = Object.values(definitionCounts).reduce((acc, n) => acc + n, 0);

  return (
    <div className="relative min-h-screen">
      <div className="container mx-auto py-8 px-4 relative">
        {/* ── Hero Section ── */}
        <m.div
          className="mb-12 text-center"
          variants={heroVariants}
          initial="hidden"
          animate="visible"
        >
          <h1 className="text-5xl font-bold mb-4 font-serif">
            <span className="text-foreground">{t('title')}</span>
          </h1>
          <p className="text-xl text-muted-foreground max-w-3xl mx-auto">{t('heroDescription')}</p>
        </m.div>

        {/* ── Stats Overview ── */}
        <m.div
          className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-12"
          variants={statsContainerVariants}
          initial="hidden"
          animate="visible"
          aria-label={t('statisticsLabel')}
        >
          <m.div variants={statsItemVariants}>
            <StatCard
              icon={
                <BookOpen className="size-5 text-blue-700 dark:text-blue-400" aria-hidden="true" />
              }
              title={t('topicsCovered')}
              value={visibleTopics.length}
              label={t('mathematicalDomains')}
            />
          </m.div>

          <m.div variants={statsItemVariants}>
            <StatCard
              icon={
                <TrendingUp
                  className="size-5 text-purple-700 dark:text-purple-400"
                  aria-hidden="true"
                />
              }
              title={t('definitions')}
              value={totalDefinitions}
              label={t('conceptsToExplore')}
            />
          </m.div>

          <m.div variants={statsItemVariants}>
            <StatCard
              icon={
                <Award className="size-5 text-green-800 dark:text-green-400" aria-hidden="true" />
              }
              title={t('learningPaths')}
              value={12}
              label={t('structuredCourses')}
            />
          </m.div>
        </m.div>

        {/* ── Topics Grid ── */}
        <section aria-labelledby="topics-heading">
          <h2 id="topics-heading" className="text-3xl font-bold mb-6 text-foreground">
            {t('exploreByTopic')}
          </h2>

          <m.div
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6"
            variants={topicsContainerVariants}
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true, margin: '-60px' }}
          >
            {visibleTopics.map((definition) => (
              <m.div key={definition.slug} variants={topicItemVariants}>
                <TopicCard
                  definition={definition}
                  definitionCount={definitionCounts[definition.topic] ?? 0}
                  shouldReduceMotion={shouldReduceMotion}
                />
              </m.div>
            ))}
          </m.div>
        </section>

        {/* ── Call to Action ── */}
        <m.div
          className="mt-12 text-center"
          variants={ctaVariants}
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, margin: '-40px' }}
        >
          <Card className="bg-linear-to-r/oklab from-blue-500/10 to-purple-500/10 border-border bg-card">
            <CardContent className="pt-6">
              <h2 className="text-2xl font-bold mb-2 text-foreground">{t('readyToStart')}</h2>
              <p className="text-muted-foreground mb-4">{t('readyToStartHint')}</p>
              <div className="flex gap-3 justify-center flex-wrap">
                <Button asChild>
                  <Link href="/problems">
                    {t('browseProblems')}
                    <ArrowRight className="size-4 ml-2" aria-hidden="true" />
                  </Link>
                </Button>
                <Button variant="outline" asChild>
                  <Link href="/practice">{t('startPractice')}</Link>
                </Button>
              </div>
            </CardContent>
          </Card>
        </m.div>
      </div>
    </div>
  );
}

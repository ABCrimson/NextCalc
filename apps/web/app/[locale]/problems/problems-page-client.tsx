'use client';

import { m, useReducedMotion } from 'motion/react';
import { useTranslations } from 'next-intl';
import { useActionState, useMemo } from 'react';
import { ProblemBrowser } from '@/components/problems/problem-browser';
import { useRouter } from '@/i18n/navigation';
import type { ToggleFavoriteResult } from '@/lib/actions/problems';
import { toggleFavorite } from '@/lib/actions/problems';
import type { ActionResult } from '@/lib/actions/types';
import type { Problem } from '@/types/problems';

// ---------------------------------------------------------------------------
// Prop types
// ---------------------------------------------------------------------------

export interface ProblemsPageStats {
  problems: number;
  topics: number;
  difficulties: number;
}

/** A listed problem: the browser's shape plus the slug its card links to. */
export type ListedProblem = Problem & { slug: string };

export interface ProblemsPageClientProps {
  problems: ListedProblem[];
  stats: ProblemsPageStats;
}

// ---------------------------------------------------------------------------
// Helper: build the three stat badge descriptors from real stats
// ---------------------------------------------------------------------------

function buildStatBadges(labels: { problems: string; topics: string; difficulties: string }) {
  return [
    { label: labels.problems, color: 'oklch(0.65 0.22 264)' },
    { label: labels.topics, color: 'oklch(0.70 0.20 220)' },
    { label: labels.difficulties, color: 'oklch(0.72 0.18 200)' },
  ] as const;
}

// ---------------------------------------------------------------------------
// Client Component
// ---------------------------------------------------------------------------

/**
 * ProblemsPageClient
 *
 * Receives pre-fetched, mapped problems and real stats from the Server
 * Component wrapper. All animated UI, framer-motion, useRouter, and the
 * toggleFavorite server-action hook live here.
 *
 * Accessibility:
 * - All animations are disabled when the user prefers reduced motion.
 * - Decorative elements are aria-hidden.
 * - Landmark regions are properly labelled.
 */
export default function ProblemsPageClient({ problems, stats }: ProblemsPageClientProps) {
  const t = useTranslations('problems');
  const router = useRouter();
  const [_favoriteState, toggleFavoriteAction] = useActionState<
    ActionResult<ToggleFavoriteResult>,
    FormData
  >(toggleFavorite, { success: false });

  const prefersReducedMotion = useReducedMotion();

  const heroInitial = {
    opacity: 0,
    ...(prefersReducedMotion ? {} : { y: 24 }),
  };

  const heroAnimate = {
    opacity: 1,
    ...(prefersReducedMotion ? {} : { y: 0 }),
  };

  const heroTransition = prefersReducedMotion
    ? { duration: 0.2 }
    : { duration: 0.55, ease: [0.16, 1, 0.3, 1] as [number, number, number, number] };

  const quickStats = buildStatBadges({
    problems: t('stats.problems', { count: stats.problems }),
    topics: t('stats.topics', { count: stats.topics }),
    difficulties: t('stats.difficulties', { count: stats.difficulties }),
  });
  const slugById = useMemo(() => new Map(problems.map((p) => [p.id, p.slug])), [problems]);

  return (
    <div className="relative min-h-screen">
      {/* ----------------------------------------------------------------
          Page content
      ---------------------------------------------------------------- */}
      <div className="container mx-auto py-10 px-4 relative">
        {/* Hero section — ruled card with entrance animation */}
        <m.div
          initial={heroInitial}
          animate={heroAnimate}
          transition={heroTransition}
          className="mb-10"
        >
          <div className="border border-border rounded-2xl p-8 bg-card">
            {/* Heading */}
            <h1 className="text-4xl md:text-5xl font-bold mb-3 leading-tight font-serif">
              <span className="text-foreground">{t('title')}</span>
            </h1>

            {/* Gradient underline accent */}
            <div
              className="h-0.5 w-28 mb-4 rounded-full"
              style={{
                background:
                  'linear-gradient(90deg, oklch(0.72 0.20 264), oklch(0.70 0.20 230), oklch(0.75 0.18 200))',
              }}
              aria-hidden="true"
            />

            {/* Description */}
            <p className="text-lg text-muted-foreground max-w-2xl leading-relaxed mb-6">
              {t('heroDescription')}
            </p>

            {/* Quick stats badges — populated from real DB data */}
            <ul className="flex flex-wrap gap-2 list-none p-0 m-0" aria-label={t('stats.label')}>
              {quickStats.map(({ label, color }) => (
                <li
                  key={label}
                  className="inline-flex items-center text-sm font-medium px-4 py-1.5 rounded-full border"
                  style={{
                    background: `${color.replace(')', ' / 0.10)')}`,
                    borderColor: `${color.replace(')', ' / 0.28)')}`,
                    color,
                  }}
                >
                  {label}
                </li>
              ))}
            </ul>
          </div>
        </m.div>

        {/* ProblemBrowser wrapped in a ruled card */}
        <m.div
          initial={{ opacity: 0, ...(prefersReducedMotion ? {} : { y: 32 }) }}
          animate={{ opacity: 1, ...(prefersReducedMotion ? {} : { y: 0 }) }}
          transition={
            prefersReducedMotion
              ? { duration: 0.2 }
              : {
                  duration: 0.6,
                  delay: 0.15,
                  ease: [0.16, 1, 0.3, 1] as [number, number, number, number],
                }
          }
        >
          <div className="border border-border rounded-2xl p-6 bg-card">
            <ProblemBrowser
              problems={problems}
              onProblemSelect={(problem) => {
                // The detail route resolves database slugs; every listed problem has one
                const slug = slugById.get(problem.id);
                if (slug !== undefined) router.push(`/problems/${slug}`);
              }}
              onToggleFavorite={(problemId) => {
                const fd = new FormData();
                fd.set('problemId', problemId);
                toggleFavoriteAction(fd);
              }}
              showFavorites
            />
          </div>
        </m.div>
      </div>
    </div>
  );
}

/**
 * Problems Browser Page — Server Component
 *
 * Fetches one page of problems (`?page=`, PROBLEMS_PAGE_SIZE rows) via
 * ProblemManager.getProblems() and the catalogue-wide counts via
 * ProblemManager.getCatalogueStats(), maps the Prisma Problem shape to the UI
 * Problem type, then delegates all animated, interactive rendering to
 * ProblemsPageClient. Page links follow when the catalogue spans more pages.
 *
 * Per-user fields (status, isFavorite, successRate, averageTime) are OMITTED
 * because they require an authenticated session context not available here;
 * they remain optional on the Problem interface and are rendered as absent by
 * ProblemBrowser with appropriate fallbacks.
 */

import { getTranslations } from 'next-intl/server';
import type { DifficultyLevel } from '@/components/ui/difficulty-badge';
import type { MathTopic } from '@/components/ui/topic-tag';
import { getAllTopics } from '@/components/ui/topic-tag';
import { Link } from '@/i18n/navigation';
import { ProblemManager } from '@/lib/cms/problem-manager';
import type { Problem } from '@/types/problems';
import ProblemsPageClient from './problems-page-client';
import { PROBLEMS_PAGE_SIZE, parsePage } from './problems-pagination';

// ---------------------------------------------------------------------------
// Difficulty enum mapping: Prisma SCREAMING_SNAKE_CASE → UI lowercase
// ---------------------------------------------------------------------------

const PRISMA_DIFFICULTY_TO_UI: Record<string, DifficultyLevel> = {
  BEGINNER: 'beginner',
  INTERMEDIATE: 'intermediate',
  ADVANCED: 'advanced',
  MASTER: 'master',
};

// ---------------------------------------------------------------------------
// Topic slug mapping: Prisma Category → MathTopic
//
// Strategy (slug-first):
//   1. If the topic's slug is itself a valid MathTopic key, use it directly.
//   2. Otherwise map the Prisma Category enum to the closest MathTopic.
//   3. If neither maps, the topic is omitted (honest omission).
// ---------------------------------------------------------------------------

const PRISMA_CATEGORY_TO_MATH_TOPIC: Record<string, MathTopic | undefined> = {
  CALCULUS: 'calculus',
  ALGEBRA: 'algebra',
  TOPOLOGY: 'topology',
  ANALYSIS: 'complex-analysis',
  GEOMETRY: 'geometry',
  NUMBER_THEORY: 'number-theory',
  PROBABILITY: 'probability',
  STATISTICS: 'statistics',
  // The following categories have no MathTopic counterpart and are omitted.
  // ALGORITHMS, GAME_THEORY, CHAOS_THEORY, CRYPTOGRAPHY, QUANTUM, OPTIMIZATION
};

function mapTopicsToMathTopics(
  rawTopics: ReadonlyArray<{
    topic: { id: string; name: string; slug: string; category: string };
  }>,
  validTopics: ReadonlySet<string>,
): MathTopic[] {
  const seen = new Set<string>();
  const result: MathTopic[] = [];

  for (const { topic } of rawTopics) {
    // Slug-first: database slugs like "calculus", "linear-algebra" match directly
    if (validTopics.has(topic.slug)) {
      if (!seen.has(topic.slug)) {
        seen.add(topic.slug);
        result.push(topic.slug as MathTopic);
      }
      continue;
    }

    // Category fallback
    const mapped = PRISMA_CATEGORY_TO_MATH_TOPIC[topic.category];
    if (mapped !== undefined && !seen.has(mapped)) {
      seen.add(mapped);
      result.push(mapped);
    }
  }

  return result;
}

// ---------------------------------------------------------------------------
// Pagination
// ---------------------------------------------------------------------------

interface ProblemsPaginationProps {
  page: number;
  totalPages: number;
  labels: { nav: string; status: string; previous: string; next: string };
}

function ProblemsPagination({ page, totalPages, labels }: ProblemsPaginationProps) {
  const linkClass =
    'rounded-md border border-border px-3 py-1.5 hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

  return (
    <nav
      aria-label={labels.nav}
      className="container mx-auto flex items-center justify-center gap-4 px-4 pb-16 text-sm"
    >
      {page > 1 && (
        <Link href={`/problems?page=${page - 1}`} className={linkClass}>
          {labels.previous}
        </Link>
      )}
      <span className="text-muted-foreground tabular-nums">{labels.status}</span>
      {page < totalPages && (
        <Link href={`/problems?page=${page + 1}`} className={linkClass}>
          {labels.next}
        </Link>
      )}
    </nav>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

/**
 * A database failure is not caught here: it reaches `[locale]/error.tsx`,
 * which shows a translated message and never the driver's error text.
 */
export default async function ProblemsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const page = parsePage((await searchParams)['page']);

  const [result, stats, t, tCommon] = await Promise.all([
    ProblemManager.getProblems({
      limit: PROBLEMS_PAGE_SIZE,
      offset: (page - 1) * PROBLEMS_PAGE_SIZE,
    }),
    ProblemManager.getCatalogueStats(),
    getTranslations('problems'),
    getTranslations('common'),
  ]);

  const { problems: rawProblems, totalPages } = result;

  // Pre-compute the valid MathTopic set once for O(1) slug lookups
  const validTopics: ReadonlySet<string> = new Set(getAllTopics());

  // Map Prisma problems → UI Problem type
  const problems: Problem[] = rawProblems.map((p) => {
    const difficulty: DifficultyLevel =
      PRISMA_DIFFICULTY_TO_UI[p.difficulty] ??
      // Belt-and-suspenders: if a new enum value appears, default to 'beginner'
      'beginner';

    const topics = mapTopicsToMathTopics(p.topics, validTopics);

    return {
      id: p.id,
      title: p.title,
      description: p.description,
      difficulty,
      topics,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
      // _count.attempts is the real attempt count from the DB.
      // We expose it as the aggregate count, not a per-user value.
      attempts: p._count.attempts,
      // status / isFavorite / successRate / averageTime are per-user fields.
      // They require an authenticated session and are intentionally omitted here.
      // ProblemBrowser renders them as absent (unattempted / not favorited).
    };
  });

  return (
    <>
      <ProblemsPageClient problems={problems} stats={stats} />
      {totalPages > 1 && (
        <ProblemsPagination
          page={page}
          totalPages={totalPages}
          labels={{
            nav: t('pagination'),
            status: t('pageStatus', { page, total: totalPages }),
            previous: tCommon('previous'),
            next: tCommon('next'),
          }}
        />
      )}
    </>
  );
}

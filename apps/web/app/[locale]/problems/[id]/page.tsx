import { ArrowLeft } from 'lucide-react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { Messages } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Link } from '@/i18n/navigation';
import { ProblemSolverClient } from './problem-solver-client';
import { getRelatedProblemCards, resolveProblem } from './resolve-problem';
import { ShareProblemButton } from './share-problem-button';

/** Difficulty levels with a label under `problems.difficulty` (the database stores them upper-case). */
const DIFFICULTY_KEYS = [
  'beginner',
  'intermediate',
  'advanced',
  'expert',
  'master',
] as const satisfies ReadonlyArray<keyof Messages['problems']['difficulty']>;

function isDifficultyKey(value: string): value is (typeof DIFFICULTY_KEYS)[number] {
  return DIFFICULTY_KEYS.some((key) => key === value);
}

/**
 * Metadata for one problem. Titles are bare: the root layout's title template
 * appends the site name.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const resolved = await resolveProblem(id);

  if (!resolved) {
    const t = await getTranslations('problems');
    return { title: t('problemNotFound') };
  }

  if (resolved.source === 'db') {
    return {
      title: resolved.row.title,
      description: resolved.row.description,
      keywords: [...resolved.problem.tags],
    };
  }

  return {
    title: resolved.problem.title,
    description: resolved.problem.statement,
    keywords: [resolved.problem.topic, ...resolved.problem.tags],
  };
}

/**
 * Individual Problem Page
 *
 * Server component that resolves the param (database slug or id, then the
 * static bank) and renders the problem with the interactive solver.
 */
export default async function ProblemPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [resolved, t] = await Promise.all([resolveProblem(id), getTranslations('problems')]);

  if (!resolved) {
    notFound();
  }

  const relatedProblems = await getRelatedProblemCards(resolved, (difficulty) => {
    const key = difficulty.toLowerCase();
    return isDifficultyKey(key) ? t(`difficulty.${key}`) : difficulty;
  });
  const { problem } = resolved;
  const summary = resolved.source === 'db' ? resolved.row.description : problem.statement;

  return (
    <div className="container mx-auto py-8 px-4">
      {/* The solver shows the title in its card; the page heading names it for assistive tech */}
      <h1 className="sr-only">{problem.title}</h1>

      {/* Back button */}
      <div className="mb-6">
        <Button variant="ghost" asChild>
          <Link href="/problems">
            <ArrowLeft className="size-4 mr-2" />
            {t('backToProblems')}
          </Link>
        </Button>
      </div>

      {/* Main content */}
      <ProblemSolverClient
        problem={problem}
        source={resolved.source}
        relatedProblemIds={relatedProblems.map((p) => p.href)}
      />

      {/* Related Problems Section */}
      {relatedProblems.length > 0 && (
        <div className="mt-12">
          <Card>
            <CardHeader>
              <CardTitle>{t('relatedProblems')}</CardTitle>
              <CardDescription>{t('relatedProblemsHint')}</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {relatedProblems.map((relatedProblem) => (
                  <Link
                    key={relatedProblem.href}
                    href={`/problems/${relatedProblem.href}`}
                    className="p-4 border border-border rounded-lg hover:bg-accent transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    <h3 className="font-semibold mb-2 line-clamp-2">{relatedProblem.title}</h3>
                    <div className="flex flex-wrap gap-2 mb-2">
                      {relatedProblem.badges.map((badge) => (
                        <Badge key={badge} variant="outline" className="text-xs">
                          {badge}
                        </Badge>
                      ))}
                    </div>
                    <p className="text-sm text-muted-foreground line-clamp-2">
                      {relatedProblem.summary}
                    </p>
                  </Link>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Share Section */}
      <div className="mt-6 flex justify-center">
        <ShareProblemButton title={problem.title} text={summary} />
      </div>
    </div>
  );
}

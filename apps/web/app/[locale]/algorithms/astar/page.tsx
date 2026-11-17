import { Compass } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { localeFromParams } from '@/app/[locale]/locale-params';
import { AlgorithmPage } from '@/components/algorithms/AlgorithmPage';
import { AStarVisualizer } from '@/components/algorithms/AStarVisualizer';

const TAG_IDS = [0, 1, 2, 3] as const;
const APPLICATION_IDS = [0, 1, 2, 3, 4, 5] as const;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'algorithms.astar' });
  return { title: t('title'), description: t('description') };
}

/**
 * A* Search Algorithm Page
 *
 * Interactive visualization of A* pathfinding with heuristic guidance.
 * Shows how heuristics improve search efficiency.
 *
 * Server Component — page-level strings are translated on the server and
 * passed to the client `AlgorithmPage` shell as plain props.
 */
export default async function AStarPage() {
  const [t, ta] = await Promise.all([
    getTranslations('algorithms.astar'),
    getTranslations('algorithms'),
  ]);

  return (
    <AlgorithmPage
      title={t('title')}
      icon={<Compass />}
      category="graph-theory"
      difficulty="advanced"
      timeComplexity="O(b^d)"
      spaceComplexity="O(b^d)"
      yearIntroduced={1968}
      tags={TAG_IDS.map((i) => t(`tags.${i}`))}
      breadcrumbs={[
        { label: ta('title'), href: '/algorithms' },
        { label: t('breadcrumbCategory'), href: '/algorithms?category=graph-theory' },
        { label: t('breadcrumbCurrent') },
      ]}
      description={t('description')}
      applications={APPLICATION_IDS.map((i) => t(`applications.${i}`))}
      references={[
        {
          title: 'A Formal Basis for the Heuristic Determination of Minimum Cost Paths',
          authors: 'Hart, Nilsson, Raphael',
          year: 1968,
          url: 'https://ieeexplore.ieee.org/document/4082128',
        },
        {
          title: 'Artificial Intelligence: A Modern Approach',
          authors: 'Russell & Norvig',
          year: 2020,
          url: 'http://aima.cs.berkeley.edu/',
        },
      ]}
    >
      <AStarVisualizer />
    </AlgorithmPage>
  );
}

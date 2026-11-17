import { GitBranch } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { localeFromParams } from '@/app/[locale]/locale-params';
import { AlgorithmPage } from '@/components/algorithms/AlgorithmPage';
import { GraphTraversalVisualizer } from '@/components/algorithms/GraphTraversalVisualizer';

const TAG_IDS = [0, 1, 2, 3] as const;
const APPLICATION_IDS = [0, 1, 2, 3, 4, 5, 6, 7] as const;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'algorithms.graphTraversal' });
  return { title: t('title'), description: t('description') };
}

/**
 * Graph Traversal Page (BFS & DFS)
 *
 * Interactive comparison of breadth-first and depth-first search.
 * Educational visualization showing the differences between the two approaches.
 *
 * Server Component — page-level strings are translated on the server and
 * passed to the client `AlgorithmPage` shell as plain props.
 */
export default async function GraphTraversalPage() {
  const [t, ta] = await Promise.all([
    getTranslations('algorithms.graphTraversal'),
    getTranslations('algorithms'),
  ]);

  return (
    <AlgorithmPage
      title={t('title')}
      icon={<GitBranch />}
      category="graph-theory"
      difficulty="beginner"
      timeComplexity="O(V + E)"
      spaceComplexity="O(V)"
      yearIntroduced={1959}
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
          title: 'Introduction to Algorithms',
          authors: 'Cormen, Leiserson, Rivest, Stein',
          year: 2009,
          url: 'https://mitpress.mit.edu/books/introduction-algorithms',
        },
        {
          title: 'Algorithms',
          authors: 'Sedgewick & Wayne',
          year: 2011,
          url: 'https://algs4.cs.princeton.edu/',
        },
      ]}
    >
      <GraphTraversalVisualizer />
    </AlgorithmPage>
  );
}

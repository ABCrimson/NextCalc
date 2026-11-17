import { GitMerge } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { localeFromParams } from '@/app/[locale]/locale-params';
import { AlgorithmPage } from '@/components/algorithms/AlgorithmPage';
import { MSTVisualizer } from '@/components/algorithms/MSTVisualizer';

const TAG_IDS = [0, 1, 2, 3] as const;
const APPLICATION_IDS = [0, 1, 2, 3, 4, 5] as const;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'algorithms.mst' });
  return { title: t('title'), description: t('description') };
}

/**
 * Minimum Spanning Tree Page (Kruskal's Algorithm)
 *
 * Interactive visualization of Kruskal's algorithm for finding
 * the minimum spanning tree of a weighted graph.
 *
 * Server Component — page-level strings are translated on the server and
 * passed to the client `AlgorithmPage` shell as plain props.
 */
export default async function MSTPage() {
  const [t, ta] = await Promise.all([
    getTranslations('algorithms.mst'),
    getTranslations('algorithms'),
  ]);

  return (
    <AlgorithmPage
      title={t('title')}
      icon={<GitMerge />}
      category="graph-theory"
      difficulty="intermediate"
      timeComplexity="O(E log E)"
      spaceComplexity="O(V)"
      yearIntroduced={1956}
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
          title: 'On the Shortest Spanning Subtree of a Graph',
          authors: 'Joseph Kruskal',
          year: 1956,
          url: 'https://www.ams.org/journals/proc/1956-007-01/S0002-9939-1956-0078686-7/',
        },
        {
          title: 'Introduction to Algorithms',
          authors: 'Cormen, Leiserson, Rivest, Stein',
          year: 2009,
          url: 'https://mitpress.mit.edu/books/introduction-algorithms',
        },
      ]}
    >
      <MSTVisualizer />
    </AlgorithmPage>
  );
}

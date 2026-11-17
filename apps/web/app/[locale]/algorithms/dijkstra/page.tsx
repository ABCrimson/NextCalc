import { Navigation } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { localeFromParams } from '@/app/[locale]/locale-params';
import { AlgorithmPage } from '@/components/algorithms/AlgorithmPage';
import { DijkstraVisualizer } from '@/components/algorithms/DijkstraVisualizer';

const TAG_IDS = [0, 1, 2, 3] as const;
const APPLICATION_IDS = [0, 1, 2, 3, 4, 5] as const;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'algorithms.dijkstra' });
  return { title: t('title'), description: t('description') };
}

/**
 * Dijkstra's Algorithm Page
 *
 * Interactive visualization of Dijkstra's shortest path algorithm.
 * Demonstrates optimal pathfinding in weighted graphs.
 *
 * Server Component — page-level strings are translated on the server and
 * passed to the client `AlgorithmPage` shell as plain props.
 */
export default async function DijkstraPage() {
  const [t, ta] = await Promise.all([
    getTranslations('algorithms.dijkstra'),
    getTranslations('algorithms'),
  ]);

  return (
    <AlgorithmPage
      title={t('title')}
      icon={<Navigation />}
      category="graph-theory"
      difficulty="intermediate"
      timeComplexity="O((V+E) log V)"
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
          title: 'A Note on Two Problems in Connexion with Graphs',
          authors: 'Edsger W. Dijkstra',
          year: 1959,
          url: 'https://en.wikipedia.org/wiki/Dijkstra%27s_algorithm',
        },
        {
          title: 'Introduction to Algorithms (CLRS)',
          authors: 'Cormen, Leiserson, Rivest, Stein',
          year: 2009,
          url: 'https://mitpress.mit.edu/books/introduction-algorithms',
        },
      ]}
    >
      <DijkstraVisualizer />
    </AlgorithmPage>
  );
}

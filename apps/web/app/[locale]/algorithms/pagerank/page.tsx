import { Network } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { localeFromParams } from '@/app/[locale]/locale-params';
import { AlgorithmPage } from '@/components/algorithms/AlgorithmPage';
import { PageRankExplorer } from '@/components/algorithms/PageRankExplorer';

const TAG_IDS = [0, 1, 2, 3] as const;
const APPLICATION_IDS = [0, 1, 2, 3, 4, 5] as const;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'algorithms.pagerank' });
  return { title: t('title'), description: t('description') };
}

/**
 * PageRank Algorithm Page
 *
 * Server Component — page-level strings are translated on the server and
 * passed to the client `AlgorithmPage` shell as plain props.
 */
export default async function PageRankPage() {
  const [t, ta] = await Promise.all([
    getTranslations('algorithms.pagerank'),
    getTranslations('algorithms'),
  ]);

  return (
    <AlgorithmPage
      title={t('title')}
      icon={<Network />}
      category="graph-theory"
      difficulty="intermediate"
      timeComplexity="O(kn)"
      spaceComplexity="O(n²)"
      yearIntroduced={1998}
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
          title: 'The PageRank Citation Ranking: Bringing Order to the Web',
          authors: 'Page, Brin, Motwani, Winograd',
          year: 1998,
          url: 'http://ilpubs.stanford.edu:8090/422/1/1999-66.pdf',
        },
        {
          title: 'The Anatomy of a Large-Scale Hypertextual Web Search Engine',
          authors: 'Brin & Page',
          year: 1998,
          url: 'http://infolab.stanford.edu/~backrub/google.html',
        },
      ]}
    >
      <PageRankExplorer />
    </AlgorithmPage>
  );
}

import { Brain } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { localeFromParams } from '@/app/[locale]/locale-params';
import { AlgorithmPage } from '@/components/algorithms/AlgorithmPage';
import { TransformerVisualizerLazy } from './transformer-visualizer-lazy';

const TAG_IDS = [0, 1, 2, 3] as const;
const APPLICATION_IDS = [0, 1, 2, 3, 4, 5] as const;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'algorithms.transformers' });
  return { title: t('title'), description: t('description') };
}

/**
 * Transformers Algorithm Page
 *
 * Interactive visualization of transformer attention mechanisms.
 * Shows query, key, and value matrix operations in real-time.
 *
 * Server Component — page-level strings are translated on the server and
 * passed to the client `AlgorithmPage` shell as plain props. The visualizer
 * is client-side lazy-loaded via `transformer-visualizer-lazy.tsx`.
 */
export default async function TransformersPage() {
  const [t, ta] = await Promise.all([
    getTranslations('algorithms.transformers'),
    getTranslations('algorithms'),
  ]);

  return (
    <AlgorithmPage
      title={t('title')}
      icon={<Brain />}
      category="machine-learning"
      difficulty="intermediate"
      timeComplexity="O(n²d)"
      spaceComplexity="O(n²)"
      yearIntroduced={2017}
      tags={TAG_IDS.map((i) => t(`tags.${i}`))}
      breadcrumbs={[
        { label: ta('title'), href: '/algorithms' },
        { label: t('breadcrumbCategory'), href: '/algorithms?category=machine-learning' },
        { label: t('breadcrumbCurrent') },
      ]}
      description={t('description')}
      applications={APPLICATION_IDS.map((i) => t(`applications.${i}`))}
      references={[
        {
          title: 'Attention Is All You Need',
          authors: 'Vaswani et al.',
          year: 2017,
          url: 'https://arxiv.org/abs/1706.03762',
        },
        {
          title: 'The Illustrated Transformer',
          authors: 'Jay Alammar',
          url: 'http://jalammar.github.io/illustrated-transformer/',
        },
      ]}
      relatedAlgorithms={[
        {
          title: 'Meta-Learning (MAML)',
          href: '/algorithms/meta-learning',
        },
      ]}
    >
      <TransformerVisualizerLazy showExplanations={true} />
    </AlgorithmPage>
  );
}

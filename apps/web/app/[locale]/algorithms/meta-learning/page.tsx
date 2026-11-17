import { Sparkles } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { localeFromParams } from '@/app/[locale]/locale-params';
import { AlgorithmPage } from '@/components/algorithms/AlgorithmPage';
import { MetaLearningPlayground } from '@/components/algorithms/MetaLearningPlayground';

const TAG_IDS = [0, 1, 2, 3] as const;
const APPLICATION_IDS = [0, 1, 2, 3, 4, 5] as const;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'algorithms.metaLearning' });
  return { title: t('title'), description: t('description') };
}

/**
 * Meta-Learning (MAML) Page
 *
 * Server Component — page-level strings are translated on the server and
 * passed to the client `AlgorithmPage` shell as plain props.
 */
export default async function MetaLearningPage() {
  const [t, ta] = await Promise.all([
    getTranslations('algorithms.metaLearning'),
    getTranslations('algorithms'),
  ]);

  return (
    <AlgorithmPage
      title={t('title')}
      icon={<Sparkles />}
      category="machine-learning"
      difficulty="advanced"
      timeComplexity="O(kT)"
      spaceComplexity="O(m)"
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
          title: 'Model-Agnostic Meta-Learning for Fast Adaptation of Deep Networks',
          authors: 'Finn et al.',
          year: 2017,
          url: 'https://arxiv.org/abs/1703.03400',
        },
      ]}
      relatedAlgorithms={[
        {
          title: 'Transformer Attention',
          href: '/algorithms/transformers',
        },
      ]}
    >
      <MetaLearningPlayground />
    </AlgorithmPage>
  );
}

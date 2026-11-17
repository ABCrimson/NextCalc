import { Atom } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { localeFromParams } from '@/app/[locale]/locale-params';
import { AlgorithmPage } from '@/components/algorithms/AlgorithmPage';
import { QuantumSimulator } from '@/components/algorithms/QuantumSimulator';

const TAG_IDS = [0, 1, 2, 3, 4] as const;
const APPLICATION_IDS = [0, 1, 2, 3, 4, 5] as const;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'algorithms' });
  return { title: t('quantumTitle'), description: t('quantumDescription') };
}

/**
 * Quantum Computing Page
 *
 * Server Component — page-level strings are translated on the server and
 * passed to the client `AlgorithmPage` shell as plain props.
 */
export default async function QuantumPage() {
  const t = await getTranslations('algorithms');

  return (
    <AlgorithmPage
      title={t('quantumTitle')}
      icon={<Atom />}
      category="quantum"
      difficulty="expert"
      timeComplexity="O(2ⁿ)"
      spaceComplexity="O(2ⁿ)"
      yearIntroduced={1980}
      tags={TAG_IDS.map((i) => t(`quantumTags.${i}`))}
      breadcrumbs={[
        { label: t('title'), href: '/algorithms' },
        { label: t('quantumBreadcrumbCategory'), href: '/algorithms?category=quantum' },
        { label: t('quantumBreadcrumbCurrent') },
      ]}
      description={t('quantumDescription')}
      applications={APPLICATION_IDS.map((i) => t(`quantumApplications.${i}`))}
      references={[
        {
          title: 'Quantum Computation and Quantum Information',
          authors: 'Nielsen & Chuang',
          year: 2000,
          url: 'http://mmrc.amss.cas.cn/tlb/201702/W020170224608149940643.pdf',
        },
        {
          title: 'Simulating Physics with Computers',
          authors: 'Richard Feynman',
          year: 1982,
          url: 'https://link.springer.com/article/10.1007/BF02650179',
        },
      ]}
    >
      <QuantumSimulator />
    </AlgorithmPage>
  );
}

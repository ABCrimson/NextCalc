import { Shield } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { localeFromParams } from '@/app/[locale]/locale-params';
import { AlgorithmPage } from '@/components/algorithms/AlgorithmPage';
import { ZeroKnowledgeContent } from './zero-knowledge-content';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'algorithms.zkp' });
  return { title: t('title'), description: t('description') };
}

/**
 * Zero-Knowledge Proofs Page
 *
 * Server Component — page-level strings are translated on the server and
 * passed to the client `AlgorithmPage` shell as plain props. The interactive
 * tabs live in the client component `ZeroKnowledgeContent`.
 */
export default async function ZeroKnowledgePage() {
  const [t, ta] = await Promise.all([
    getTranslations('algorithms.zkp'),
    getTranslations('algorithms'),
  ]);

  return (
    <AlgorithmPage
      title={t('title')}
      icon={<Shield />}
      category="cryptography"
      difficulty="advanced"
      timeComplexity="O(1)"
      spaceComplexity="O(1)"
      yearIntroduced={1989}
      tags={['cryptography', 'privacy', 'blockchain', 'Schnorr', 'WebGPU']}
      breadcrumbs={[
        { label: ta('title'), href: '/algorithms' },
        { label: t('breadcrumbCategory'), href: '/algorithms?category=cryptography' },
        { label: t('breadcrumbCurrent') },
      ]}
      description={t('fullDescription')}
      applications={[
        t('applications.privacy'),
        t('applications.authentication'),
        t('applications.voting'),
        t('applications.transactions'),
        t('applications.identity'),
        t('applications.mpc'),
        t('applications.rollups'),
        t('applications.verifiableComputation'),
      ]}
      references={[
        {
          title: 'The Knowledge Complexity of Interactive Proof Systems',
          authors: 'Goldwasser, Micali, Rackoff',
          year: 1989,
          url: 'https://people.csail.mit.edu/silvio/Selected%20Scientific%20Papers/Proof%20Systems/The_Knowledge_Complexity_Of_Interactive_Proof_Systems.pdf',
        },
        {
          title: 'Efficient Signature Generation by Smart Cards',
          authors: 'C.P. Schnorr',
          year: 1991,
          url: 'https://link.springer.com/article/10.1007/BF00196725',
        },
        {
          title: 'Bulletproofs: Short Proofs for Confidential Transactions and More',
          authors: 'Bunz, Bootle, Boneh, Poelstra, Wuille, Maxwell',
          year: 2018,
          url: 'https://eprint.iacr.org/2017/1066.pdf',
        },
      ]}
      relatedAlgorithms={[
        { title: ta('quantumTitle'), href: '/algorithms/quantum' },
        { title: ta('landing.pagerank.title'), href: '/algorithms/pagerank' },
      ]}
    >
      <ZeroKnowledgeContent />
    </AlgorithmPage>
  );
}

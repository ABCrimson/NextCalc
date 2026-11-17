import { permanentRedirect } from 'next/navigation';

/**
 * Legacy `/algorithms/graphs` URL. The PageRank page is the canonical home of
 * the explorer, so this route answers with a permanent redirect that keeps the
 * visitor's locale.
 */
export default async function GraphsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  permanentRedirect(`/${locale}/algorithms/pagerank`);
}

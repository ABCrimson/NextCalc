import { permanentRedirect } from 'next/navigation';

/**
 * Legacy `/algorithms/crypto` URL. The zero-knowledge page is the canonical
 * home of the Schnorr demo, so this route answers with a permanent redirect
 * that keeps the visitor's locale.
 */
export default async function CryptoPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  permanentRedirect(`/${locale}/algorithms/zero-knowledge`);
}

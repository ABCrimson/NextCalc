/**
 * Worksheet page — server component for metadata.
 * The interactive editor is loaded from a client wrapper to support
 * dynamic import with ssr: false.
 */

import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { WorksheetClientWrapper } from './client-wrapper';

export const metadata: Metadata = {
  title: 'Worksheet',
  description:
    'Jupyter-like mathematical notebook with math cells, markdown notes, and inline 2D plots. Variables persist across cells.',
};

export default async function WorksheetPage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string }>;
}) {
  const t = await getTranslations('worksheet');
  const { id: worksheetId } = await searchParams;

  return (
    <section
      className="min-h-screen relative"
      aria-label={t('editorLabel')}
      style={{ '--density': 'compact' }}
      data-density="compact"
    >
      <WorksheetClientWrapper {...(worksheetId ? { worksheetId } : {})} />
    </section>
  );
}

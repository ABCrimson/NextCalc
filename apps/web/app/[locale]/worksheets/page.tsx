import type { Metadata } from 'next';
import { io } from 'next/cache';
import { auth } from '@/auth';
import { listWorksheets } from '@/lib/worksheets/list-worksheets';
import { type WorksheetSummary, WorksheetsPageClient } from './worksheets-page-client';

export const metadata: Metadata = {
  title: 'My Worksheets',
  description: 'Your saved mathematical notebooks — search, organize, and manage worksheets.',
  robots: { index: false, follow: false },
};

/**
 * My Worksheets page — Server Component.
 *
 * Loads the current user's worksheets directly on the server (mirroring
 * GET /api/worksheets) and seeds the interactive client shell with the data,
 * eliminating the client-side fetch waterfall.
 */
export default async function WorksheetsPage() {
  // Request time from here: the session and the worksheet list.
  await io();
  const session = await auth();
  const userId = session?.user?.id;

  let worksheets: WorksheetSummary[] = [];

  if (userId) {
    worksheets = await listWorksheets(userId);
  }

  return (
    <WorksheetsPageClient
      initialWorksheets={worksheets}
      user={userId ? { id: userId, name: session?.user?.name ?? null } : null}
    />
  );
}

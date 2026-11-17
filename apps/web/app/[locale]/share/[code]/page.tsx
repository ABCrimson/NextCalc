/**
 * Shared Calculation Page
 *
 * Displays a shared calculation loaded by its short code.
 * Server component for OG meta tag generation.
 * Route: /[locale]/share/[code]
 */

import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { SHARED_CALCULATION_QUERY } from '@/lib/graphql/operations';
import { query } from '@/lib/graphql/rsc-client';
import { SharedCalculationView } from './shared-calculation-view';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface PageProps {
  params: Promise<{ code: string; locale: string }>;
}

// ---------------------------------------------------------------------------
// Data fetching
// ---------------------------------------------------------------------------

/**
 * Loads a shared calculation once per request (shared by generateMetadata and the page).
 * Resolves to null only when the code is unknown or expired; any other failure
 * propagates to the segment error boundary instead of masquerading as a 404.
 */
const getSharedCalculation = cache(async (shortCode: string) => {
  const { data } = await query({
    query: SHARED_CALCULATION_QUERY,
    variables: { shortCode },
  });

  return data?.sharedCalculation ?? null;
});

// ---------------------------------------------------------------------------
// Metadata (OG tags for social preview)
// ---------------------------------------------------------------------------

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { code } = await params;
  const shared = await getSharedCalculation(code);

  if (!shared) {
    return {
      title: 'Shared Calculation Not Found | NextCalc Pro',
      description: 'This shared calculation could not be found or has expired.',
    };
  }

  const title = shared.title || `${shared.expression}${shared.result ? ` = ${shared.result}` : ''}`;
  const description =
    shared.description ||
    `View this calculation on NextCalc Pro: ${shared.expression}${shared.result ? ` = ${shared.result}` : ''}`;

  return {
    title: `${title} | NextCalc Pro`,
    description,
    openGraph: {
      title: `${title} | NextCalc Pro`,
      description,
      type: 'article',
      siteName: 'NextCalc Pro',
    },
    twitter: {
      card: 'summary',
      title: `${title} | NextCalc Pro`,
      description,
    },
  };
}

// ---------------------------------------------------------------------------
// Page component
// ---------------------------------------------------------------------------

export default async function SharedCalculationPage({ params }: PageProps) {
  const { code } = await params;
  const shared = await getSharedCalculation(code);

  if (!shared) {
    notFound();
  }

  return <SharedCalculationView shared={shared} />;
}

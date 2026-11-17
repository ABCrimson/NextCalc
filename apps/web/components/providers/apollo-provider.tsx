/**
 * Apollo Client Provider for Next.js App Router
 *
 * Wraps the application with ApolloNextAppProvider from
 * @apollo/client-integration-nextjs (0.14.5).
 *
 * This provider:
 * - Creates a new ApolloClient per browser tab via makeClient factory
 * - Handles SSR hydration automatically
 * - Makes useQuery/useMutation/useSuspenseQuery available in Client Components
 * - Mounts useUnauthenticatedRedirect, which sends the user to the
 *   locale-aware sign-in page when an auth-required operation is rejected
 *   as UNAUTHENTICATED
 */

'use client';

import { ApolloNextAppProvider } from '@apollo/client-integration-nextjs';
import type { ReactNode } from 'react';
import { makeClient } from '@/lib/graphql/client';
import { useUnauthenticatedRedirect } from '@/lib/hooks/use-unauthenticated-redirect';

function UnauthenticatedRedirect() {
  useUnauthenticatedRedirect();
  return null;
}

export function ApolloWrapper({ children }: { children: ReactNode }) {
  return (
    <ApolloNextAppProvider makeClient={makeClient}>
      <UnauthenticatedRedirect />
      {children}
    </ApolloNextAppProvider>
  );
}

'use client';

/**
 * Session Provider
 *
 * Wraps the application in NextAuth (Auth.js v5) `SessionProvider` so client
 * components read auth state through the official `useSession()` from
 * `next-auth/react` — and the project's `@/lib/auth/hooks`, which is a thin
 * adapter over it.
 *
 * Using the official provider gives a single shared session context: one
 * `/api/auth/session` fetch with built-in refetch / window-focus revalidation,
 * instead of every component fetching and polling `/api/auth/session`
 * independently.
 *
 * It also tells the calculator store whether to save evaluations to the
 * server history: only an authenticated session turns `serverSync` on.
 *
 * @see https://authjs.dev/getting-started/session-management/get-session
 */

import { SessionProvider } from 'next-auth/react';
import { type ReactNode, useEffect } from 'react';
import { useSession } from '@/lib/auth/hooks';
import { useCalculatorStore } from '@/lib/stores/calculator-store';

/** Mirrors the session status into the calculator store's `serverSync`. */
function CalculatorServerSync(): null {
  const { status } = useSession();
  useEffect(() => {
    useCalculatorStore.getState().setServerSync(status === 'authenticated');
  }, [status]);
  return null;
}

export function AuthSessionProvider({ children }: { children: ReactNode }) {
  return (
    <SessionProvider>
      <CalculatorServerSync />
      {children}
    </SessionProvider>
  );
}

/**
 * AuthSessionProvider: mirrors the session status into the calculator
 * store's `serverSync`, so only authenticated sessions save evaluations to
 * the server history.
 */

import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionStatus } from '@/lib/auth/hooks';

const sessionStatus = vi.hoisted(() => ({ current: 'loading' as SessionStatus }));

vi.mock('next-auth/react', () => ({
  SessionProvider: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('@/lib/auth/hooks', () => ({
  useSession: () => ({ session: null, status: sessionStatus.current }),
}));
vi.mock('@/lib/workers/compute-manager', () => ({
  getComputeManager: () => ({ evaluate: vi.fn() }),
}));

import { resetCalculatorStore, useCalculatorStore } from '@/lib/stores/calculator-store';
import { AuthSessionProvider } from './session-provider';

const serverSync = () => useCalculatorStore.getState().serverSync;

beforeEach(() => {
  resetCalculatorStore();
});

describe('AuthSessionProvider', () => {
  it('renders its children', () => {
    const { getByText } = render(
      <AuthSessionProvider>
        <p>child</p>
      </AuthSessionProvider>,
    );
    expect(getByText('child')).toBeDefined();
  });

  it('turns calculator server sync on for an authenticated session and off again after sign-out', () => {
    sessionStatus.current = 'authenticated';
    const { rerender } = render(<AuthSessionProvider>{null}</AuthSessionProvider>);
    expect(serverSync()).toBe(true);

    sessionStatus.current = 'unauthenticated';
    rerender(<AuthSessionProvider>{null}</AuthSessionProvider>);
    expect(serverSync()).toBe(false);
  });

  it('keeps server sync off while the session is loading', () => {
    sessionStatus.current = 'loading';
    render(<AuthSessionProvider>{null}</AuthSessionProvider>);
    expect(serverSync()).toBe(false);
  });
});

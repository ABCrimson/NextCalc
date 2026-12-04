import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const nextAuthSignOut = vi.fn(async () => undefined);
const useNextAuthSession = vi.fn(() => ({ data: null, status: 'unauthenticated' }));
const push = vi.fn();

vi.mock('next-auth/react', () => ({
  signOut: (...args: unknown[]) => nextAuthSignOut(...(args as [])),
  useSession: () => useNextAuthSession(),
}));

// next-intl's createNavigation cannot load here (its `next/navigation` import
// fails to resolve from node_modules under Vitest), so getPathname mirrors its
// behaviour for this app's routing (localePrefix 'always'; a string href is
// prefixed as is, an object's query is serialised with URLSearchParams, as
// next-intl 4.16.3 navigation/shared/createSharedNavigationFns.js and utils.js do).
vi.mock('@/i18n/navigation', () => ({
  getPathname: ({
    href,
    locale,
  }: {
    href: string | { pathname: string; query: Record<string, string> };
    locale: string;
  }) =>
    typeof href === 'string'
      ? `/${locale}${href === '/' ? '' : href}`
      : `/${locale}${href.pathname}?${new URLSearchParams(href.query).toString()}`,
  useRouter: () => ({ push }),
}));

const { signIn, signOut, useRequireAuth } = await import('./hooks');

describe('auth hooks navigation (web-lib-config-19)', () => {
  beforeEach(() => {
    nextAuthSignOut.mockClear();
    push.mockReset();
  });

  afterEach(() => {
    window.history.replaceState(null, '', '/');
  });

  it('signIn keeps the current locale prefix on the sign-in page', () => {
    window.history.replaceState(null, '', '/de/forum');
    signIn('/de/x');
    expect(window.location.pathname + window.location.search).toBe(
      '/de/auth/signin?callbackUrl=%2Fde%2Fx',
    );
  });

  it('signIn falls back to the default locale on an unprefixed path', () => {
    window.history.replaceState(null, '', '/somewhere');
    signIn();
    expect(window.location.pathname + window.location.search).toBe(
      '/en/auth/signin?callbackUrl=%2Fen',
    );
  });

  it('signIn prefixes an unprefixed callback path with the current locale', () => {
    window.history.replaceState(null, '', '/de/forum');
    signIn('/profile?tab=a');
    expect(window.location.pathname + window.location.search).toBe(
      '/de/auth/signin?callbackUrl=%2Fde%2Fprofile%3Ftab%3Da',
    );
  });

  it('signOut passes redirectTo, not the deprecated callbackUrl', async () => {
    await signOut('/');
    expect(nextAuthSignOut).toHaveBeenCalledWith({ redirectTo: '/' });
    expect(nextAuthSignOut.mock.calls[0]).not.toContainEqual(
      expect.objectContaining({ callbackUrl: expect.anything() }),
    );
  });

  it('useRequireAuth routes through the i18n router with the current path', () => {
    window.history.replaceState(null, '', '/de/profile?tab=a');
    renderHook(() => useRequireAuth());
    expect(push).toHaveBeenCalledWith({
      pathname: '/auth/signin',
      query: { callbackUrl: '/de/profile?tab=a' },
    });
  });
});

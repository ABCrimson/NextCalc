import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UNAUTHENTICATED_EVENT } from '@/lib/graphql/client';
import { useUnauthenticatedRedirect } from './use-unauthenticated-redirect';

const push = vi.fn();
let pathname = '/settings';

vi.mock('@/i18n/navigation', () => ({
  useRouter: () => ({ push }),
  usePathname: () => pathname,
  getPathname: ({ href, locale }: { href: string; locale: string }) => `/${locale}${href}`,
}));

vi.mock('next-intl', () => ({
  useLocale: () => 'de',
}));

function fire() {
  act(() => {
    window.dispatchEvent(
      new CustomEvent(UNAUTHENTICATED_EVENT, { detail: { operationName: 'CreateForumPost' } }),
    );
  });
}

describe('useUnauthenticatedRedirect (web-lib-config-19)', () => {
  beforeEach(() => {
    push.mockReset();
    pathname = '/settings';
    window.history.replaceState(null, '', '/de/settings');
  });

  afterEach(() => {
    window.history.replaceState(null, '', '/');
  });

  it('routes to the locale-aware sign-in page with the current path as callbackUrl', () => {
    renderHook(() => useUnauthenticatedRedirect());
    fire();
    expect(push).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledWith({
      pathname: '/auth/signin',
      query: { callbackUrl: '/de/settings' },
    });
  });

  it('keeps the search string in the callbackUrl', () => {
    window.history.replaceState(null, '', '/de/settings?tab=profile');
    renderHook(() => useUnauthenticatedRedirect());
    fire();
    expect(push).toHaveBeenCalledWith({
      pathname: '/auth/signin',
      query: { callbackUrl: '/de/settings?tab=profile' },
    });
  });

  it('ignores a second event before navigation completes', () => {
    renderHook(() => useUnauthenticatedRedirect());
    fire();
    fire();
    expect(push).toHaveBeenCalledTimes(1);
  });

  it('redirects again after the pathname changes', () => {
    const { rerender } = renderHook(() => useUnauthenticatedRedirect());
    fire();
    pathname = '/forum';
    rerender();
    fire();
    expect(push).toHaveBeenCalledTimes(2);
  });

  it('re-arms after a round trip through sign-in back to the same path', () => {
    const { rerender } = renderHook(() => useUnauthenticatedRedirect());
    fire();
    pathname = '/auth/signin';
    rerender();
    pathname = '/settings';
    rerender();
    fire();
    expect(push).toHaveBeenCalledTimes(2);
  });

  it('does nothing on the sign-in route', () => {
    pathname = '/auth/signin';
    renderHook(() => useUnauthenticatedRedirect());
    fire();
    expect(push).not.toHaveBeenCalled();
  });

  it('stops listening after unmount', () => {
    const { unmount } = renderHook(() => useUnauthenticatedRedirect());
    unmount();
    fire();
    expect(push).not.toHaveBeenCalled();
  });
});

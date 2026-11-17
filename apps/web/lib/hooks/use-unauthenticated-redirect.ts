/**
 * Routes the user to the locale-aware sign-in page when an Apollo operation
 * that requires auth is rejected as UNAUTHENTICATED (see
 * `UNAUTHENTICATED_EVENT` in `lib/graphql/client.ts`).
 *
 * The `callbackUrl` is the current locale-prefixed path plus its search
 * string, sanitised by `safeCallbackUrl`. Repeated events (several failed
 * operations from one page) trigger one navigation: further events are ignored
 * until the pathname changes. Nothing happens on the sign-in page itself.
 */

'use client';

import { useLocale } from 'next-intl';
import { useEffect, useRef } from 'react';
import { getPathname, usePathname, useRouter } from '@/i18n/navigation';
import { safeCallbackUrl } from '@/lib/auth/safe-callback';
import { UNAUTHENTICATED_EVENT } from '@/lib/graphql/client';

const SIGN_IN_PATHNAME = '/auth/signin';

export function useUnauthenticatedRedirect(): void {
  const router = useRouter();
  const pathname = usePathname();
  const locale = useLocale();
  // The pathname a redirect last started from; a different pathname means
  // that navigation has completed.
  const redirectedFromRef = useRef<string | null>(null);

  useEffect(() => {
    if (redirectedFromRef.current !== pathname) redirectedFromRef.current = null;
    if (pathname === SIGN_IN_PATHNAME) return;

    const onUnauthenticated = () => {
      if (redirectedFromRef.current === pathname) return;
      redirectedFromRef.current = pathname;
      const callbackUrl = safeCallbackUrl(
        `${getPathname({ href: pathname, locale })}${window.location.search}`,
      );
      router.push({ pathname: SIGN_IN_PATHNAME, query: { callbackUrl } });
    };

    window.addEventListener(UNAUTHENTICATED_EVENT, onUnauthenticated);
    return () => window.removeEventListener(UNAUTHENTICATED_EVENT, onUnauthenticated);
  }, [pathname, locale, router]);
}

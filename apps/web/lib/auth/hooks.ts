/**
 * Authentication Hooks
 *
 * Client-side auth helpers for NextCalc, built as a thin, ergonomic layer over
 * NextAuth (Auth.js v5) `next-auth/react`. The provider lives in
 * `@/components/providers/session-provider` and is mounted in the locale layout,
 * so every `useSession()` call shares ONE session context (a single
 * `/api/auth/session` request with built-in refetch / focus revalidation)
 * rather than each component fetching and polling on its own.
 *
 * @see https://authjs.dev/getting-started/session-management/get-session
 */

'use client';

import type { UserRole } from '@nextcalc/database';
import type { Session } from 'next-auth';
import { signOut as nextAuthSignOut, useSession as useNextAuthSession } from 'next-auth/react';
import { hasLocale } from 'next-intl';
import { useEffect, useState } from 'react';
import { getPathname, useRouter } from '@/i18n/navigation';
import { type Locale, routing } from '@/i18n/routing';

/** Locale-agnostic pathname of the custom sign-in page. */
const SIGN_IN_PATHNAME = '/auth/signin';

/**
 * Locale of the current page: the first path segment when it is a configured
 * locale, otherwise the default locale.
 */
function currentLocale(): Locale {
  const segment = window.location.pathname.split('/')[1];
  return routing.locales.find((locale) => locale === segment) ?? routing.defaultLocale;
}

/**
 * `path` as a URL of `locale`: a path whose first segment is already a
 * configured locale is kept as is, any other same-origin path gets the
 * locale prefix from the i18n routing.
 */
function localizedPath(path: string, locale: Locale): string {
  const segment = path.split(/[/?#]/)[1];
  return hasLocale(routing.locales, segment) ? path : getPathname({ href: path, locale });
}

/**
 * Session type — re-exported from NextAuth so the augmented `user` shape
 * (id / email / name / image / role, see `types/next-auth.d.ts`) is the single
 * source of truth.
 */
export type { Session };

/**
 * Session status
 */
export type SessionStatus = 'loading' | 'authenticated' | 'unauthenticated';

/**
 * Use Session Hook
 *
 * Returns the current session and loading state from the shared NextAuth
 * `SessionProvider` context. Keeps the project's `{ session, status }` shape
 * (NextAuth's native hook exposes the session as `data`).
 *
 * @example
 * ```tsx
 * function Profile() {
 *   const { session, status } = useSession();
 *
 *   if (status === 'loading') return <div>Loading...</div>;
 *   if (status === 'unauthenticated') return <div>Not signed in</div>;
 *
 *   return <div>Welcome {session.user.name}</div>;
 * }
 * ```
 */
export const useSession = (): { session: Session | null; status: SessionStatus } => {
  const { data, status } = useNextAuthSession();
  return { session: data, status };
};

/**
 * Use User Hook
 *
 * Returns the current authenticated user or null.
 * Shorthand for accessing session.user.
 */
export const useUser = () => {
  const { session } = useSession();
  return session?.user ?? null;
};

/**
 * Use Required Auth Hook
 *
 * Routes to the current locale's sign-in page (client-side, through the
 * `i18n/navigation` router) if the user is not authenticated.
 * Useful for protected pages.
 *
 * @param redirectUrl URL to redirect to after sign in (default: the current
 *   locale-prefixed path plus its search string)
 */
export const useRequireAuth = (redirectUrl?: string) => {
  const { session, status } = useSession();
  const router = useRouter();
  const [isRedirecting, setIsRedirecting] = useState(false);

  useEffect(() => {
    if (status === 'unauthenticated' && !isRedirecting) {
      setIsRedirecting(true);
      const callbackUrl = redirectUrl || `${window.location.pathname}${window.location.search}`;
      router.push({ pathname: SIGN_IN_PATHNAME, query: { callbackUrl } });
    }
  }, [status, redirectUrl, isRedirecting, router]);

  if (status === 'loading' || status === 'unauthenticated' || isRedirecting) {
    return null;
  }

  return session?.user ?? null;
};

/**
 * Use Role Check Hook
 *
 * Checks if the current user has one of the given roles.
 */
export const useHasRole = (...requiredRoles: UserRole[]) => {
  const user = useUser();
  if (!user) return false;
  return requiredRoles.includes(user.role);
};

/**
 * Sign In Function
 *
 * Navigates to the app's custom sign-in page for the current locale (taken
 * from the first path segment, else the default locale) with a callback URL.
 * The callback is sent locale-prefixed, so the sign-in page can use it as is.
 *
 * @param callbackUrl Path to return to after sign in, usually unprefixed
 *   (`'/profile'`); it gets the current locale's prefix unless it already
 *   starts with a locale (default: the current locale's home page)
 */
export const signIn = (callbackUrl = '/') => {
  const locale = currentLocale();
  window.location.href = getPathname({
    href: {
      pathname: SIGN_IN_PATHNAME,
      query: { callbackUrl: localizedPath(callbackUrl, locale) },
    },
    locale,
  });
};

/**
 * Sign Out Function
 *
 * Signs out the current user via NextAuth and redirects.
 *
 * @param redirectTo URL to redirect to after sign out (default: home page)
 */
export const signOut = async (redirectTo = '/') => {
  await nextAuthSignOut({ redirectTo });
};

/**
 * Use Auth Loading Hook
 *
 * Returns true while authentication state is being determined.
 */
export const useAuthLoading = () => {
  const { status } = useSession();
  return status === 'loading';
};

/**
 * Use Is Authenticated Hook
 *
 * Returns true if user is authenticated.
 */
export const useIsAuthenticated = () => {
  const { status } = useSession();
  return status === 'authenticated';
};

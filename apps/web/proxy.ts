/**
 * Next.js Proxy
 *
 * Handles:
 * 1. Security headers (CSP with a per-request nonce, HSTS, X-Content-Type-Options, etc.)
 *    via Nosecone, set on the response and forwarded on the request so Next.js
 *    applies the nonce to the scripts it renders
 * 2. Locale detection and URL rewriting via next-intl
 * 3. Locale-aware redirects for protected routes and the sign-in page via NextAuth
 *
 * Proxy runs on the Node.js runtime. It uses the config-only NextAuth setup
 * (no database adapter), so a request never opens a database connection here.
 *
 * @see node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/proxy.md
 * @see node_modules/next/dist/docs/01-app/02-guides/content-security-policy.md
 * @see https://authjs.dev/getting-started/session-management/protecting
 */

import { nosecone } from '@nosecone/next';
import { NextRequest } from 'next/server';
import NextAuth from 'next-auth';
import createIntlMiddleware from 'next-intl/middleware';
import type { Options } from 'nosecone';
import { routing } from '@/i18n/routing';
import { safeCallbackUrl } from '@/lib/auth/safe-callback';
import { authConfig } from './auth.config';

/**
 * Generate a CSP nonce for each request, in the same format as the
 * createNonce() helper inside @nosecone/next.
 */
function cspNonce(): `'nonce-${string}'` {
  return `'nonce-${btoa(crypto.randomUUID())}'`;
}

const noseconeConfig: Options = {
  contentSecurityPolicy: {
    directives: {
      scriptSrc: [
        "'self'",
        cspNonce,
        // @nosecone/next adds 'unsafe-eval' in development automatically;
        // we replicate that here for hot reloading support
        ...(process.env.NODE_ENV === 'development' ? (["'unsafe-eval'"] as const) : []),
      ],
      workerSrc: ["'self'", 'blob:'],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: [
        "'self'",
        'data:',
        'blob:',
        // OAuth provider avatars synced into User.image by the signIn event (auth.ts)
        'https://lh3.googleusercontent.com',
        'https://avatars.githubusercontent.com',
      ],
      fontSrc: ["'self'"],
      connectSrc: ["'self'", 'https://exports.nextcalc.pro', 'https://*.upstash.io'],
      frameAncestors: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      objectSrc: ["'none'"],
    },
  },
  crossOriginEmbedderPolicy: false,
  strictTransportSecurity: {
    maxAge: 63072000,
    includeSubDomains: true,
    preload: true,
  },
  xContentTypeOptions: true,
  referrerPolicy: {
    policy: ['strict-origin-when-cross-origin'],
  },
};

/** next-intl locale middleware — resolves locale from the URL prefix, NEXT_LOCALE cookie or Accept-Language */
const handleI18nRouting = createIntlMiddleware(routing);

/** Routes that require a session, without the locale prefix; each also covers its sub-paths */
const protectedRoutes = ['/worksheets', '/settings', '/forum/new', '/profile'];

const signInPath = '/auth/signin';

/** Matches the locale prefix of a pathname (`/de`, `/de/...`) and captures the locale */
const localePrefix = new RegExp(`^/(${routing.locales.join('|')})(?=/|$)`);

function isProtected(path: string): boolean {
  return protectedRoutes.some((route) => path === route || path.startsWith(`${route}/`));
}

/** A 307 redirect carrying the security headers, so the CSP also covers redirect responses */
function redirectTo(url: URL, securityHeaders: Headers): Response {
  const headers = new Headers(securityHeaders);
  headers.set('location', url.toString());
  return new Response(null, { status: 307, headers });
}

const { auth } = NextAuth(authConfig);

export default auth((req) => {
  const isLoggedIn = !!req.auth;
  const { pathname } = req.nextUrl;

  // ---- Step 1: Security headers ----
  const securityHeaders = nosecone(noseconeConfig);
  securityHeaders.set('permissions-policy', 'camera=(), microphone=(), geolocation=()');

  // ---- Step 2: Locale routing with the CSP on the forwarded request ----
  // Next.js reads the nonce from the request's Content-Security-Policy header while
  // rendering and applies it to its own scripts. next-intl forwards a copy of the
  // request headers it receives (NextResponse.next/rewrite with `request.headers`),
  // so the CSP is set on the request handed to it, and on the response below.
  const requestHeaders = new Headers(req.headers);
  const csp = securityHeaders.get('content-security-policy');
  if (csp) requestHeaders.set('content-security-policy', csp);
  const intlResponse = handleI18nRouting(new NextRequest(req.url, { headers: requestHeaders }));

  // ---- Step 3: Auth checks on locale-prefixed paths ----
  // An unprefixed path gets next-intl's redirect to its locale first; the
  // follow-up request carries the locale and is checked here.
  const locale = localePrefix.exec(pathname)?.[1];
  if (locale) {
    const path = pathname.slice(locale.length + 1) || '/';

    if (isProtected(path) && !isLoggedIn) {
      const signInUrl = new URL(`/${locale}${signInPath}`, req.url);
      signInUrl.searchParams.set('callbackUrl', pathname);
      return redirectTo(signInUrl, securityHeaders);
    }

    if (isLoggedIn && path === signInPath) {
      const target = safeCallbackUrl(req.nextUrl.searchParams.get('callbackUrl'));
      return redirectTo(new URL(target === '/' ? `/${locale}` : target, req.url), securityHeaders);
    }
  }

  // ---- Step 4: Layer the security headers onto next-intl's response ----
  securityHeaders.forEach((value, key) => {
    intlResponse.headers.set(key, value);
  });

  return intlResponse;
});

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - api (API routes)
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico, sw.js, manifest.webmanifest, icons (static assets)
     * - wasm (WebAssembly binaries)
     */
    '/((?!api|_next/static|_next/image|favicon.ico|sw.js|sw.js.map|swe-worker|manifest.webmanifest|icon|wasm).*)',
  ],
};

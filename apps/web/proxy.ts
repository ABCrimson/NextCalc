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
import { isProtectedPath, splitLocale } from '@/lib/auth/protected-routes';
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

const signInPath = '/auth/signin';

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
  const localized = splitLocale(pathname);
  if (localized) {
    const { locale, path } = localized;

    if (isProtectedPath(path) && !isLoggedIn) {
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
     * Match every request path except the ones below. Next.js reads this value
     * statically at build time (a variable is ignored), so it stays a literal;
     * getMiddlewareMatchers (next/dist/build/analysis/get-page-static-info.js)
     * compiles it with path-to-regexp. Each literal dot is
     * written `[.]`, a class that matches only a dot and needs no backslash escaping
     * inside the string. The lookahead excludes two kinds of path:
     *
     * Whole path segments, a name followed by `/` or the end of the path, so a page
     * such as /apiary or /icons-of-math still runs the proxy:
     * - api (API routes)
     * - _next/static, _next/image (build assets and image optimization)
     * - favicons (the brand favicon SVGs in public/favicons/)
     * - icons (the level icon SVGs in public/icons/)
     * - wasm (WebAssembly binaries)
     *
     * Exact root-level files, which carry no locale and would otherwise be
     * redirected to an HTML page under /<locale>/; the `$` ends each name, so
     * /robots-guide stays matched:
     * - favicon.ico, apple-touch-icon.png, favicon-16.png, favicon-32.png (public/)
     * - icon.svg, icon-192.png, icon-512-maskable.png, ... (public/)
     * - sw.js, sw.js.map, swe-worker-<hash>.js (Serwist writes them to public/ at build)
     * - manifest.webmanifest, sitemap.xml, robots.txt (generated by app/manifest.ts,
     *   app/sitemap.ts and app/robots.ts)
     */
    '/((?!(?:api|_next/static|_next/image|favicons|icons|wasm)(?:/|$)|(?:favicon[.]ico|sw[.]js(?:[.]map)?|swe-worker[^/]*|manifest[.]webmanifest|icon(?:-[^/]*)?[.](?:svg|png)|sitemap[.]xml|robots[.]txt|apple-touch-icon[.]png|favicon-(?:16|32)[.]png)$).*)',
  ],
};

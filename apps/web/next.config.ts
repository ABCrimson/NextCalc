import { resolve } from 'node:path';
import { withSentryConfig } from '@sentry/nextjs/config';
import withSerwistInit from '@serwist/next';
import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';
import { offlinePrecacheEntries } from './app/sw-offline';
import { legacyRedirects } from './lib/legacy-redirects';
import { buildEnv, stackEnv } from './lib/stack-env';

/**
 * Next.js Configuration
 *
 * Key Features:
 * - React Compiler (automatic memoization at build time)
 * - Cache Components with Partial Prefetching (`cacheComponents`, `partialPrefetching`; see below)
 * - Turbopack dev (filesystem cache on by default); webpack production builds, because
 *   @serwist/next injects the service worker through a webpack plugin
 *
 * @see https://nextjs.org/docs/app/api-reference/next-config-js
 */
const nextConfig: NextConfig = {
  reactStrictMode: true,

  // Build-time constants inlined as string literals (see lib/stack-env.ts):
  // the installed versions of typescript, tailwindcss, react and next, read from
  // their own package.json and formatted for display by lib/stack-versions.ts,
  // and the build's date (BUILD_DATE), the sitemap's lastModified.
  env: { ...stackEnv, ...buildEnv },

  // React Compiler — automatic memoization (stable top-level option since Next 16.0;
  // see next/dist/docs/app/api-reference/config/next-config-js/reactCompiler.md).
  // Manual useMemo/useCallback/memo remain valid but are no longer required
  // for new code; the compiler optimizes components at build time.
  reactCompiler: true,

  // Turbopack (default dev bundler): workspace root
  turbopack: {
    root: resolve(import.meta.dirname, '../../'),
  },

  // Image optimization: `qualities` lists every allowed `quality` value
  images: {
    formats: ['image/avif', 'image/webp'],
    deviceSizes: [640, 750, 828, 1080, 1200, 1920, 2048, 3840],
    imageSizes: [16, 32, 48, 64, 96, 128, 256, 384],
    qualities: [50, 75, 90, 100],
    minimumCacheTTL: 14400, // 4 hours
  },

  // Cache Components: prerender validation at build time, the 'use cache'
  // directive, Activity-preserved navigation. Every route of this app is a
  // blocking route (see `instant = false` on the root layout), because the CSP
  // nonce is per request. `partialPrefetching` is set explicitly, as the
  // installed cacheComponents.md requires.
  cacheComponents: true,
  partialPrefetching: true,

  // Experimental features
  experimental: {
    // Off since 2026-11-20 (K2): cacheComponents turns it on by default, and then
    // every response renders twice to embed a runtime prefetch in its payload.
    // Whole response of /en: 28.5 to 28.8 ms on, 10.9 to 11.0 ms off, base 10.5
    // to 10.7 ms. Re-measure at every Next bump: the option goes when the behaviour
    // becomes unconditional, next/dist/server/config.js:1634.
    cachedNavigations: false,
    // Optimize package imports (expanded for better bundle size)
    optimizePackageImports: [
      'lucide-react',
      'motion/react',
      'radix-ui',
      'katex',
      'three',
      'mathjs',
    ],
  },

  // Retired route aliases answer with a real 308 (see lib/legacy-redirects.ts).
  redirects() {
    return legacyRedirects();
  },

  // Security headers for routes the proxy (proxy.ts) does not cover
  async headers() {
    return [
      {
        source: '/api/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
      {
        source: '/api/auth/:path*',
        headers: [{ key: 'Cache-Control', value: 'no-store, max-age=0' }],
      },
      {
        source: '/wasm/:path*',
        headers: [
          { key: 'Content-Type', value: 'application/wasm' },
          { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
        ],
      },
    ];
  },
};

const withNextIntl = createNextIntlPlugin('./i18n/request.ts');

// The offline pages are server-rendered, so no build file hash tracks them: the
// deployment's commit (or a fresh id per build) is their precache revision.
const offlinePageRevision = process.env['VERCEL_GIT_COMMIT_SHA'] ?? crypto.randomUUID();

const withSerwist = withSerwistInit({
  swSrc: 'app/sw.ts',
  swDest: 'public/sw.js',
  disable: process.env.NODE_ENV === 'development',
  // The worker's offline fallback (app/sw.ts) serves these from the precache.
  additionalPrecacheEntries: offlinePrecacheEntries(offlinePageRevision),
});

export default withSentryConfig(withSerwist(withNextIntl(nextConfig)), {
  // Sentry build options (SentryBuildOptions: webpack and Turbopack builds).
  // Types: node_modules/@sentry/nextjs/build/types/config/types.d.ts
  // https://docs.sentry.io/platforms/javascript/guides/nextjs/configuration/

  // Suppress source map upload logs during build
  silent: true,

  // Upload source maps to Sentry for better stack traces
  // Requires SENTRY_AUTH_TOKEN to be set
  ...(process.env['SENTRY_AUTH_TOKEN'] ? { authToken: process.env['SENTRY_AUTH_TOKEN'] } : {}),

  // Tree-shake Sentry debug logging statements to reduce bundle size
  // (top-level option: applies to both webpack and Turbopack builds)
  bundleSizeOptimizations: {
    excludeDebugStatements: true,
  },

  // Prevent source maps from being sent to the client
  sourcemaps: {
    deleteSourcemapsAfterUpload: true,
  },
});

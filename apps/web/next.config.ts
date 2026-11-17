import { resolve } from 'node:path';
import { withSentryConfig } from '@sentry/nextjs/config';
import withSerwistInit from '@serwist/next';
import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';
import { offlinePrecacheEntries } from './app/sw-offline';
import { legacyRedirects } from './lib/legacy-redirects';
import { stackEnv } from './lib/stack-env';

/**
 * Next.js Configuration
 *
 * Key Features:
 * - React Compiler (automatic memoization at build time)
 * - The `use cache` directive (via `experimental.useCache`, deprecated but still read; see below)
 * - Turbopack dev (filesystem cache on by default); webpack production builds, because
 *   @serwist/next injects the service worker through a webpack plugin
 *
 * @see https://nextjs.org/docs/app/api-reference/next-config-js
 */
const nextConfig: NextConfig = {
  reactStrictMode: true,

  // Build-time constants inlined as string literals (see lib/stack-env.ts);
  // formatted for display by lib/stack-versions.ts.
  env: { ...stackEnv },

  // React Compiler — automatic memoization (stable top-level option in 16.3).
  // Manual useMemo/useCallback/memo remain valid but are no longer required
  // for new code; the compiler optimizes components at build time.
  reactCompiler: true,

  // Turbopack (default dev bundler): workspace root and package aliases
  turbopack: {
    root: resolve(import.meta.dirname, '../../'),
    resolveAlias: {
      '@nextcalc/types': '../../packages/types/src',
      '@nextcalc/math-engine': '../../packages/math-engine/dist',
      '@nextcalc/math-engine/stats': '../../packages/math-engine/dist/stats',
      '@nextcalc/math-engine/complex': '../../packages/math-engine/dist/complex',
      '@nextcalc/math-engine/matrix': '../../packages/math-engine/dist/matrix',
      '@nextcalc/math-engine/solver': '../../packages/math-engine/dist/solver',
      '@nextcalc/math-engine/symbolic': '../../packages/math-engine/dist/symbolic',
      '@nextcalc/math-engine/units': '../../packages/math-engine/dist/units',
      '@nextcalc/math-engine/parser': '../../packages/math-engine/dist/parser',
      '@nextcalc/math-engine/wasm': '../../packages/math-engine/dist/wasm',
      '@nextcalc/math-engine/chaos': '../../packages/math-engine/dist/chaos',
      '@nextcalc/math-engine/game-theory': '../../packages/math-engine/dist/game-theory',
      '@nextcalc/plot-engine': '../../packages/plot-engine/dist',
    },
  },

  // Image optimization: `qualities` lists every allowed `quality` value
  images: {
    formats: ['image/avif', 'image/webp'],
    deviceSizes: [640, 750, 828, 1080, 1200, 1920, 2048, 3840],
    imageSizes: [16, 32, 48, 64, 96, 128, 256, 384],
    qualities: [50, 75, 90, 100],
    minimumCacheTTL: 14400, // 4 hours
  },

  // Transpile workspace packages
  // Only transpile @nextcalc/types (alias points to src/).
  // math-engine and plot-engine aliases point to dist/ (pre-built), so
  // they don't need transpilation and it would conflict with resolveAlias.
  transpilePackages: ['@nextcalc/types'],

  // Experimental features
  experimental: {
    // Enables the 'use cache' directive for per-function caching. Next 16 marks
    // the flag `@deprecated` in favour of top-level `cacheComponents` and logs
    // "`experimental.useCache` is deprecated" when it loads this config, but
    // still honours it (next/dist/server/config.js); the version-16 upgrade
    // guide lists it as removed. No route segment config (`dynamic`,
    // `revalidate`, `fetchCache`) remains to block the switch, but
    // `cacheComponents` also turns on instant-navigation validation for every
    // route, so it is its own migration (see the installed
    // next/dist/docs/01-app/02-guides/migrating-to-cache-components.md).
    useCache: true,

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

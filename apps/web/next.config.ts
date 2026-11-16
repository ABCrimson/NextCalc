import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { withSentryConfig } from '@sentry/nextjs/config';
import withSerwistInit from '@serwist/next';
import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

/**
 * Exact pins read straight from this package's manifest. The homepage hero
 * badges are rendered from these (see lib/stack-versions.ts) so marketing copy
 * can never drift from what actually ships — they were hardcoded literals once
 * and silently went a major version stale in production.
 */
const pkg = JSON.parse(readFileSync(resolve(import.meta.dirname, 'package.json'), 'utf8')) as {
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
};

const pin = (name: string): string => pkg.dependencies[name] ?? pkg.devDependencies[name] ?? '';

/**
 * Next.js Configuration
 *
 * Key Features:
 * - React Compiler (automatic memoization at build time)
 * - Cached server functions via the use cache directive
 * - Turbopack dev with filesystem caching; webpack production builds
 *
 * @see https://nextjs.org/docs/app/api-reference/next-config-js
 */
const nextConfig: NextConfig = {
  reactStrictMode: true,

  // Build-time constants, inlined as string literals (no package.json ever
  // reaches the client bundle). Formatted for display by lib/stack-versions.ts.
  env: {
    NEXT_PUBLIC_STACK_TYPESCRIPT: pin('typescript'),
    NEXT_PUBLIC_STACK_TAILWIND: pin('tailwindcss'),
    NEXT_PUBLIC_STACK_REACT: pin('react'),
    NEXT_PUBLIC_STACK_NEXT: pin('next'),
  },

  // React Compiler — automatic memoization (stable top-level option in 16.3).
  // Manual useMemo/useCallback/memo remain valid but are no longer required
  // for new code; the compiler optimizes components at build time.
  reactCompiler: true,

  // Turbopack configuration - stable in Next.js 16.0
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

  // TypeScript configuration
  typescript: {
    ignoreBuildErrors: false, // Enforce type safety in production
  },

  // Image optimization (required in Next.js 16)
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
    // 182x faster incremental builds without CSS changes
    turbopackFileSystemCacheForDev: true,

    // Enable the 'use cache' directive for server-side data fetching functions.
    // This allows per-function opt-in caching without conflicting with
    // 'export const dynamic' / 'export const runtime' in API routes.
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

  // Security headers for routes not covered by middleware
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

const withSerwist = withSerwistInit({
  swSrc: 'app/sw.ts',
  swDest: 'public/sw.js',
  disable: process.env.NODE_ENV === 'development',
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

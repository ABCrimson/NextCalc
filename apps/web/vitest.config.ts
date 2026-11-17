import { resolve } from 'node:path';
import { configDefaults, defineConfig } from 'vitest/config';

/**
 * Vitest configuration for @nextcalc/web.
 *
 * Vitest runs on Vite 8, whose transform is Oxc (the `esbuild` option is
 * deprecated), so JSX is compiled with the automatic runtime here via
 * `oxc.jsx` (the root tsconfig keeps `jsx: preserve` for Next.js).
 *
 * @see https://vitest.dev/config/
 */
export default defineConfig({
  oxc: {
    jsx: { runtime: 'automatic' },
  },
  test: {
    // Test environment
    environment: 'happy-dom',
    globals: true,

    // Setup files
    setupFiles: ['./vitest.setup.ts'],

    // Keep Vitest's default excludes and add the Playwright suites (run by
    // `playwright test`, not Vitest) and build output.
    exclude: [...configDefaults.exclude, 'dist/**', '.next/**', 'e2e/**', '**/*.e2e.{ts,tsx}'],

    // Include patterns for unit and integration tests
    include: ['**/*.test.{ts,tsx}'],

    // Coverage configuration with v8 provider
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html', 'lcov'],
      exclude: [
        'node_modules/**',
        '**/*.test.{ts,tsx}',
        '**/*.config.{ts,js}',
        '**/types/**',
        '**/*.d.ts',
        'e2e/**',
      ],
      thresholds: {
        lines: 80,
        functions: 80,
        branches: 75,
        statements: 80,
      },
    },

    // Full mock isolation between tests. Vitest 5 defaults clearMocks to true;
    // restoreMocks/mockReset are deliberate overrides of the (false) defaults.
    restoreMocks: true,
    mockReset: true,

    // Vitest 5: persist module transforms across runs (the mathjs/math-engine
    // graph is re-transformed on every cold run otherwise, which pushes the
    // first dynamic import in a test past testing-library's 1s poll window).
    fsModuleCache: true,

    reporters: ['default'],

    // Increase timeout for async tests
    testTimeout: 10000,
  },
  resolve: {
    // Mirrors tsconfig `paths` "@/*". Vite 8's `resolve.tsconfigPaths` stays off:
    // it would apply every tsconfig path, and @nextcalc/math-engine and
    // @nextcalc/plot-engine map to built dist, so tests would run stale builds.
    // Vitest resolves the workspace dependencies to their source through their
    // package.json `exports`. @nextcalc/types is not a dependency of this
    // package (tsconfig `paths` maps it for tsc and Next.js), and it carries
    // runtime values (the worksheet cell schemas), so it is aliased to its
    // source entry here.
    alias: {
      '@': resolve(import.meta.dirname, './'),
      '@nextcalc/types': resolve(import.meta.dirname, '../../packages/types/src/index.ts'),
    },
  },
});

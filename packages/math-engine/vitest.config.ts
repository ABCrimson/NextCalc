import { defineConfig } from 'vitest/config';

/**
 * Vitest configuration for @nextcalc/math-engine
 *
 * Pure computation package - no DOM environment needed.
 */
export default defineConfig({
  test: {
    // Node environment is sufficient for math computations
    environment: 'node',

    // Restore spies/mocks after every test automatically
    restoreMocks: true,
    clearMocks: true,

    // Include test files co-located with source
    include: ['src/**/*.test.ts'],

    // Type errors in tests and benchmarks are caught by `pnpm typecheck`, which runs
    // `tsc -b` over tsconfig.src.json and tsconfig.test.json. Vitest's own `typecheck` option is for
    // `*.test-d.ts` type tests and stays off.

    // Coverage configuration
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json'],
      exclude: ['node_modules/', 'dist/', '**/*.d.ts', '**/*.test.ts'],
      thresholds: {
        statements: 70,
        branches: 65,
        functions: 70,
        lines: 70,
      },
    },
  },
});

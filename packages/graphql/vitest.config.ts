import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    passWithNoTests: true,
    restoreMocks: true,
    clearMocks: true,
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
    exclude: ['node_modules', 'dist'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      include: ['src/**/*.ts'],
      exclude: ['node_modules/', 'dist/', '**/*.d.ts', '**/*.test.ts', 'src/**/__tests__/**'],
      // Floors are the figures measured on 2026-11-16 (statements 88.3, branches 77.55, functions 90.19, lines 89.05) rounded down.
      thresholds: {
        statements: 88,
        branches: 77,
        functions: 90,
        lines: 89,
      },
    },
  },
});

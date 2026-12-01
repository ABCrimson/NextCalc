import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { configDefaults, defineConfig } from 'vitest/config';

// `server-only` is a marker package: its `exports` map sends the `react-server` condition to an empty
// module and every other condition to `index.js`, which throws. Vitest does not run with the
// `react-server` condition, and adding that condition globally would also switch React itself to its
// server build, so the web project aliases the package to its own `empty.js`. The package's `exports`
// map does not list `./empty.js`, so the file is located next to the entry that `require.resolve`
// returns, resolved from the web package that declares the dependency.
const serverOnlyEmpty = resolve(
  dirname(
    createRequire(resolve(import.meta.dirname, 'apps/web/package.json')).resolve('server-only'),
  ),
  'empty.js',
);

/**
 * The one Vitest configuration for the monorepo.
 *
 * Every package with Vitest tests is an inline project here, and so is the root `scripts/` folder
 * (project `scripts`: the tests of `scripts/clean.ts`, which run it as a child process against a
 * scratch fixture), so a single run (`//#coverage`) produces one merged coverage report and executes
 * them all. Each package's `test` script selects its own project
 * (`vitest run --root <rel> --project @nextcalc/<name>`), which keeps `turbo run test` per package,
 * cacheable and `--affected`-filterable; the root `turbo.json` adds this file to `test.inputs`, so
 * editing it re-runs every package's tests. `@nextcalc/database` keeps `node:test` under
 * `tsx --test` and is not a project; `@nextcalc/contracts` has no tests.
 *
 * Inline projects set `extends: false`: they inherit nothing from this file, so each project below
 * lists every option it relies on. Coverage and reporters are root-only options
 * (Vitest's `NonProjectOptions`).
 *
 * @see https://vitest.dev/config/
 */
export default defineConfig({
  test: {
    reporters: ['default'],
    projects: [
      {
        extends: false,
        // Vitest runs on Vite 8, whose transform is Oxc (the `esbuild` option is deprecated), so JSX
        // is compiled with the automatic runtime here via `oxc.jsx`
        // (`@nextcalc/tsconfig/next.json`, extended by apps/web/tsconfig.json, keeps `jsx: preserve`
        // for Next.js).
        oxc: {
          jsx: { runtime: 'automatic' },
        },
        resolve: {
          // Mirrors tsconfig `paths` "@/*". Vite 8's `resolve.tsconfigPaths` stays off because "@/*"
          // is the only path this package needs. Workspace packages (@nextcalc/*) resolve to their
          // source through their package.json `exports`.
          alias: {
            '@': resolve(import.meta.dirname, 'apps/web'),
            // Server-only modules (`import 'server-only'`) stay importable in tests; see serverOnlyEmpty.
            'server-only': serverOnlyEmpty,
          },
        },
        test: {
          name: '@nextcalc/web',
          root: 'apps/web',
          environment: 'happy-dom',
          setupFiles: ['./test/setup.ts'],
          include: ['**/*.test.{ts,tsx}'],
          // Keep Vitest's default excludes and add the Playwright suites (run by `playwright test`,
          // not Vitest) and the Next.js build output.
          exclude: [...configDefaults.exclude, '.next/**', 'e2e/**', '**/*.e2e.{ts,tsx}'],
          // Full mock isolation between tests. Vitest 5 defaults clearMocks to true;
          // restoreMocks/mockReset are deliberate overrides of the (false) defaults.
          restoreMocks: true,
          mockReset: true,
          // Persist module transforms across runs (the mathjs/math-engine graph is re-transformed on
          // every cold run otherwise, which pushes the first dynamic import in a test past
          // testing-library's 1s poll window).
          fsModuleCache: true,
          // Increase timeout for async tests
          testTimeout: 10000,
        },
      },
      {
        extends: false,
        test: {
          name: '@nextcalc/graphql',
          root: 'packages/graphql',
          environment: 'node',
          restoreMocks: true,
          clearMocks: true,
          // Unit tests sit beside their source; suites that test no single module live in test/.
          include: ['src/**/*.{test,spec}.{ts,tsx}', 'test/**/*.test.ts'],
        },
      },
      {
        extends: false,
        test: {
          name: '@nextcalc/math-engine',
          root: 'packages/math-engine',
          // Pure computation package: no DOM environment needed.
          environment: 'node',
          // Restore spies/mocks after every test automatically
          restoreMocks: true,
          clearMocks: true,
          // Unit tests are co-located with source; suites that test no single module live in test/.
          // Type errors in tests and benchmarks are caught by `pnpm typecheck`, which runs `tsc -b`
          // over tsconfig.src.json and tsconfig.test.json;
          // Vitest's own `typecheck` option is for `*.test-d.ts` type tests and stays off.
          include: ['src/**/*.test.ts', 'test/**/*.test.ts'],
        },
      },
      {
        extends: false,
        test: {
          name: '@nextcalc/plot-engine',
          root: 'packages/plot-engine',
          // happy-dom so that tests exercising DOM-dependent code paths (canvas, Blob,
          // URL.createObjectURL, document.createElement, window event listeners) work without a
          // real browser.
          environment: 'happy-dom',
          // Restore spies/mocks after every test automatically
          restoreMocks: true,
          clearMocks: true,
        },
      },
      {
        extends: false,
        test: {
          name: '@nextcalc/worker-kit',
          root: 'packages/worker-kit',
          environment: 'node',
          restoreMocks: true,
          clearMocks: true,
          include: ['src/**/*.test.ts'],
        },
      },
      {
        extends: false,
        test: {
          name: '@nextcalc/cas-service',
          root: 'apps/workers/cas-service',
          environment: 'node',
          restoreMocks: true,
          clearMocks: true,
          include: ['src/**/*.test.ts'],
        },
      },
      {
        extends: false,
        test: {
          name: '@nextcalc/export-service',
          root: 'apps/workers/export-service',
          environment: 'node',
          restoreMocks: true,
          clearMocks: true,
          include: ['src/**/*.test.ts'],
        },
      },
      {
        extends: false,
        // UPSTREAM BLOCKER (evaluated 2026-07-09, re-verified 2026-12-01):
        // @cloudflare/vitest-pool-workers was evaluated for this worker's DO storage
        // read-modify-write path (the strongest candidate of the 3 workers, per repo
        // convention). Latest published version is 0.23.0 (npm dist-tag "latest"; no
        // newer prerelease exists) and its peerDependencies still pin
        // `vitest: "^4.1.0"` — this repo runs vitest 5.2.0-beta.1, which falls outside that
        // range. Adopting
        // defineWorkersConfig now would require downgrading vitest for this worker
        // alone (against this repo's evergreen-bleeding-edge policy) or forcing an
        // incompatible peer install. Deferred until @cloudflare/vitest-pool-workers
        // publishes a release with `vitest: "^5"` in peerDependencies — re-check
        // https://www.npmjs.com/package/@cloudflare/vitest-pool-workers then.
        // Staying on the plain Node `environment: 'node'` + cloudflare:workers stub
        // setup below in the meantime.
        resolve: {
          alias: {
            // The `cloudflare:workers` virtual module is only available inside the
            // Cloudflare runtime. Map it to a minimal stub so Node-based Vitest
            // tests can import modules that extend DurableObject without crashing.
            'cloudflare:workers': resolve(
              import.meta.dirname,
              'apps/workers/rate-limiter/test/stubs/cloudflare-workers.ts',
            ),
          },
        },
        test: {
          name: '@nextcalc/rate-limiter',
          root: 'apps/workers/rate-limiter',
          environment: 'node',
          restoreMocks: true,
          clearMocks: true,
          include: ['src/**/*.test.ts'],
        },
      },
      {
        extends: false,
        test: {
          // The root scripts/ folder is no workspace package, so no package `test` script selects
          // this project: the `//#coverage` task runs it with every other project. Its tests run the
          // script in a child process, so they add nothing to the (package-only) coverage include.
          name: 'scripts',
          root: 'scripts',
          environment: 'node',
          restoreMocks: true,
          clearMocks: true,
          include: ['*.test.ts'],
        },
      },
    ],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html', 'lcov'],
      // Source files only: the include globs name the source directories of every project, so
      // untested files are reported as uncovered and `packages/contracts` (no tests) stays out of
      // the per-package thresholds below.
      include: [
        'apps/web/{app,components,lib}/**/*.{ts,tsx}',
        'apps/workers/*/src/**/*.ts',
        'packages/*/src/**/*.{ts,tsx}',
      ],
      exclude: [
        // Committed GraphQL codegen output (apps/web/lib/graphql/generated) and the gitignored
        // Prisma client under packages/database/src/generated.
        '**/generated/**',
        '**/*.d.ts',
        '**/*.test.{ts,tsx}',
        // @nextcalc/database runs under node:test (`tsx --test`), which Vitest does not measure.
        'packages/database/**',
      ],
      // Floors of the per-package figures measured on 2026-11-17 (merged run, lines / functions /
      // branches / statements, rounded down). A glob threshold aggregates every file the glob
      // matches, so each worker has its own glob and a weak one cannot hide behind a strong one.
      // @nextcalc/contracts has no tests and no threshold.
      thresholds: {
        // 71.09 / 66.96 / 61.08 / 69.39 (test/wcag-contrast.ts left the measured set in S12 (test helper, outside include))
        'apps/web/**': { lines: 71, functions: 66, branches: 61, statements: 69 },
        // 90.05 / 91.75 / 78.82 / 89.29
        'packages/graphql/**': { lines: 89, functions: 90, branches: 78, statements: 88 },
        // 91.50 / 93.74 / 81.27 / 90.23
        'packages/math-engine/**': { lines: 91, functions: 93, branches: 81, statements: 90 },
        // 82.28 / 83.80 / 73.92 / 81.24 (re-measured; ±0.08 run-to-run variance)
        'packages/plot-engine/**': { lines: 82, functions: 83, branches: 73, statements: 81 },
        // 93.80 / 97.40 / 88.09 / 91.75 (re-measured after the JSON validation hook moved to worker-kit)
        'apps/workers/cas-service/**': { lines: 93, functions: 97, branches: 88, statements: 91 },
        // 95.19 / 97.98 / 83.44 / 93.19 (re-measured after the JSON validation hook moved to worker-kit
        // and the route schemas to src/schemas.ts)
        'apps/workers/export-service/**': {
          lines: 95,
          functions: 97,
          branches: 83,
          statements: 93,
        },
        // 91.93 / 98.18 / 88.18 / 91.85 (re-measured after the JSON validation hook moved to
        // worker-kit; the covered lines it took with it lower the line ratio)
        'apps/workers/rate-limiter/**': { lines: 91, functions: 98, branches: 88, statements: 91 },
        // 100 / 100 / 100 / 100
        'packages/worker-kit/**': { lines: 100, functions: 100, branches: 100, statements: 100 },
      },
    },
  },
});

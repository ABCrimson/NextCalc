# Changelog

All notable changes to NextCalc Pro are documented in this file.

## [Unreleased]

### Changed
- apps/web runs on Cache Components: `next.config.ts` sets the top-level `cacheComponents` with `partialPrefetching` in place of the deprecated `experimental.useCache`, and the root layout declares `export const instant = false`, so every route stays a blocking route rendered per request and the nonce-based Content-Security-Policy is unchanged (no static shells). Every request-time read (the session, the database) sits below an `await io()` line; relative times are rendered in the browser by `useNow` and `RelativeTime` (the absolute date until hydration); the sitemap's `lastModified` is the build date. The locale comes from `next/root-params`: `app/[locale]/layout.tsx` is the root layout, `app/layout.tsx` and every `setRequestLocale` call are gone, and the language switch is a document navigation that keeps the query string and the hash. Under Activity a hidden route releases its listeners, frames, workers and GPU contexts (most of them have a Vitest case under `<Activity>`, in a `*.activity.test.tsx` file or the module's own test), the seven route-shared literal ids are route-prefixed (`test/contracts/route-ids.test.ts`), and dialogs and Server Action messages reset when a page is hidden while typed content, the Line's expression and the plot's viewport survive a return. The two `'use cache'` scopes of the learn pages call `cacheLife('max')`. New gates: `e2e/csp.spec.ts` (every sitemap route in two locales and one URL per partial route carries the policy nonce; it failed 4 of its cases before the migration, and both causes are fixed with the policy unchanged: `ApolloWrapper` takes the request's nonce and hands it to the SSR data transport's inline scripts through `extraScriptProps`, so `/forum` passes, and zod runs with `jitless` in the browser through `@nextcalc/contracts/zod-config`, so building the worksheet schemas no longer probes `new Function` on `/worksheet`, while the server keeps the compiled parser), `e2e/request-time.spec.ts`, `e2e/activity.spec.ts`, `test/contracts/forbidden-patterns.test.ts`, `test/contracts/e2e-selectors.test.ts`, and a CI step that fails on a `Next.js encountered` or `unstable value` line in the production server's log.
- Turborepo final shape: `$schema` points at the installed `node_modules/turbo/schema.json`; every package `turbo.json` carries a top-level tag (`app` for web and the three workers, `lib` for math-engine, plot-engine, graphql, database, contracts, tsconfig and worker-kit) and the root `boundaries` rule denies a `lib` depending on an `app`, checked by a new `turbo boundaries` CI step (it passed clean on 1,125 files in 11 packages, and a planted `contracts -> web` dependency fails it). `futureFlags.affectedUsingTaskInputs` makes `--affected` select per task. `typecheck`, `build` and `transit` exclude `**/*.md` from their inputs, and `test` does too except math-engine's, whose docs-snippets test reads its README and `docs/reference/math-engine.md`; a README edit now changes no cache key outside math-engine's `test` and the root `//#coverage` task, which hashes the whole repository. math-engine's `test` override replaces the root inputs (a later positive glob cannot re-include a file that `!**/*.md` excluded), so it keeps all of that package's Markdown as inputs. `NEXT_PUBLIC_DOMAIN`, `NEXT_PUBLIC_PRODUCTION_URL` and the six `NEXT_PUBLIC_ENABLE_*` names left `build.env` (nothing reads them; turbo's Next.js inference covers `NEXT_PUBLIC_*`).
- The GraphQL library moved from `apps/api` (`@nextcalc/api`) to `packages/graphql` (`@nextcalc/graphql`); apps/web still mounts it in-process at `/api/graphql`.
- The GraphQL schema has one source, `packages/graphql/src/graphql/schema.ts`: web codegen reads it (`pnpm turbo run codegen`), and `schema.graphql` with its parity test is gone.
- `packages/types` (`@nextcalc/types`) is now `packages/contracts` (`@nextcalc/contracts`): the Zod worksheet cell schemas shared by web, graphql and the database seed; the calculator-only types moved to `apps/web/types/calculator.ts`.
- One root Vitest config, `vitest.config.ts`, holds an inline project for web, graphql, math-engine, plot-engine, worker-kit and the three workers; the seven per-package `vitest.config.ts` files are gone. Each package's `test` script is `vitest run --root <rel> --project @nextcalc/<name>`, so `turbo run test` stays per package and cacheable; the root config is an input of every `test` task, and `test` has no outputs. `@nextcalc/database` keeps `node:test` under `tsx --test`.
- Coverage is one merged report from the root: `pnpm coverage` (turbo task `//#coverage`, which CI runs without an affected filter) replaces the per-package `test:coverage` scripts and task. Thresholds are glob-keyed, one per package and per worker, set to the floors measured on 2026-11-17 (web 71/67/61/69 lines/functions/branches/statements, graphql 89/90/78/88, math-engine 91/93/81/90, plot-engine 82/83/73/81, cas-service 93/97/88/91, export-service 95/97/83/93, rate-limiter 91/98/88/91, worker-kit 100/100/100/100). Moving the JSON validation hook into worker-kit took covered code out of two workers, so export-service `functions` (98 to 97) and rate-limiter `lines` (92 to 91) were lowered to their re-measured floors. Web and math-engine thresholds were never enforced in CI before; web's measured floor is below its former, unenforced 80/80/75/80.
- `test:watch`, `coverage` and `bench` are root scripts; the per-package `test:watch`, `test:coverage` and math-engine `bench` scripts are deleted. The root `typecheck:root` task type-checks the root `vitest.config.ts` (new root `tsconfig.json`), and CI runs it with `typecheck`.
- `apps/web/vitest.setup.ts` and its test moved to `apps/web/test/setup.ts` and `test/setup.test.ts`. Vitest globals are off (`globals: true` and `vitest/globals` are removed; every test already imports from `vitest`). Testing Library sets `IS_REACT_ACT_ENVIRONMENT` in a global `beforeAll` only when globals are on, so `apps/web/test/setup.ts` sets it once per test file and React keeps warning about state updates outside `act()`; 30 such warnings (11 test files) are known and left to a follow-up. `happy-dom` is a catalog entry declared by web and plot-engine (plot-engine used it without declaring it). The root package is `"type": "module"`, which silences Vite's native-config-loader warning.
- Two CPU-bound cases carry their own `{ timeout: 30_000 }` (the π(10^12) audit row in math-engine and the export-service 600 dpi PNG case) because v8 coverage in the merged run slows them past the 5 s default. The FFT-vs-DFT timing comparison warms both functions up before timing, and the webgl-3d abort test's fake worker can hold delivery mid-build, which removes a race.

- Tests are co-located in every workspace: unit tests sit beside their source as `name.test.ts(x)` (a second suite for one module takes a topic suffix, e.g. `errors.classes.test.ts`), suites that test no single module live in the workspace's `test/` folder (`apps/web/test/{a11y,contracts,i18n,integration}`, `packages/math-engine/test`, `packages/graphql/test`), and helpers in `test/{mocks,stubs}/`. All 57 files of the `__tests__` and `__mocks__` directories, plus `packages/math-engine/src/e2e.test.ts` and the forum motion mock (59 files), moved with their imports rewritten; no test was removed, merged or changed, and every package keeps its file and test counts. The rate-limiter coverage floor for statements is 91 (was 92): re-measured after the stub moved out of src/ (92.01 to 91.94).
- math-engine keeps its native build in `packages/math-engine/native/` (`build.sh`, `wasm.Dockerfile`, `mpfr_wrapper.cpp`, `mpfr_string.hpp`, `mpfr_string.test.cpp`); `build.sh` changes to the package root itself, and the compiled output still lands in `src/wasm/compiled`. The worked examples moved to `packages/math-engine/examples/`, and the Fourier benchmark is `benchmarks/fourier.bench.ts`, now Vitest bench cases next to the graph-theory ones (it reports no memory or RMS-error figure: `performance.memory` is Chromium-only and accuracy belongs to the fourier tests).
- `@nextcalc/math-engine/algorithms` exports `AdjacencyList` (was `Graph`: PageRank's `ReadonlyArray` of neighbour arrays) and now also `WeightedGraph` (Dijkstra, Bellman-Ford and Floyd-Warshall, a `ReadonlyMap` of edges, previously shadowed by the PageRank `Graph` named in the barrel); the graph-theory `Graph` is unchanged.
- `@nextcalc/database` owns its scripts: `apps/web/scripts/setup-database.ts`, `test-database-connection.ts` and `packages/database/prisma/seed.ts` are now `packages/database/scripts/{setup,check-connection,seed-content}.ts`, run as `pnpm --filter @nextcalc/database db:setup`, `db:check` (was web `db:test`) and `db:seed`; web's `db:test`, `db:setup` and `db:seed` scripts are gone, and every doc and command string (including the ones `setup.ts` runs) says the filtered form. `setup.ts` still pushes the schema with `db:push`. These scripts and `prisma.config.ts` are now type-checked (`tsconfig.scripts.json`).
- One env loader for the database package, `scripts/env.ts`: `loadDatabaseEnv()` reads (`readFileSync` + Node's `parseEnv`) `apps/web/.env.local`, the root `.env` and `packages/database/.env` in that order (the shell and earlier files win; a missing file is skipped), and `prisma.config.ts`, the seeds, `promote-admin.ts`, `setup.ts` and `check-connection.ts` all use it. `promote-admin.ts` now also reads `packages/database/.env`, for variables still unset. `setup.ts` and `check-connection.ts` now also read the root `.env` and `packages/database/.env` (they read only `apps/web/.env.local`).
- Migrations have a baseline: `packages/database/prisma/migrations/0_init` (the SQL of the whole current schema, generated with `prisma migrate diff --from-empty --to-schema`) and `migration_lock.toml`. A new, empty database takes `db:migrate:deploy`; a database that already has the schema (production, Neon preview branches, anything made with `db:push`) is baselined once by the owner with `prisma migrate resolve --applied 0_init` and then takes `db:migrate:deploy`. Nothing has been applied to any database; the docs describe the flow in `packages/database/README.md#migrations`.
- apps/web layering is enforced by Biome: nothing in `components/`, `lib/` or `test/` imports `app/`, and `lib/` never imports `components/` (`style.noRestrictedImports` overrides at error level, matching `@/app/**`, `../**/app/**`, `@/components/**`, `../**/components/**`). To meet it, the server actions moved from `app/actions/` to `lib/actions/` (still `'use server'`, same exported names; their Server Action IDs change with the path, so a browser tab opened before a deploy needs a reload), `GpuDirectionField.tsx` became `components/plots/gpu-direction-field.tsx` with `FieldEquationType` and the equation table in `lib/simulation/direction-field.ts`, `CLEAR_USER_CACHES_MESSAGE` moved from `app/sw-caching.ts` to `lib/sw/messages.ts`, `getLevelHue` moved to `lib/level-icons/hue.ts`, `app/wcag-contrast.ts` became the test helper `test/wcag-contrast.ts`, and the scene model shared by level icons and brand favicons (`serialize`, `geometry`, `gem`, `effects`) moved from `lib/level-icons/` to `lib/svg-scene/`. No test was removed and no assertion changed; tests changed only their import specifiers; web keeps its file and test counts.
- apps/web route identity has one source: `lib/nav/routes.ts` exports `NavHref` and `navRoute(href)`, and the home tool cards, the offline page's links, the manifest shortcuts and the sitemap name their nav routes through it (same entries, same order); `PRIVATE_ROUTES` in `app/sitemap.ts` takes its protected half from `PROTECTED_ROUTES`. Exact counts are pinned by tests: 400 sitemap URLs (36 static paths and 14 topics in 8 locales), 5 manifest shortcuts, 7 home cards, 7 offline links.
- apps/web algorithm taxonomy (`AlgorithmCategory`, `DifficultyLevel`, `categoryKeyMap`, `difficultyKeyMap`, `difficultyColors`) lives in `components/algorithms/algorithm-taxonomy.ts`, which ends the `AlgorithmCard` / `AlgorithmMetadata` import cycle; the two text badges on the algorithm card lose `role="img"` and name themselves with visually hidden text. ZKP arithmetic lives in `components/algorithms/zkp-math.ts`: one `modPow` replaces four copies (pedersen, the compute visualizer, the WebGPU reference verifier, the number-theory page), and `zkp-math.test.ts` keeps the four old bodies as oracles and proves the shared one equal to each on its callers' inputs; `randomBelow` (rejection sampling over `crypto.getRandomValues`) replaces three modulo-biased draws, and every caller keeps its range of 1 to max.
- The seven client page routes that had no server metadata (`ml-algorithms`, `pde`, `plot`, `practice`, `problems/number-theory`, `solver/ode`, `templates`) each get a metadata-only server `layout.tsx` in the shape of `chaos/layout.tsx`, with `layout.test.tsx`; titles and descriptions use catalog keys that already exist in all eight locales (`ml.title`/`ml.subtitle`, `pde`, `plots`, `practice`, `numberTheory`, `solver.odeTitle`/`odeSubtitle`, `templates.heroTitle`/`heroDescription`), so no message changed; their `og:title` and `og:description` follow the new title and description (the locale layout's Open Graph block sets neither). The `pde` layout's title is `{ default, template }` with the root `TITLE_TEMPLATE` (from `app/[locale]/seo.ts`, also used by the root layout), because a plain-string title would drop the ` | NextCalc Pro` suffix from `pde/3d`, whose own `metadata` title still takes the template.
- `lib/cms/problem-manager.ts` and `lib/graphql/rsc-client.ts` start with `import 'server-only'`, so a client bundle that reaches them fails the build. The web Vitest project aliases `server-only` to the package's own empty module (Vitest does not set the `react-server` condition, and that condition would also switch React to its server build).
- The three workers share one JSON validation hook, `validateJson(schema, toBody?)` from the new `packages/worker-kit` (`@nextcalc/worker-kit`, source-only like the other internal packages; subpaths `./validate` and `./envelope`): it replaces the eight copy-pasted `zValidator('json', ...)` error hooks (cas-service 4, export-service 3, rate-limiter 1). Response bodies are unchanged byte for byte; new tests pin them (the exact text of every JSON validation failure and of rate-limiter's `INVALID_CURSOR`). cas-service keeps its `details.errors` and `metadata.timestamp` shape through `createValidationErrorResponse`. rate-limiter's four `param`/`query` validators keep their own codes. `deploy-workers.yml` watches `packages/worker-kit/**`, and `.github/CODEOWNERS` lists it.
- export-service registers its three export routes through one `exportRoute(format, schema, exporter, mapsLatexError)` factory in `src/index.ts` instead of three copied bodies; responses are unchanged (PDF and PNG still answer a `LatexRenderError` with 400 `INVALID_LATEX`, SVG still answers 500 `EXPORT_ERROR`, and a new test pins the SVG case). The Biome layering rule also matches the bare `@/app` and `../app` specifiers (`apps/web/lib/level-icons` no longer re-exports `fmt`, `SceneNode` and `serializeSvg`; import them from `@/lib/svg-scene/serialize`).
- export-service request types are inferred from the route schemas (`src/schemas.ts`, `z.infer<typeof ...> & { userId?: string }`), the hand-written `PdfExportRequest`, `PngExportRequest` and `SvgExportRequest` interfaces are gone, and the three `as ...ExportRequest` casts in `index.ts` with them, so a schema change reaches the handlers at compile time.
- One update bot: Renovate (`renovate.json`) replaces Dependabot. It extends `config:recommended`, pins exact versions (`rangeStrategy: pin`), never automerges, follows the dist-tag whose version equals each prerelease pin (`react`, `react-dom`, `turbo` and `next` on `canary`; `typescript`, `axe-core`, `@axe-core/playwright`, `hono` and `fast-check` on `next`; `vitest` and `@vitest/coverage-v8` on `beta`; and so on; `vite`, `motion` and `radix-ui` are on `latest` and have no rule, and `@playwright/test` has none because its newest alpha sits on `next-pending`), holds `prisma`, `rxjs` and the root `package.json` `engines.node` (see `.peak-modern-holds.json`, which also records why `.nvmrc` and the Workers pin Node 26.14.0 instead of the newest build; Renovate itself does not hold those), and groups `@types/*` and Biome. The old rules for `scheduler`, `playwright`, `playwright-core`, `@next/*` and `eslint-config-next` (not dependencies) are gone, and `typescript` follows `next`, not the stale `dev` tag.
- `pnpm clean` is `node scripts/clean.ts` (Node runs the TypeScript file directly; the root `tsconfig.json` checks it with `erasableSyntaxOnly`, so `//#typecheck:root` covers it): it removes `node_modules`, `.next`, `.turbo`, `.wrangler`, `coverage`, `*.tsbuildinfo`, the Playwright output folders, the Serwist service worker (`sw.js`, its map and the `swe-worker*` chunk) and the generated Prisma client; it refuses a root without `pnpm-workspace.yaml` or outside a git work tree, and skips, with a message, any target `git check-ignore` does not report as ignored (so never a tracked file); `--dry-run` lists the targets. `.wrangler/` is now git-ignored. `scripts/clean.test.ts` runs it against a scratch fixture as the `scripts` Vitest project. The turbo `clean` task is gone.
- CONTRIBUTING.md and DEVELOPMENT.md say "run what CI runs" and name the commands `ci.yml` runs; DEVELOPMENT.md's npx fallback runs the pinned pnpm (pnpm 12 downloads the `packageManager` version) without restating it. "9 code packages" became 10 (11 workspace packages) in the READMEs and the backend-infrastructure agent.
- One docs source: `docs/wiki/` is gone. Its seven reference pages moved to `docs/reference/` (`graphql.md`, `database-schema.md`, `cloudflare-workers.md`, `i18n.md`, `math-engine.md`, `plot-engine.md`, `faq.md`), `docs/README.md` is the index of every page under `docs/`, and the three twin pages were merged into `docs/ARCHITECTURE.md`, `docs/DEPLOYMENT.md` and `docs/SETUP.md` (their unique, still-true parts: security notes, level system and Prisma generator settings in ARCHITECTURE, install and Neon troubleshooting in SETUP). The math-engine docs test and its turbo `test` input read `docs/reference/math-engine.md`; its snippet label `wiki` is now `reference`. The GitHub wiki is no longer maintained from the repository.
- Dependency wave of 2026-12-01 (every pin re-resolved live against its registry channels; 95 pins checked, 0 behind at the end of the wave): `@tanstack/react-virtual` 3.14.26 -> 3.14.31, `@vercel/speed-insights` 2.1.0 -> 2.1.1, `immer` 11.2.10 -> 11.2.14, `lucide-react` 1.77.0 -> 1.85.0, `sharp` 0.35.5 -> 0.35.6, `@types/react` 19.3.0 -> 19.3.3, `mathjs` 15.2.0 -> 15.3.0; pnpm 12.22.0 -> 12.25.1, `@biomejs/biome` 2.6.8 -> 2.6.9, `turbo` 2.11.14-canary.2 -> 2.11.14-canary.5, `typescript` 7.1.0-dev.20261120.1 -> 7.1.0-dev.20261201.1, `@types/node` 26.6.6 -> 26.6.11, `wrangler` 4.165.0 -> 4.170.0, `vite` 8.4.0-beta.1 -> 8.4.0; `vitest` and `@vitest/coverage-v8` 5.1.1 -> 5.2.0-beta.1, `fast-check` 4.10.3 -> 5.0.0-beta; `@playwright/test` 1.66.0-alpha-2026-11-20 -> 1.66.0-alpha-2026-12-01, `@axe-core/playwright` 4.14.2-018a230.0.sha-018a230 -> 4.14.2-ff3a772.0.sha-ff3a772, `axe-core` 4.14.1-canary.e80f6b7 -> 4.14.1-canary.32d9bd5; `react` and `react-dom` 19.3.0-canary-e04279e7-20261119 -> 19.3.0-canary-f732f2ad-20261201; `next` 16.5.0-canary.58 -> 16.5.0-rc.1 (the `rc` channel; `peerDependencyRules.allowedVersions.next` stays, `pnpm peers check` fails without it); `motion` 14.14.0 -> 15.0.0-alpha.0; `tailwind-merge` 3.7.1-dev.94faec1 -> 3.7.2-dev.85af478; `next-intl` 4.15.3 -> 4.16.2; `@sentry/nextjs` 11.15.0 -> 11.21.0; `@apollo/server` 5.5.2 -> 5.5.3 (peer `graphql` `^16.11.0`, so `overrides.graphql` still forces 17), `@graphql-tools/schema` alpha-20261120123655 -> alpha-20261126104449, `@upstash/ratelimit` 2.2.1 -> 2.2.4, `@upstash/redis` 1.41.0 -> 1.41.1, `@neondatabase/serverless` 1.2.1 -> 1.2.2. The gate counts did not move across the wave (biome 1,364 files; turbo 21 of 21 tasks; coverage 10,824 passed and 2 expected fails; boundaries 1,249 files in 11 packages).
- `axe-core` is a catalog entry (`apps/web` uses `"axe-core": "catalog:"`) and two scoped overrides, `@axe-core/playwright>axe-core` and `jest-axe>axe-core`, point at it, so the engine of both a11y suites is the pinned `4.14.1-canary.32d9bd5`: before, the Playwright suites ran the stable 4.14.1 that `@axe-core/playwright` depends on (`~4.14.1`, which no canary satisfies) and the Vitest suites ran the 4.12.1 that `jest-axe` 11.0.0 pins exactly, and the direct canary dependency was imported by nothing. `@types/jest-axe` keeps its own 3.5.6.
- fast-check 5 (`5.0.0-beta`, ESM only, no default export): the 34 test files in math-engine and plot-engine that use it import `* as fc from 'fast-check'` (16 files changed; 18 already did), and every `fc.assert(...)` is awaited inside an `async` test callback (89 call sites), because `assert` returns a `Promise<void>`; a floating call reported the test as passed and surfaced the failure only as an unhandled rejection of the run.
- `cn()` in `apps/web/lib/utils.ts` builds its merger with `extendTailwindMerge({ override: { conflictingClassGroups: { 'font-size': [] } } })`, the Tailwind CSS v4 opt-in that tailwind-merge 3.7.2-dev documents: its new default makes a later `text-<size>` class drop an earlier `leading-*`, which would have removed the base `leading-none` in 52 class pairs across 27 files; with the override all 52 pairs merge as they did on the previous build.
- Two pins published after that wave closed: `nosecone` and `@nosecone/next` 1.16.0 -> 1.17.0 (the published files differ from 1.16.0 only in `package.json` versions; the production `/en` response headers, nonce aside, are identical before and after) and `tailwind-merge` 3.7.2-dev.85af478 -> 3.7.2-dev.9ddd74c -> 3.7.2-dev.1a08784 (3.7.2-dev.9ddd74c's default config adds `translate-x`, `translate-y` and `translate-z` conflicts with `translate-none`; no class string in the repository uses `translate-none`, so `cn()` merges the same; the published `src` and `dist` of 3.7.2-dev.1a08784, the newest `dev` build at 19:37Z, are byte-identical to 3.7.2-dev.9ddd74c's, only the `package.json` version differs, so its default config changes nothing and a differential over every class string in `apps/web` with the `cn()` override finds no string that merges differently).
- Node 26.14.0 (released 2026-11-30, the newest 26.x) is the pin in `.nvmrc` and in the `engines.node` of the three Workers, in place of 26.13.1; the root `engines.node` stays `>=26.0.0` because Vercel offers only Node majors. The holds were re-tested on 2026-12-01 and stay: on Next 16.5.0-rc.1, Node 27.0.0-alpha.0.2.0 and the 28.0.0-nightly20261201d4318d93f3 still answer `/en` with 500 (`headers.hasOwnProperty is not a function`) and `me-core-17` fails with `Expect test to fail`, and the three `pde` page tests fail on the 28 nightly; `rxjs` 9.0.0-beta.1 still breaks `@apollo/client` 4.4.0-alpha.1 (`The requested module 'rxjs' does not provide an export named 'EMPTY'`). `prisma`, `@prisma/client` and `@prisma/adapter-neon` stay at 8.1.0-dev.12, the newest 8.x build of each (the `dev` tags of `@prisma/client` and `@prisma/adapter-neon` name 7.11.0-dev.17, and `prisma` `latest` is 8.0.0-rc.36), and `@prisma/client` and `@prisma/adapter-neon` are now recorded in `.peak-modern-holds.json` and in the disabled Renovate rule.
- Four pins moved on 2026-12-02: `next` 16.5.0-rc.1 -> 16.5.0-rc.4 (the `rc` tag, published 2026-12-01; its runtime and type files read identical to rc.1, `experimental.cachedNavigations` still defaults on under `cacheComponents` and an explicit `false` is still respected, and no `next.config.ts` key this repository sets is newly deprecated), `@sentry/nextjs` 11.21.0 -> 11.22.0 (no option this repository sets changed; the new `deterministicPrerenders` build option is off by default and unset), `turbo` 2.11.14-canary.5 -> 2.11.14-canary.7 (no `turbo.json` key changed) and `tailwind-merge` 3.7.2-dev.1a08784 -> 3.7.3 (the stable release; the `font-size` -> `leading` entry that `cn()` empties is unchanged, only the line cites moved, and the grid, mask and font-relative length validators widened).
- `renovate.json` follows the dist-tag that holds each prerelease pin as of 2026-12-01: `@axe-core/playwright` moved from `rc` to `next`; `vite` left the `beta` rule (it is on `latest` 8.4.0 and `beta` is 8.4.0-beta.2, a downgrade); `motion` (`canary`), `fast-check` (`next`), `vitest` and `@vitest/coverage-v8` (`beta`) and `@graphql-tools/schema` (`alpha`) gained rules.
- `pnpm-workspace.yaml`: `minimumReleaseAgeExclude` lists only the 35 pins that were under 24 hours old at the last install (25 entries pruned); the lockfile shrank from 19,166 to 12,859 lines because pnpm 12.25 drops an optional peer when its last provider is gone (the nuxt/nitro graph that `@vercel/analytics` and `@vercel/speed-insights` reached through their optional `nuxt` peer), so the `@nuxt/schema` peer rule and the `@sentry/cli` `allowBuilds` entry are removed.
- pnpm 12.25.1 -> 12.26.0 on 2026-12-04 (`packageManager` and `engines.pnpm`; published 2026-12-02; no setting this repository uses changed meaning, the lockfile stays `lockfileVersion: '9.0'` and only pnpm's own entries moved), and the release-age gate is explicit and strict: `pnpm-workspace.yaml` sets `minimumReleaseAge: 1440`, `minimumReleaseAgeStrict: true` and `minimumReleaseAgeExcludePrune: true`, so an install that must resolve a version under 24 hours old fails with `ERR_PNPM_NO_MATURE_MATCHING_VERSION` and lists every such `name@version` instead of pnpm appending it to `minimumReleaseAgeExclude` unasked (a catalog `typescript` 7.2.0-dev.20261204.2 probe failed with 8 versions listed and wrote nothing). The bullet above is stale on two counts: by 3352b52 the list held 58 entries, not 35, and not all were written by a lane, since pnpm's non-strict default appended young picks itself. All 58 had matured (the youngest 61.9 hours old) and were removed with the key; from now on the list holds only the exact `name@version` entries a pin lane adds by hand, and prune drops each once the lockfile stops recording its version.
- Thirteen pins moved on 2026-12-04 (each re-resolved live; the newest build on any channel by major, minor, then publish time): `@sentry/nextjs` 11.22.0 -> 11.23.0 (its public types are identical; the lockfile moves every `@sentry/*` with it), `@tanstack/react-virtual` 3.14.31 -> 3.14.32 (`@tanstack/virtual-core` 3.19.17 keeps `measureElement` observing a row that returns under a new key, which the calculator history list does), `@vercel/analytics` 2.1.0-canary.5 -> 2.1.0-canary.6 (only the server flags types changed, which this app does not import), `lucide-react` 1.85.0 -> 1.87.0 (no icon this app imports is gone; a few glyphs, among them `Send` and `Navigation`, were redrawn), `next-intl` 4.16.2 -> 4.16.3 (the changes are in localized `pathnames` handling, which `i18n/routing.ts` does not use; `@formatjs/intl-localematcher` moves 0.8.1 -> 0.10.3 under the locale negotiation in `proxy.ts`), `tailwind-merge` 3.7.3 -> 3.7.3-dev.74c854dd4183a8a112630ad9642ca62b72d43e7f (published a day after 3.7.3 from the same number, so newer by publish time and lower by semver; the `font-size` -> `leading` entry that `cn()` overrides moved to `default-config.ts:2552-2553`, and `scale-none`, logical `size` and `line-clamp` with `overflow-x` and `overflow-y` conflicts changed in ways no class pair in this app uses), `@playwright/test` with `playwright` and `playwright-core` 1.66.0-alpha-2026-12-01 -> 1.66.0-alpha-2026-12-04 (Chromium 159 -> 160, WebKit revision 2403 -> 2405), `@testing-library/user-event` 14.6.13 -> 14.6.14, `vite` 8.4.0 -> 8.4.1, `@biomejs/biome` 2.6.9 -> 2.6.10 (`biome ci --error-on-warnings .` reports nothing new), `turbo` 2.11.14-canary.7 -> 2.11.14-canary.8, `axe-core` 4.14.1-canary.32d9bd5 -> 4.14.1-canary.2bd3ec7 (the engine of both a11y suites through the catalog and its two overrides) and `wrangler` 4.170.0 -> 4.171.0 (with `miniflare` and `@cloudflare/workers-utils`; the three Workers set `observability`, so their source-map default is unchanged). Nine versions under 24 hours old were added to `minimumReleaseAgeExclude`. `renovate.json` no longer lists `@playwright/test` under `followTag: "next"` (its newest alpha sits on `next-pending`, ahead of `next`, so the rule would have opened a downgrade PR) and names the tailwind-merge ordering problem. Later the same day `turbo` moved again, 2.11.14-canary.8 -> 2.11.14-canary.9 (the `canary` tag, published 2026-12-04T22:14Z, with its six `@turbo/*` platform builds, all seven added to `minimumReleaseAgeExclude`): its `schema.json` is identical, so no `turbo.json` key changed; the CLI no longer prints its telemetry notice (`TURBO_TELEMETRY_MESSAGE_DISABLED` is gone from its docs, and nothing here sets it), and the other changes touch `turbo prune` with Yarn, `turbo setup`'s tool store, task hashes in `turbo query`, the repair hint for an npm v1 lockfile and the clean-globs codemod, none of which a script or workflow here uses (`deploy-workers.yml` asks `turbo query affected` for packages only). On 2026-12-05 three of them moved again: `lucide-react` 1.87.0 -> 1.88.0 (`latest`, published 2026-12-05T06:11Z; it adds four icons, and every icon module this app imports is byte-identical, so no glyph changed), `@playwright/test` with `playwright` and `playwright-core` 1.66.0-alpha-2026-12-04 -> 1.66.0-alpha-2026-12-05 (`next`, published 2026-12-05T05:17Z; the type files and the browser revisions are identical, and the runtime changes touch only the browser-extension connect timeout and the dashboard's key release, neither of which a spec uses) and `axe-core` 4.14.1-canary.2bd3ec7 -> 4.14.1-canary.f0d05bb (`next`, published 2026-12-05T00:13Z; a `@babel/preset-env` bump regenerated two Unicode regexes, the word splitter of `label-content-name-mismatch` and the custom-element name check, and the rule set is unchanged); five versions under 24 hours old were added to `minimumReleaseAgeExclude` and the four they replace were pruned.
- `typescript` 7.1.0-dev.20261201.1 -> 7.2.0-dev.20261204.2 and `react` and `react-dom` 19.3.0-canary-f732f2ad-20261201 -> 19.3.0-canary-f0e50bd4-20261204 on 2026-12-04 (each the newest build on its channel, `next` and `canary`; `typescript` 7.2.0-dev.20261204.2 is the first build of the 7.2 line, published 2026-12-04, and the home page badge reads `7.2-dev` from the installed version). TypeScript: the 7.2 delta is a new control-flow narrowing of the falsy left operand of `??` and `??=`, checker edge-case fixes and JS API additions, with `lib` files, tsconfig schema and CLI options identical; `turbo run typecheck typecheck:root --force` stays clean on all 11 tasks and `turbo run codegen --force` leaves the committed GraphQL types byte-identical. React: both builds export the same names (49 and 26); the changes are reconciler-only (a Suspense or Activity boundary retries when a nested fallback suspends; Activity no longer tears with transitions), no `<Suspense>` element's fallback in `apps/web` suspends (the async `loading.tsx` fallbacks of `[locale]`, `algorithms` and `forum` render under Next's vendored React, which this bump does not change) and no file imports `Activity` from `react`, and production runs Next's vendored React, so unit tests are where the bump acts. Eleven versions under 24 hours old were added to `minimumReleaseAgeExclude` (the seven `@typescript/typescript-*` platform builds, `typescript`, `react`, `react-dom` and `scheduler`).
- `next` 16.5.0-rc.4 -> 16.6.0-canary.2 on 2026-12-04 (the `canary` tag, published 2026-12-04T00:06Z, the newest build on any channel, above 16.5.0 `latest` and 16.5.0-rc.6 `rc`; `@next/env` and the eight `@next/swc-*` builds move with it, and those ten versions under 24 hours old were added to `minimumReleaseAgeExclude`). Every API the Cache Components plan uses reads the same in the installed package: `next/cache` (`io`, `cacheLife`), `next/server` (`connection`), `next/root-params` and the whole `dist/server/request/` are byte-identical to rc.4, `experimental.cachedNavigations` still turns on under `cacheComponents` when unset and an explicit `false` is still respected (`dist/server/config.js:1635`), and the route-table symbols and the "Cache Components enabled" banner are unchanged. What changed for this repository: the bundled docs moved from `dist/docs/01-app/...` to `dist/docs/app/...` (already in 16.5.0), so the doc paths cited in `next.config.ts`, `proxy.ts` and `instrumentation.ts` were updated; the sync-I/O prerender error now names `await io()` as the fix; a hidden (Activity) segment that already handled a Server Action redirect now waits until it is shown before remounting; the new `experimental.sequentialTaskScheduling` (for non-Node runtimes) is unset and `experimental.turbopackMinifyBeforeChunking` is gone, neither of which `next.config.ts` sets; and `next build` now refuses to run with `NODE_ENV=development` exported, which no script or CI step here does. `renovate.json` follows `canary` for `next`. The 2026-12-02 bullet above is wrong in one clause: rc.4's runtime and type files were not identical to rc.1 (49 `dist` files differed, among them 10 `.d.ts` files such as `server/config-shared.d.ts`, 13 files were new and 34 docs pages changed, which moved several plan cites); only `server/config.js` differed by nothing but the version string.
- Two pins published while that wave ran, taken on 2026-12-04: `next` 16.6.0-canary.2 -> 16.6.0-canary.3 (the `canary` tag, published 2026-12-04T13:36Z; `@next/env` and the eight `@next/swc-*` builds move with it; outside the version string the runtime and type files change only in the Go SDK and dev-server comments, `server/config*`, `server/request/` and the agent-file generator are identical, every API the Cache Components plan uses reads the same at the same line, and the bundled docs gained the `new URL()` magic comments, the `experimental.lockDistDir` removal row and the "use cache" timeout text that canary.2 already threw), and `motion` 15.0.0-alpha.0 -> 15.0.0 (the stable release, `latest`, published 2026-12-04T13:16Z, with `framer-motion`, `motion-dom` and `motion-utils` 15.0.0; the `motion/react` entry and every name this repository imports keep their names and types, a new `motion/react-sync` entry bundles every feature, `AnimatePresence` now loads the `exit` feature itself and each motion child under it registers with its presence once it has an animation state (it registered at mount), and every `m.<element>` component is now wrapped in `React.memo`, so a parent's re-render with props equal one level deep skips it (components with `layout`, `layoutId` or `drag` always re-render; no call site here mutates a prop object in place); `MotionConfig`, `useReducedMotion` and `useReducedMotionConfig` are byte-identical). Their fourteen versions under 24 hours old were added to `minimumReleaseAgeExclude` and prune dropped the ten canary.2 entries. `renovate.json` no longer follows `canary` for `motion` (that tag still holds 15.0.0-alpha.0, below the pin). Later the same day `motion` moved again, 15.0.0 -> 15.0.1 (`latest`, published 2026-12-04T18:18Z, with `framer-motion` and `motion-dom` 15.0.1; `motion-utils` stays 15.0.0, which they pin exactly): its one change starts a drag from a press made before the lazily loaded `drag` feature arrived (upstream: "`Reorder`: Initial drag event being swallowed before `drag` loads"), which no call site here reaches, since nothing uses `drag` or `Reorder` and `LazyMotion` loads `domAnimation` only; its three versions replaced the three 15.0.0 entries in `minimumReleaseAgeExclude`. The age-gate comment in `pnpm-workspace.yaml` now says a non-strict install appends young versions unasked with one log line, not silently. pnpm 12.27.0 (`next-12`, published 2026-12-04T13:22Z) is not taken yet: its self-switch refuses a pin under 24 hours old (`ERR_PNPM_NO_MATURE_MATCHING_VERSION` for pnpm and its sixteen `@pnpm/exe.*` builds), so `packageManager` stays 12.26.0 until it matures.
- `@apollo/server` 5.5.3 -> 6.0.0-alpha.0 on 2026-12-04 (the `alpha` tag, published 2026-12-04T04:00Z, the newest build on any channel, above 5.5.4 `latest`; ESM only, Node `>=22.18`, peer `graphql` `^17.1.0`). The schema's `@cacheControl` directive declares `scope: CacheControlScope!` and its ten `inheritMaxAge: true` usages say `scope: PUBLIC`, which Apollo Server 6 validates at startup; a new test pins the definition and the `Cache-Control` values, which are unchanged (forum listing `max-age=30, public`, worksheet gallery `max-age=60, public`, per-viewer selections `no-store`). `InternalServerError` passes the underlying error as the standard `cause` instead of graphql 17's deprecated `originalError`, so it keeps its own stack and Apollo Server 6's development stacktrace lists the cause after a `Caused by:` line. `overrides.graphql` is removed: no package in the lockfile has a `graphql` range that excludes 17 any more, and one `graphql` 17.1.0 resolves without it. `@as-integrations/next` 4.1.0 (the newest, peer `^5.0.0`) is allowed through `peerDependencyRules` (`>=6.0.0-alpha.0 <7`) and loads the ESM-only server through `require(esm)`; `renovate.json` follows `alpha` for `@apollo/server`.
- `react` and `react-dom` 19.3.0-canary-f0e50bd4-20261204 -> 19.3.0-canary-1b7f0e29-20261204 on 2026-12-04 (the `canary` tag, published 2026-12-04T16:23Z and 16:24Z; `scheduler` moves with them to 0.28.0-canary-1b7f0e29-20261204). The two upstream commits touch only the React Native renderer and the React Compiler, and the installed `react`, `react-dom` and `scheduler` differ from the previous canary in their version strings alone, so every API this repository uses (`Activity`, `use`, `useEffectEvent`, `useOptimistic`, `useActionState`, `cacheSignal`, the `react-dom/server` prerender entry points) is unchanged and no call site moved; production still renders with Next's vendored React (19.3.0-canary-a1612768-20261130). pnpm stays at 12.26.0: its self-switch refuses 12.27.0 (published 2026-12-04T13:22Z) until it is 24 hours old.
- pnpm's trust check is on from 2026-12-04 (`trustPolicy: no-downgrade` in `pnpm-workspace.yaml`): every install, CI's frozen one included, refuses a locked version or exact pin that carries less trust evidence (provenance, trusted publisher, approver) than an earlier version of its package, the usual signature of a hijacked publish. Two exact versions are exempt under `trustPolicyExclude`, each with its registry evidence beside it: `next-auth@5.0.0-beta.32` (no release since 0.0.0-manual.2824fa11 of 2025-10-26 carries any evidence) and `prisma@8.1.0-dev.12` (the held dev pin; the 8.0 rc line is published with provenance and a trusted publisher, this dev build is not); `trustPolicyExcludePrune` drops an entry once the lockfile no longer records its version. To pass the check, the GraphQL tooling transitives under `@graphql-codegen/cli` and `graphql-config` were re-resolved inside their ranges to builds with provenance: `@graphql-tools/url-loader` 10.0.9 -> 10.0.10 (still inside both parents' `^10.0.x` ranges; it now requires `wrap ^12`), and with it `@graphql-tools/wrap` 11.1.2 -> 12.0.0, `@graphql-tools/delegate` 12.0.2 -> 13.0.0, `@graphql-tools/batch-execute` 10.0.4 -> 11.0.0, `@graphql-tools/executor` 1.5.0 -> 4.1.10, `executor-http` 3.6.2 -> 4.0.0 (with `@graphql-tools/github-loader` 10.0.10 -> 10.0.11, which requires `executor-http ^4.0.0`, and the loaders that pin its `graphql-tag-pluck` exactly, `code-file-loader` 9.1.2 -> 9.1.3 and `git-loader` 9.0.10 -> 9.0.11, so `graphql-tag-pluck` 9.0.10 -> 9.0.11 and `load-files` 8.0.9 -> 8.0.10), `executor-graphql-ws` 3.2.1 -> 4.0.0, `executor-legacy-ws` 2.0.9 -> 2.0.10, `@graphql-tools/utils` 13.2.3, `executor-common` 2.0.0, `@envelop/core` 6.0.1 and `@graphql-hive/signal` 3.0.0 added for them, `isows` 1.0.7 -> 1.0.8 (the older `schema` 10.1.x and `merge` 9.2.x copies are gone), and `graphql-ws` 6.4.2 -> 6.4.3 (required by `executor-graphql-ws` 4.0.0; `@apollo/client`'s optional peer shares it, and no tracked source imports it); the generated GraphQL types are byte-equal after a codegen run; tsx's esbuild now shares vite's 0.28.2 instead of a second 0.28.1. The rest of the `@graphql-tools` family was re-resolved to its in-range newest the same day (all builds of 2026-11-25, each now the `latest` of its package): `apollo-engine-loader` 9.0.9 -> 9.0.10, `graphql-file-loader` 9.1.2 -> 9.1.3, `import` 8.0.9 -> 8.0.10, `json-file-loader` 9.0.9 -> 9.0.10, `load` 9.1.3 -> 9.1.4, `merge` 10.0.9 -> 10.0.10, `relay-operation-optimizer` 8.0.9 -> 8.0.10 (with `@ardatan/relay-compiler` 13.0.3 -> 13.0.4), `schema` 11.0.9 -> 11.0.10 and `utils` 13.2.2 -> 13.2.3 (patch moves only; the generated GraphQL types are byte-equal after a codegen run). The exact `@graphql-tools/schema` alpha-20261126104449 pin of `packages/graphql` keeps its own `merge` and `utils` alpha copies.
- `radix-ui` 1.8.2-rc.1791984254107 -> 1.8.2-rc.1796411593667 on 2026-12-04 (the `next` tag, published 2026-12-04T19:19Z; the 37 `@radix-ui/*` packages that carry the rc number and `@radix-ui/env-check` move with it, and those 39 versions under 24 hours old were added to `minimumReleaseAgeExclude`). Outside the version strings only `@radix-ui/react-dismissable-layer` changes: a modal layer (dialog, alert dialog, dropdown menu, select, modal popover) takes `pointer-events: auto` from its first render, so its content is clickable on the first frame, and a dialog overlay gets a no-op click listener so taps dismiss it on iOS Safari; `radix-ui` and `@radix-ui/env-check` add `typesVersions` for `"moduleResolution": "node"` (this repository resolves with `bundler`). No call site changes. Later the same day `radix-ui` moved again, 1.8.2-rc.1796411593667 -> 1.8.2 (the stable release, `latest`, published 2026-12-04T21:47Z, with 61 `@radix-ui/*` releases; their 62 versions under 24 hours old replaced the 39 rc entries in `minimumReleaseAgeExclude`): every `@radix-ui/*` `dist` and every `radix-ui` ESM file and type declaration are byte-identical to the rc, the CommonJS `radix-ui/dist/*.js` only lose their source-path comments and `dist/internal.js` declares `Primitive` with `const` instead of `var`, and the published `src` uses `.js` extensions in relative imports, so no call site changes. `renovate.json` no longer follows `next` for `radix-ui` (that tag still holds the rc, below the pin).

### Fixed
- The 2D plot (`/plot`, the Data & Regression tab, the Line graph view and worksheet plot cells) draws at the display's current device pixel ratio after a return to the page (Activity): browser zoom or a window dragged to another monitor while you were away is taken up on return, where the plot stayed at the old ratio (blurry after a zoom-in, an oversized backing store after a zoom-out) until the ratio changed again. `Plot2D.activity.test.tsx` checks it under `<Activity>`.
- The install toast on the home page no longer comes back after a client-navigation round trip: it closes when the page is hidden (Activity), so installing the app from the browser's own menu while on another page leaves no stale "Install" offer on your return.
- The Lorenz 3D view (`/chaos` and a worksheet's simulation cell) no longer leaves an "initialization failed" message over the attractor when the view starts on your return (Activity): the message clears once a later start succeeds.
- A running solve or compute no longer holds the visitor on the page: while the solver (`/solver`), the eigen and matrix panels (`/matrix`) or a "Check my work" panel is still loading its math engine, a header link or Back leaves at once and a return shows the panel at once, still busy, then its result once; before, every client navigation waited until the run finished.
- A forum upvote in flight no longer holds the visitor on the page: after a click on a post's or a comment's upvote button (`/forum`, a post), a header link or Back leaves at once while the GraphQL mutation is still running, and the button shows the flipped state and count until the mutation settles, then the confirmed values, or the old ones with the inline failure message; before, every client navigation waited for the mutation.
- The Lorenz 3D view (`/chaos` and a worksheet's simulation cell) shows its idle hint on return when a drag was still held as the page was hidden (Activity), where the "interacting" hint stayed on until the next drag or wheel zoom.
- The statistics page's "copy failed" alert (`/stats`, a statistic's copy button or Copy All) is gone on return after the page was hidden (Activity), so a return no longer shows and announces a failure from an earlier visit; a validation error stays.
- The zero-knowledge page's GPU batch verifier (`/algorithms/zero-knowledge`) finishes a reveal that a hide (Activity) cut off: on return every cell shows the verdict the run already computed and the run reads as done, where the grid stayed part verified and part idle (Pending counting the idle cells) beside a Timing and Speedup panel that showed the run as finished.
- The forum post page's Comment button (`/forum/[id]`) is enabled again on return when the comment was still being sent as the page was hidden (Activity) and finished while it was hidden, where it stayed disabled with a spinner until a reload.
- The new-post form's Publish Post button (`/forum/new`) is enabled again on return when the post was still being sent as the page was hidden (Activity) and finished while it was hidden, so a kept draft can be sent again after a failure and a later visit after a success can publish, where the button stayed disabled with a spinner.
- A comment's Reply and Delete buttons on the forum post page are enabled again on return when the reply or delete finished while the page was hidden (Activity). The four forum mutations that show a busy flag (comment, reply, delete, publish) take it from a shared hook, `usePendingMutation` (`lib/hooks/use-pending-mutation.ts`), which counts the calls in flight in its own state, because Apollo's `useMutation` drops a result that settles while the page is hidden and leaves its `loading` true.
- The profile page's Edit Profile dialog (`/profile`) opens with its fields, Cancel and Save enabled on return when a save finished while the page was hidden (Activity), where it stayed disabled with Save showing "Saving..." and refused to close until a reload; the profile save takes its busy flag from `usePendingMutation` too.
- Dropdown menus, select lists, tooltips and dialogs built on the shared `components/ui` wrappers close when the page is hidden (Activity) if the caller leaves their open state to the wrapper, so a return no longer shows an overlay the visitor left open; a caller that passes `open` keeps its state, and the hide calls none of its `onOpenChange`.
- The plot page's export menu (`/plot`) and the surface editor's Preset Shapes, Color Map and Space Theme menus are closed on return after the page was hidden (Activity) with one of them open.
- The number theory page's Sieve of Eratosthenes (`/problems/number-theory`) stops stepping when the page is hidden (Activity) during Play: a GPU step still reading back at that moment is dropped and schedules no next step, so the sieve no longer runs on a released GPU device while hidden or advances on its own after a return.
- The number theory page's Sieve of Eratosthenes (`/problems/number-theory`) falls back cleanly when its WebGPU setup fails part way: a grid buffer that cannot be created leaves the number grid on Canvas 2D with no unhandled promise rejection, a compute setup that fails leaves the sieve stepping on the CPU, and either setup destroys the GPU device it had already requested instead of leaving it held; the Fibonacci and Collatz charts fall back to Canvas 2D the same way and free their GPU device. A grid or chart setup that finishes after a hide (Activity) or a limit change destroys its device and buffers instead of dropping them still held.
- The Sieve of Eratosthenes keeps its progress across a return to the number theory page (Activity): the grid, the step count, the primes found and the elapsed time stay where the hide left them, shown paused with a Resume button, where they used to reset to the empty grid; changing the limit still resets the sieve.
- The Sieve of Eratosthenes starts one step per Play, Step or step delay: the next step starts from the step's own callback instead of from inside a state updater, so in development (Strict Mode, which calls an updater twice) Play no longer starts two steps and two step timers at once.
- The Sieve of Eratosthenes stops when Pause or Reset is pressed while a GPU step is still reading back: that step is dropped and schedules no next step, so the sieve no longer keeps stepping behind a Resume button or writes a stale step over the reset grid.
- The problem browser (`/problems`) applies a search typed within 300 ms of a navigation or other hide: the list and the Clear all control match the search box on return, where the pending debounce was dropped before.
- The sign-in page (`/auth/signin`) drops the "redirect timed out" and "redirect failed" alert and the provider spinner when the page is hidden (Activity), and ignores the failure of a sign-in attempt that a hide abandoned, so a later visit starts without a stale alert or disabled buttons.
- The formulas page (`/formulas`) drops a card's "Copied" overlay when the page is hidden (Activity) within 2 s of a copy, so a return shows the formula instead of an overlay that never clears.
- The problem page's share button (`/problems/[id]`) drops its "link copied" and "link could not be copied" status when the page is hidden (Activity), so a return shows no result from an earlier visit.
- The shared calculation page (`/share/[code]`) drops the "Copied" state of its copy-link button when the page is hidden (Activity) within 2.5 s of a copy, so a return shows "Copy link" again.
- The WebGPU heatmap (`/pde` and the worksheet simulation cell) checks for WebGPU once per instance: on a browser where the WebGPU start failed or a lost device used up its recoveries, returning to the page (Activity) keeps the WebGL fallback with its FPS reading and hover state, instead of swapping to an empty WebGPU canvas, logging the failed start again and mounting a fresh fallback.
- The WebGL heatmap releases its vertex buffer with its texture, vertex array and program when it is hidden (Activity) or unmounted, and rebuilds all four on the next show.
- The Taylor series visualizer (`/symbolic/taylor`) keeps the term the user stepped to when the page is hidden (Activity) and shown again: a return with the same preset, center and term count skips the recompute, so the badge, the plot and a running playback stay where they were instead of jumping back to term 1 after a "Computing..." flash; a changed input still resets to term 1, and moving an input away and back while a computation is still running ends with a fresh computation instead of a lingering "Computing...".
- The symbolic calculator (`/symbolic`) and the equation solver (`/solver`) finish a computation the visitor started when the page is hidden (Activity) before the math engine answers: the run keeps going while hidden, so the return shows its result without another click, and the Calculate or Show Steps button reads "Calculating..." or "Computing…" only while that run is live (a hide used to drop the run, leaving neither a result nor a spinner). A run that settled before the hide is not run again.
- The eigenvalue calculator on the matrix page (`/matrix`) finishes a compute the visitor started when the page is hidden (Activity) before the math engine loads: the compute keeps going while hidden, so the return shows the eigenvalues without another click, and Compute Eigenvalues stays busy only while that compute is live (a hide used to drop it, leaving neither a result nor a spinner). Editing the matrix, changing its size or picking a preset still drops a compute in flight.
- The matrix calculator (`/matrix`) finishes an operation the visitor started when the page is hidden (Activity) before the math engine loads: the operation keeps going while hidden, so the return shows its result without another click (a hide used to drop it). Changing either matrix still drops an operation in flight.
- The symbolic calculator drops the green "copied" check on the final answer when the page is hidden (Activity) within 2 s of a copy, so a return shows the copy icon instead of a check that never clears.
- The complex number calculator (`/complex`) drops a result row's "copied" check and highlight, and the "copy failed" alert, when the page is hidden (Activity), so neither is still shown on return.
- The equation solver (`/solver`) drops the "copied" check mark on the final answer when the page is hidden (Activity) within 2 s of a copy, so a return no longer shows it for good.
- The statistics calculator (`/stats`) drops every statistic card's "copied" mark when the page is hidden (Activity) within 2 s of a copy, so a return no longer shows marks that never clear.
- The zero-knowledge page's GPU batch verifier (`/algorithms/zero-knowledge`) builds its rounds once, on the first mount: returning to the page (Activity) keeps the rounds, the verified and failed cells, the timing and the selected cell instead of replacing them with fresh idle rounds. A run the hide cut off before its verdicts ends in the idle phase with its unrevealed cells idle, so Run and New Rounds are enabled on return.
- The algorithm pages' share status ("Link copied" or "copy failed") is cleared when the page is hidden (Activity), so it no longer reappears, and is announced again, for another 4 s on return.
- The PageRank explorer (`/algorithms/pagerank`) keeps its finished Convergence chart when the page is hidden (Activity) and shown again; it recomputes on show only to end an animation the hide cut off, which then shows the final ranks.
- The ODE solver page (`/solver/ode`) solves its initial condition once, on the first mount, not again on every show (Activity): returning to the page no longer appends a duplicate trajectory in the next palette color, brings back a cleared plot's CSV export or widens the view.
- The graph algorithms page (`/graphs-full`) closes its node context menu when the page is hidden (Activity), so returning to the page no longer shows a stale "Delete node" menu open at its old position with its document listeners attached.
- The chaos page recovers from a hide (Activity) during the bifurcation sweep: the hide stops the sweep and returns it to idle, so on return Regenerate is enabled instead of reading "Computing…" for good, and Regenerate or opening the Bifurcation tab again starts a new sweep. The Lorenz and logistic simulations run on the first mount only, not again from the unapplied slider values on every show.
- The bifurcation diagram keeps its finished sweep when the page is hidden (Activity) and shown again: a show whose map and inputs match the last finished sweep starts no GPU or CPU run, so the "Computing" overlay and badge no longer flash on return. A hide closes the Presets list, drops the hover tooltip and ends a drag.
- A Regenerate on the chaos page answers the Bifurcation tab's request: after a hide stopped the first sweep and Regenerate finished a new one, switching to another tab and back no longer runs the 75,000-point sweep again (the button no longer flashes "Computing" over identical data).
- The bifurcation diagram draws the newest dataset: a Regenerate on the chaos page replaces the diagram's own GPU or CPU sweep with the 500 r-values the button names, where the diagram used to keep its first sweep and ignore every Regenerate; the diagram's own sweep still replaces the dataset it finished over, and neither runs a second sweep for one request. A Regenerate after the user picked another map or a zoom preset also switches the controls, the axes, the title and the canvas label back to the logistic map the page swept and resets the GPU badge to ready, where they used to name the chosen map (and the badge its GPU time) over the logistic data; picking that map again sweeps it again. Every Regenerate also returns the zoom and pan to the full view.
- A Regenerate that lands while the bifurcation diagram's own sweep of the logistic map over r 2.5 to 4 from x0 0.5 (the inputs the page sweeps) is still running stays on the canvas: the sweep that finishes afterwards is dropped, so the diagram keeps the page's 500 r-values and the GPU badge stays at ready, where the late sweep used to replace them with its own points and GPU time.
- The PDE page keeps its finished solve when it is hidden (Activity) and shown again: a show whose equation, initial condition, grid, steps and coefficients match the last finished solve starts no new worker, so the frames and the scrubbed step survive the return instead of re-solving from step 0.
- The 3D PDE view keeps the camera the user orbited, zoomed or panned to when the page is hidden (Activity) and shown again: the hide saves the camera position and orbit target, and the rebuilt scene restores them while the grid size is unchanged.
- The locale error page's "Try again" button calls Next's `retry()` (it refreshes the route and re-renders the boundary's children) instead of `reset()`, which re-rendered the failed server payload already on the client and showed the same error until a reload.
- The web `build` outputs include `public/sw.js`, `sw.js.map` and `swe-worker*` and leave out `.next/cache` and `.next/dev`, so a turbo cache hit restores the service worker (it returned 404 before); `build/**` (nothing writes it) is gone.
- `/sitemap.xml`, `/robots.txt`, `/apple-touch-icon.png`, `/favicon-16.png`, `/favicon-32.png` and `/favicons/*` are served as files again: the `proxy.ts` matcher did not exclude them, so the production server answered with a 307 to a locale HTML page (`/en/sitemap.xml`) and search engines got no sitemap or robots file. The exclusions are exact (anchored with `$`, dots matched literally as `[.]`), so `/robots-guide` or `/sitemaps` still go through the proxy. The directory exclusions (`api`, `_next/static`, `_next/image`, `favicons`, `icons`, `wasm`) are whole path segments, so `/apiary` or `/icons-of-math` go through it too, and the root files `sw.js`, `sw.js.map`, `swe-worker*` and the `icon*` images are exact names; `proxy.test.ts` pins both sides and checks every file under `apps/web/public`.
- Degree-mode `sin`, `cos`, `tan`, `sec`, `csc` and `cot` keep the low bits of the angle: the evaluator reduced with `((x % 360) + 360) % 360` (and `cos(x)` as `sin(x + 90)`), which rounded away the low bits of a small angle or of one beside a multiple of 90, so `tan(-3.767544822767373e-8)` was 1e-6 relative off and `csc(1.807310292497282e-8)` read 3170227595.19 instead of 3170223715.92. It now reduces by quadrant without adding a constant (`x % 360`, the nearest multiple of 90, an exact leftover of at most 45 degrees); `sin` and `cos` are within 4 ulp of the true value on the tested grid, the exact quadrant values (0, 1, -1, `tan(90)` = Infinity) are unchanged, and `src/parser/evaluator-degrees.test.ts` checks them against mathjs BigNumber.
- `solver-panel.test.tsx` "never shows the previous receipt after a new solve" looks the "Show Steps" button up with `findByRole` (it retries) instead of `getByRole`, so the test waits for the button to read "Show Steps" again after the first solve.
- `bellmanFord` on the graphs-full page ends at the first pass that improves nothing instead of always making V-1 passes over every edge. The 2,000-node case of `graph-algorithms.test.ts` (it timed out once at 11077 ms in five whole-web coverage runs) now takes 28 to 29 ms plain and 40 to 49 ms under coverage, where it took 2.3 to 2.8 s and 4.6 to 4.9 s; the results are unchanged, and a new test pins the pass count.
- The solver panel no longer shows a solution beside a disabled "Computing…" button: `handleSolve` runs outside any transition and takes its busy flag from `usePendingTask`, so the result and the end of "Computing…" commit together.
- Seven more owners reset their dialogs and messages when a page is hidden (Activity) and the visitor comes back: the worksheets list closes its delete confirmation and drops a failed delete's message, the calculator's share popover closes and drops its copy status, a forum post drops a failed comment's message while the typed comment survives, a forum comment drops a failed reply's or delete's message and closes its inline delete confirmation while a typed reply survives, the forum upvote button drops a failed upvote's message, the new-post form drops a failed publish's message while the typed draft survives, and the settings page closes its clear-history confirmation (now a controlled dialog). Each owner resets the state in a `useLayoutEffect` cleanup, and each has a `*.activity.test.tsx` case under `<Activity>`.
- The new-post form starts empty after a publish: it clears the title, content, tags and any error before it opens the new post, so Back to `/forum/new` (the page stays mounted under Activity) no longer offers the published post for a duplicate publish. `post-form.activity.test.tsx` covers it.
- The worksheet page dismisses the load or save failure on screen when the page is hidden (Activity): after a return neither the re-run load nor the next save brings back the old alert, and in a production build a failure that arrives while the page is hidden shows on return.
- The learn page's bookmark toggle and the problem solver dismiss the result on screen when the page is hidden (Activity), by result identity, as the worksheet page does: after a return, a toggle in flight no longer shows the old error and a resubmit in flight no longer shows the old verdict, score or error beside "Checking"; the new result shows when it settles, and in a production build a result that arrives while the page is hidden shows on return (a failed toggle there used to revert the bookmark without a word).
- The problem solver clears its hint-failure alert when the page is hidden (Activity) and shown again, by result identity, as it does a submit result: a hint failure that was on screen before the hide does not come back, and in a production build one that settles while the page is hidden shows on return, once (it used to be dropped, leaving the hint card with no hint and no word why). A submit stops the clock, and a return after a graded submit restarts it from 0 (a submit still being checked when the page is hidden keeps its stopped time), so a resubmit after such a return reports only the time since the return; an unsubmitted attempt keeps its time, paused while hidden, because its draft answer and revealed hints stay.
- The profile's edit dialog and avatar picker start their draft and their error again when they open, not when they close: a save that settles after the page was hidden (Activity) mid-save now shows the saved name at the next opening, so a later save no longer sends the old name back, and a failed avatar pick's error never shows in the next opening.
- The profile's edit dialog stays open when the owner reopens it after a return (Activity): a save that settled while the page was hidden no longer closes the next opening 800 ms later, because each opening clears the close timer an earlier save started.
- The profile's edit dialog shows a save that failed while the page was hidden (Activity) on return, once: it reopens with the typed draft and the save's error, where the failure used to be dropped with the dialog closed, so the owner could believe the save had worked, and the next opening threw the draft away.
- The Line on the home page runs its input again when the page is shown after a hide (Activity) that cut a run or a pending debounce short: it settles with its views, where it used to stay on "Checking" (or pending) until the input changed. A run that settled before the hide is not run again, a cleared Line starts no run on return, and the example runs again only when a hide cut it short.
- Problem templates no longer fail for some seeds: after 100 random draws, a constrained integer parameter scans its whole range from a seeded offset (seed `#6{d^,tn%?` of `polynomial-factorization` now generates).
- The sign-in page's "continue without signing in" link stays in the page's own locale: `guestHref` swaps a locale prefix that the callback carries for the page's locale and gives an unprefixed callback that locale (a `/de/forum/123` callback on `/fr/auth/signin` links to `/fr/forum/123`, with its query and hash), so the link no longer soft-navigates across the `[locale]` root param (spec 6.4, ruling 167). It returns a path only, whatever origin the callback names.
- Worksheet collaboration keeps running after the share dialog closes: the transport (the BroadcastChannel, the SSE subscription or its polling fallback, the heartbeat) lives with the collab bar instead of inside the dialog, so the host's cell edits after Close and those of a tab that joined through `?collab=` are broadcast, and a joiner's Disconnect closes its own channel and heartbeat. The transport is an effect of the live session: it closes when the worksheet page is hidden (Activity) and opens again when the page is shown, announcing the tab with a `join` marked `rejoin`, so peers that pruned it see it again and every peer answers with a `welcome` snapshot that carries the edits sent while it was hidden; a session ended while the page was hidden stays ended. A collab bar rendered fresh mid-session (a route evicted from Activity) re-attaches with the role its tab held, so a host keeps welcoming new joiners, and announces itself as a rejoin, so it adopts the edits sent while its route was evicted. `collab-bar.activity.test.tsx` checks both with real BroadcastChannels.
- The knowledge explorer on a learn topic page scrolls to a deep-linked card once per hash: the scroll target clears after the scroll, so a return to the page (Activity) no longer scrolls back to the old card.
- The knowledge explorer opens a deep-linked card once per hash: a return to the page (Activity) whose URL still carries the same `#id`, as browser Back does, keeps the search, the topic and difficulty filters and the expanded card chosen since, where it used to reset them and open the old card again; a different hash on return, or a hashchange while the page is visible, still opens its card. `knowledge-explorer.activity.test.tsx` checks under `<Activity>` that the same hash keeps the search and that a different hash opens its card; `knowledge-explorer.test.tsx` checks a hashchange while the page is visible.
- The knowledge explorer counts a hash as applied only once its card opened: a deep link whose `#id` is not in the definitions list yet opens its card, filters reset and scrolled to, when a list that holds it arrives, where the hash had already counted as applied and the card stayed closed. `knowledge-explorer.activity.test.tsx` rerenders with a later list and checks the card opens.
- The knowledge explorer opens the card of an earlier hash after a hash that opened nothing: at `#integral`, a related link to an id this topic does not list (`#vector-space`) fires a hashchange that opens no card, and a later return (Activity) to `#integral` opens its card, filters reset, where the explorer skipped it as already applied and left the search and filters as they were, so its card stayed filtered out. `knowledge-explorer.activity.test.tsx` checks this under `<Activity>`, and checks under `<Activity>` that a hash whose id is not listed stays pending across a hide and a show until a list that holds it arrives.
- The Lorenz 3D scene on the chaos page keeps its space skybox when it is rebuilt: a return to the page (Activity) or a new trajectory builds the scene with the skybox while the "space" box is checked, where it used to come back as the plain fogged background with the box still checked; a show no longer puts a stray cube map on the discarded scene.
- The Lorenz 3D scene keeps the camera view across a return to the chaos page (Activity): the orbit and zoom the user left are restored on the rebuilt scene, where they used to snap back to the default view; a new trajectory still starts from the default view. `lorenz-3d-renderer.activity.test.tsx` checks the skybox and the view under `<Activity>`.
- The calculator's Export menu drops a failed export's "export failed" alert when the home page is hidden (Activity), so a return no longer shows it, or announces it again, for an export the visit never tried.
- The matrix calculator (`/matrix`) drops the result's green "copied" check and a "Failed to copy to clipboard" banner when the page is hidden (Activity), so a return shows the copy icon and no stale banner; an operation's own error stays.
- The matrix calculator's Preset and result menus and the calculator's Export menu close when the page is hidden (Activity), so a menu left open by browser Back is no longer open again, blocking the page, on return.
- The 2D plot (`/plot`, and the Line's graph view) draws again after a return to the page (Activity): the renderer built on show is sized to the canvas and draws the curve, and pan, zoom and annotation clicks bind to the canvas it draws into, where the curve area used to stay empty until the user panned, zoomed or edited a function and a PNG export failed with "nothing rendered yet"; the "Initializing" overlay does not come back on a return. `Plot2D.activity.test.tsx` checks the sizing, the drawing and the annotation click under `<Activity>`.
- The plot page's Export toolbar drops a failed export's message (such as "No data points to export") when the page is hidden (Activity), so a return no longer shows it, or announces it again, for an export the visit never tried.
- The plot page's 2D Export toolbars (`/plot`) never hold a renderer a hide disposed: `Plot2D` hands its `onRendererReady` callback null when its cleanup disposes the renderer, so after a return the PNG export stays disabled until the renderer built on show is ready, where it used to stay enabled and export through the disposed renderer while a slow (WebGPU) start was still running. `Plot2D.activity.test.tsx` checks it under `<Activity>`.
- The 2D plot's R key (`/plot`, the Data & Regression tab and worksheet plot cells) resets to the view the plot opened with after a return to the page (Activity), as the "R to reset" hint says: the pan and zoom kept across the hide stay on screen, and the next pan or zoom continues from them, where R used to reset to the view the user had panned to before leaving. `Plot2D.activity.test.tsx` checks it under `<Activity>`.
- The 3D surface (`/plot`, 3D Surface tab) keeps the camera the user orbited, zoomed or panned to across a return to the page (Activity): the hide saves the camera position and orbit target, and the renderer built on show restores them, where the view used to snap back to the default. `Plot3D.activity.test.tsx` checks it under `<Activity>`.
- The 3D surface editor keeps its HDR environment and SSAO across a return to the page (Activity): the renderer built on show gets every effect whose button reads On, with the chosen space theme and cubemap size, where the surface used to come back plain beside buttons still reading On, so the first click turned the effect "Off" and only a second click brought it back. `SurfaceEditor3D.activity.test.tsx` checks it under `<Activity>`.
- The 3D surface (`/plot`, 3D Surface tab) fits its card again after a return to the page (Activity) when the window was resized, a tablet rotated or devtools docked while the page was hidden: the renderer built on show is sized to the container size reported while it was starting, where the canvas used to keep its old pixel size (clipped by the card, or leaving a gap) until the container was resized again. `Plot3D.activity.test.tsx` checks it under `<Activity>`.
- The 3D surface editor never holds a renderer a hide disposed: `Plot3D` hands its `onRendererReady` callback null when its cleanup disposes the renderer, so an HDR, SSAO, space theme or cubemap size click made after a return while the new renderer is still starting reaches no disposed renderer, and the renderer built on show gets the effect once it is ready. `Plot3D.activity.test.tsx` and `SurfaceEditor3D.activity.test.tsx` check it under `<Activity>`.
- The worksheet's Publish button applies each publish result once: a return to `/worksheet` (Activity) after a Reset, an import or a peer snapshot no longer writes the old result back, so a private worksheet keeps reading "Publish" (not "Published") in the toolbar and in the stored worksheet.
- The worksheet toolbar drops its inline "Confirm Reset" prompt and an "import failed" alert when the page is hidden (Activity), so a return no longer finds the destructive Confirm Reset armed or an alert for an import the visit never tried. `worksheet-editor.activity.test.tsx` checks both under `<Activity>`.
- The worksheet's mobile add-cell menu closes when the page is hidden (Activity), so a return no longer finds the four add-cell pills open over the cells.
- The graph algorithms page (`/graphs-full`) drops its node context menu from the DOM while the page is hidden (Activity), so a return no longer shows the closed menu fading out at its old position for 120 ms with its document listeners attached. `page.activity-motion.test.tsx` checks it with the real Motion library under `<Activity>`.
- The worksheet's mobile add-cell pills leave the DOM while the page is hidden (Activity), so a return no longer shows the four closed pills springing out over the cells. `worksheet-editor.activity-motion.test.tsx` checks it with the real Motion library under `<Activity>`.
- The bifurcation diagram (`/chaos`) drops its preset list and its hover tooltip from the DOM while the page is hidden (Activity), so a return no longer shows the closed list or the stale tooltip fading out. `bifurcation-diagram-renderer.activity-motion.test.tsx` checks both with the real Motion library under `<Activity>`.
- An element a hide closes is gone, not fading out, when the page is shown again (Activity): the formula card's "Copied!" overlay (`/formulas`), the calculator's keyboard-shortcuts onboarding tip, and the copied check on the "Copy final answer" buttons of the solver and symbolic panels. The new `useHidePresenceKey` hook (`lib/hooks/use-hide-presence-key.ts`) remounts each of these `AnimatePresence` blocks on hide, as it does for the worksheet's add-cell pills, the bifurcation diagram's overlays and the `/graphs-full` context menu. A real-Motion `*.activity-motion.test.tsx` beside each component checks it under `<Activity>`.
- The meta-learning playground (`/algorithms/meta-learning`) sizes its task adaptation canvas to its card from the first visit: the canvas wrapper's ResizeObserver starts when a task is selected and stops on Reset or a hide (Activity), where it used to start only on a return to the page, so the canvas drew at a fixed 600 by 320 until then. `MetaLearningPlayground.activity.test.tsx` checks under `<Activity>` that the observers and the training interval are released on hide and acquired again once on show, and that the selected task, the zoom, the hyperparameters, the outer steps taken and a running training survive the return.
- The problem list (`/problems`) no longer fades out a stale page on return when a search typed just before leaving is applied by the hide (Activity): the hide that applies the search remounts the list's `AnimatePresence`, so the page the applied query replaced is gone while the page is hidden and the first page of matches shows on return; a plain return keeps the list, so the grid and its cards do not play their entrance again. `problem-browser.activity-motion.test.tsx` checks it with the real Motion library under `<Activity>`; `share-button.activity-motion.test.tsx` and `profile-overview.activity-motion.test.tsx` check that the share popover and the edit dialog's save error, whose `AnimatePresence` sits inside Radix content, are gone right after the show.
- The transformer page's attention flow diagram (`/algorithms/transformers`) keeps the size of its panel across a return to the page (Activity): a flow frame drawn while the hidden page has no layout box is skipped, and the draw sizes only the canvas bitmap, never its CSS box, so the diagram no longer comes back pinned at 600 by 320 pixels (clipped on a phone, short of the panel on a desktop). `TransformerVisualizer.activity.test.tsx` checks it under `<Activity>`.

### Removed
- `.github/dependabot.yml` (Renovate is the one update bot).
- The root `.env.example`: `apps/web/.env.example` is the web template, and the Workers declare their variables in `wrangler.jsonc`. The 21 names only the root template had are read by no web code.
- The test mock re-exports (`createMockWASM`, `MockHighPrecisionNumber`, `MockMPFRModule`, `MockWASMManager`) left the `@nextcalc/math-engine/wasm` entry point; `src/wasm/mock.ts` stays beside `mock.test.ts`, and its two `console.debug` calls are gone.
- `@vitest/ui` from apps/web (no script used it).
- `dotenv` from `@nextcalc/database` (Node's `parseEnv` replaces it) and `apps/web/scripts/load-env.ts`.
- The unused standalone-server code in `@nextcalc/graphql`: the default `GET` / `POST` exports (with `stubAuth` and `getDefaultHandler`) and the `httpServer` parameter of `createApolloServer()` with its `ApolloServerPluginDrainHttpServer` entry. The library is only consumed in-process through `createHandler({ auth })`.
- `packages/plot-engine/src/utils/dash.polyline.test.ts`: it repeated `dash.test.ts` case for case (plot-engine is 32 files / 641 tests).
- The four reference-data Route Handlers that 1.5.0 cached with `use cache` (`/api/algorithms`, `/api/algorithms/[slug]`, `/api/knowledge/topics` and `/api/knowledge/topics/[slug]`: `apps/web/app/api/algorithms/route.ts`, `algorithms/[slug]/route.ts`, `knowledge/topics/route.ts` and `knowledge/topics/[slug]/route.ts`), deleted on 2026-11-16 in `2885865`.

## [1.5.2] - 2026-07-11

> Follow-up to v1.5.1: forum SSR finally delivers real content, the admin profile renders its Architect tier, and the forum background got a genuine visual upgrade.

### Fixed
- **Forum post SSR streamed "Post not found"** (pre-existing, activated by the June Apollo migration) — during streaming SSR the app fetched its own GraphQL over HTTP via the deployment-specific `VERCEL_URL`, which sits behind Vercel Deployment Protection and returns a 401 challenge; `errorPolicy: 'all'` turned that into a null post. SSR (and the RSC client, same defect class) now execute GraphQL **in-process** via `SchemaLink` over the API package's executable schema — no self-fetch, no origin sensitivity, verified streamed HTML contains the post title, body, and comments under both webpack prod and Turbopack dev (client bundles proven free of server code via the package.json `imports` browser condition). `generateMetadata` now reads the post directly (no view double-count) and a double `| NextCalc Pro` title suffix was fixed.
- **Admin profile displayed Level 1** — the production account had never actually been promoted (`role` was `USER`; the only "admins" were seed fixtures that never ran in prod), so the v1.5.1 picker gate and the L101 tier could not apply. Added an idempotent `db:promote-admin` script (run: the owner is now the sole ADMIN), and the profile now derives its display tier from role — ADMIN renders as Level 101 Architect across the hero badge, tier text, stats tile, and fallback icon, without faking XP or granting anything to non-admins.
- **Sign-in "Continue without signing in" linked to `/en/en/...`** — the locale-aware Link double-prefixed the already-localized callbackUrl; switched to the plain Next link.

### Changed
- **Forum background rebuilt** — the "grain" was a bug: the SVG noise tile had no `background-size`, so a 256px texture stretched across the whole viewport as blotches; it now tiles correctly (soft-light, half opacity in dark). The color shift is now an aurora system: three gradient blobs drifting on 40/60/90s periods with hue animated inside the OKLCH color channel via typed `@property` custom properties (perceptually uniform), compositor-only motion, `prefers-reduced-motion` respected — and the component no longer needs Framer Motion or client-side JS at all.
- ROADMAP: the Competitive Feature Roadmap placeholder is now the real ranked backlog from the July 2026 analysis vs Desmos / Wolfram Alpha / GeoGebra / Symbolab.

## [1.5.1] - 2026-07-10

> Hotfix for 8 user-reported production issues found hours after v1.5.0 went live. Root-caused systematically: only one was a v1.5.0 code regression — the rest were pre-existing defects that the release unmasked or that had never been visible.

### Fixed
- **All avatars broken (v1.5.0 regression + two pre-existing defects it unmasked)** — the sweep deleted `public/icons/levels/` as "dead code," but the 103 SVGs are referenced by production `User.image` database rows, which no code-grep can see; restored, with a README warning in the directory. Compounding: the OAuth sign-in sync force-overwrote the curated same-origin avatar with the provider photo (now guarded — same-origin avatars survive sign-ins), and the CSP `img-src 'self'` had silently blocked external provider photos since v1.0.0 (Google/GitHub avatar hosts allow-listed). Forum/comment avatars also gained the `onError`→initials fallback the profile hero already had.
- **Comment upvotes never worked** (pre-existing since February) — the `Upvote` model declared two conflicting foreign keys on the same polymorphic `targetId` column, so every comment upvote threw an FK violation (logged in prod since March 3); the polymorphic relations are removed (integrity enforced by the resolver's existence check, deletes are soft). The button UI also swallowed both errors and successes — the optimistic flip now lives inside an async transition, confirmed counts write back to the Apollo cache, and failures surface inline.
- **Posting a comment collapsed the thread to a skeleton until reload** (PR #63 regression) — `refetch()` on a `useSuspenseQuery` outside a transition re-suspends the whole tree; both refetch sites now run in `startTransition`. Also fixed the latent SSR failure PR #63 activated: the Apollo `HttpLink` used a relative `/api/graphql` URI that Node fetch can't parse during streaming SSR — server-side requests now build an absolute origin.
- **Lorenz attractor particles rendered nothing** (pre-existing; broken by the three.js r184+ WebGPU behavior change) — `storageBuffer.toAttribute()` no longer feeds per-vertex data to a non-instanced points draw; the vertex stage now reads the buffer directly via `element(vertexIndex)`. Also unified the axis convention (math z is now THREE's y-up for trail, particles, cage, and floor — the attractor stands upright in its cage) and centered the orbit target. Verified behaviorally: 50K-particle swarm renders and flows along the trajectory.
- **ODE solver never rescaled its view** (pre-existing) — solutions leaving the preset window were silently clipped (a bell curve or steep parabola was invisible); solve now auto-fits the domain to the finite trajectory range with 10% padding, behind an "Auto-fit view" toggle (default on) that respects manual domain edits.
- **PDE 3D colormap was a no-op in the default view** (pre-existing) — isosurface mode hardcoded its material color and ignored the colormap prop; the selected map now drives the surface tint in every render mode.

### Added
- **Admin-only avatar icon picker** — the profile owner (role `ADMIN`) can set any of the 103 level icons as their avatar; enforced server-side (session + role check + whitelist validation), invisible to everyone else.

## [1.5.0] - 2026-07-10

> Evergreen sweep 2026-07 (PR #74): every dependency pushed to its absolute-newest published version in any channel, every-package idiom audit + fixes, dead-code purge (net −9k lines), docs overhaul, and a competitive accuracy benchmark locked in as a regression suite — shipped through a pre-merge adversarial review pass whose confirmed findings (including two criticals) are all fixed below.

### Dependencies (headline bumps)
- **TypeScript 7.1.0-dev nightly (native Go compiler) is now the typecheck gate for 8 of 10 packages** — full-workspace typecheck dropped from ~6 min to ~22 s. `apps/web` and `packages/plot-engine` stay on tsc 6.0.3 (upstream blockers: Next's build checker + graphql-codegen need the TS JS API shipping in 7.1; three.js TSL node-union types hang typescript-go). `@typescript/native-preview`, the tsgo advisory CI job, and all `typecheck:fast` scripts removed — the gate itself is native now.
- **pnpm 11.0.0-alpha.11 → 11.11.0 GA** — supply-chain defaults on (`minimumReleaseAge` with recorded exclusions for <24 h pins), `.npmrc` deleted (alpha-era settings superseded), CI resolves pnpm from `packageManager`.
- next 16.3.0-canary.81, react/react-dom 19.3.0-canary (2026-07-08), graphql 17.0.2, @cloudflare/workers-types **v5**, vitest 5.0.0-beta.6, hono 4.12.28 (security fixes: SSR context leak, XSS, CORS bypass), immer 11.1.11 (prototype-pollution fix), radix-ui 1.6.3-rc, zod 4.5.0-canary, @apollo/client 4.3.0-alpha.2, prisma 7.9.0-dev.19, wrangler 4.110.0, turbo 2.10.5-canary.4, @sentry/nextjs 10.64.0, playwright 1.62.0-alpha, plus ~35 more. All remaining `^` ranges pinned exact.

### Added
- **React Compiler enabled** (`reactCompiler: true`, stable top-level option in Next 16.3) — automatic memoization at build time across the whole web app.
- **GraphQL fragment masking + `useFragment`** — the upstream blocker (client-preset "spread.directives is not iterable" under graphql 17) was fixed in client-preset 6.1.0; `UserSummary`/`PublicUserSummary` fragments now replace 10+ duplicated selection sets, with masked fragment types flowing to child components.
- **`Complex.pow` supports arbitrary real and complex exponents** (principal branch, `z^w = exp(w·Log z)`) — `i^i` now evaluates to `e^(−π/2)`; integer fast path unchanged.
- **Compound unit expressions** in the math engine — `findUnit`/`createQuantity` now parse `km/h`, `m/s^2`, `kg*m/s^2` etc., composing dimensions and linear conversion factors.
- **Competitive accuracy regression suite** — 16 ground-truth problems (hand-verified during the July 2026 competitive analysis vs Wolfram Alpha/Symbolab/GeoGebra), including edge cases where commercial solvers disagree; the engine passes 17/17 checks in ~6 ms total.
- **Real cross-instance GraphQL subscriptions** — Redis Streams events are now actually consumed (instance-tagged XADD + polling XRANGE merged into the local PubSub iterator); previously published events were never read, so multi-instance SSE delivery silently didn't exist. The poller is a self-scheduling loop (a slow round-trip can never overlap the next tick and double-deliver) with its cursor anchored to the stream's own tip ID rather than the local clock, and payloads round-trip through the Upstash client's own serializer — a pre-merge adversarial review caught the initial implementation double-parsing payloads (dropping every cross-instance event) with test mocks that encoded the wrong client contract.
- **Schema-parity regression test** — the executable schema (gql template in `schema.ts`) and the codegen source (`schema.graphql`) are two hand-maintained copies that had already drifted (`Worksheet.version` existed only in one); a new test asserts bidirectional type/field/argument/directive parity so the drift class is dead.
- **`WorksheetShare.worksheet` resolver + `worksheetById` DataLoader** — nested share queries previously crashed with a non-nullable field error.
- **N+1 elimination** — new batched DataLoaders (`worksheetsByUserId`, `foldersByUserId`, `forumPostsByUserId`, `commentsByPostId`); 16 loaders total.
- **Real Apollo cache control** — the no-op response-caching plugin replaced with `ApolloServerPluginCacheControl` + per-resolver hints on public listings, plus `@cacheControl(inheritMaxAge: true)` on the composite types those roots reach (without it, unhinted child fields forced every policy to maxAge 0 and the hints were inert). Viewer-specific `ForumPost.hasUpvoted` is explicitly `@cacheControl(maxAge: 0, scope: PRIVATE)`; user-scoped types stay unannotated so selecting them keeps responses uncacheable. `updateWorksheet` now increments `Worksheet.version` per the schema contract.
- **Worksheet `version` exposed in the GraphQL schema** — the SSE collab subscription had been selecting a field that didn't exist, failing schema validation at runtime and silently degrading to polling; caught by migrating the raw query strings to codegen-typed documents.

### Fixed
- **CAS polynomial division returned reversed quotients and could hang forever** (pre-existing, exposed while shipping this sweep): `dividePolynomials` built ascending coefficients and then `.reverse()`d them into the wrong convention, and a zero remainder in empty-array form sent `gcdPolynomials`→`dividePolynomials` into a synchronous infinite loop — `lcmPolynomials(x−2, x−3)` never returned. Division now canonicalizes polynomials (trailing zeros stripped, zero = `[0]`), throws on zero-polynomial divisors, and exact-value regression tests replaced the `toBeDefined()` assertions that let both bugs pass.
- **CI's vitest-hang guard could mask real hangs** — `timeout` exit 124 was unconditionally treated as success, which had been hiding the CAS infinite loop for the suite's entire lifetime; 124 is now accepted only when the captured log shows zero failures and zero worker errors.
- **Apollo Server double-start** — the module-scope default handler and the web route's `createHandler` both started the one shared server; every `next build` logged a startup error. Handlers now own their server instance (via `createApolloServer()`) and the stub-auth default is lazy; the orphaned singleton + SIGTERM block were removed.
- **Adaptive sampler refinement criterion was inverted** — straight segments subdivided to the 8193-point cap while sharp spikes were accepted as smooth; corrected, with the subdivision probe moved to the golden-ratio conjugate of each cell (kills all grid-commensurate resonance deterministically — `sin(10πx)` previously rendered as a flat line) and the initial budget raised 100→256.
- **Discontinuity breaks lost in shared sampling** — the sampler silently dropped non-finite/throwing samples, so all three 2D renderers drew chords across asymptotes and domain gaps (e.g. `sqrt(x²−1)` bridged (−1,1)); explicit break markers now split strokes/strips in canvas, WebGL, and WebGPU paths.
- **Unbounded sample cache** — every pan/zoom frame minted a new viewport key retained until dispose; now a 128-entry LRU.
- **WebGL3D type errors** — passing a 2D config surfaced an opaque WeakMap TypeError instead of the descriptive unsupported-type error; a `Plot3DConfig` guard now validates before hashing (and makes the mismatch a compile error).
- **Worksheets i18n namespace missing in half the locales** — the new worksheets page referenced keys that didn't exist: 2 keys missing in all 8 locales, and the entire 24-key `worksheets` namespace missing in ru/es/uk/de; all added, properly translated (ICU plurals for ru/uk).
- **Stale-geometry bug in the 3D renderer** — the render cache hash ignored the plotted function's identity, so editing a formula with unchanged viewport/resolution kept drawing the old surface.
- **WebGL2D VAO corruption** — cached vertex-array objects pointed at stale pooled buffers; multiple plotted functions could render garbage. Buffers are now rebound per use and VAOs keyed per function.
- **Sentry double-initialization** — legacy `sentry.server.config.ts` deleted (instrumentation.ts is the single init point; edge runtime init added).
- **`.gitignore` anchoring bug** — `public/sw.js` patterns never matched `apps/web/public/`, so the generated service worker churned through 18 commits; now untracked and correctly ignored.
- **Line endings normalized** — repo-wide `.gitattributes` (`eol=lf`) added; 339 CRLF working-tree files re-smudged.
- Canvas2D renderer now contains per-sample evaluation errors like the GPU renderers; PNG export uses async `toBlob`; blob URLs revoked safely after download.

### Changed
- **Worksheets page is a Server Component** — auth + Prisma query moved server-side (was a client `useEffect`+fetch waterfall); adds `metadata`, `loading.tsx`, and a real signed-out state.
- **10 algorithm pages converted to Server Components** via `getTranslations`, removing unnecessary client boundaries; breadcrumb/metadata components are now presentational.
- **Reference-data API routes adopt `use cache`** + `cacheLife`/`cacheTag` (algorithms catalog, knowledge topics) instead of `force-dynamic`. (Note 2026-12-04: the four routes this entry names, `/api/algorithms`, `/api/algorithms/[slug]`, `/api/knowledge/topics` and `/api/knowledge/topics/[slug]`, were deleted on 2026-11-16 (`2885865`; see Removed under [Unreleased]), so no Route Handler caches anything; the app's only `'use cache'` scopes are the two knowledge-base loaders of the learn pages, which take `cacheLife('max')` under [Unreleased].)
- **2D renderers use shared adaptive sampling with per-function caching** (replacing fixed 1000-point resampling every frame); broken worker-serialization sampling path deleted.
- **Matrix hot loops rewritten** — LU decomposition/row-echelon no longer allocate an immutable Matrix per inner-loop step (was effectively O(n⁵) with O(n³) allocations); `inverse()` no longer computes a redundant determinant.
- Number-theory helpers (`gcd`/`modPow`/`isPrime`) consolidated to single canonical exports (were reimplemented 5-6×); `|| 0` → `?? 0` at 26 indexed-access fallbacks in transformer code (stops masking NaN).
- Workers migrated to `wrangler.jsonc` with `compatibility_date` 2026-07-08; hand-rolled R2/resvg ambient types deleted in favor of real package types.
- `chaos`/`game-theory` now export via standard `./chaos`, `./game-theory` subpaths with index barrels.
- Locale-aware `Link` everywhere; `size-*` utility adoption; icon-button aria-labels; difficulty badge + calculator/matrix feature cards translated (new keys in all 8 locales).
- Docs de-hardcoded from exact version strings repo-wide; ROADMAP rewritten forward-looking; new READMEs for `apps/web`, `packages/math-engine`, `packages/database`, `packages/types`, and the wiki sync process; DataLoader table deduplicated to one canonical copy.
- **Tailwind CSS 4.3.1 → 4.3.2** — patch bump to the latest release. The homepage tech badge now reads "Tailwind 4.3.2" (corrected from a stale "4.3.0").

### Removed
- ~115 dead files: orphaned static level-icon subsystem (103 SVGs + generator + component), favicon design explorations, unused generic components (`error-boundary`, `algorithm-visualizer`, `math/visualizers`, `calculator-animations`), dead hooks (`use-keyboard-shortcuts`, `use-math-worker`), duplicate `apps/api/prisma/seed.ts`, obsolete handoff spec, one-off PWA icon script, dead lib/auth duplicates, unused sampling worker, ~16 dead shader exports.
- typedoc (unreferenced by any pipeline; TS7-incompatible), `d3` + `@nextcalc/math-engine` from plot-engine (declared but never imported; −71 packages), `@types/react` from packages/types.
- Dead `deploy:staging` scripts from all three workers (they invoked a wrangler env that has never existed in any config) and the workers-README section documenting it.

## [1.4.0] - 2026-06-29

> Idiom modernization follow-up to the v1.3.0 push-to-newest. Every change adopts the newest idioms of an already-pinned dependency and is behavior-preserving — except one genuine user-facing fix (forum localization). The pre-push gate (typecheck, lint, build) and tests are green.

### Fixed
- **Forum content now renders in the user's selected locale.** Post view counts, upvote counts, and relative timestamps were formatted with the runtime default locale instead of the active request locale, so they appeared wrong across all 7 non-English locales (ru, es, uk, de, fr, ja, zh). All six forum components now use next-intl's `useFormatter`, which binds the active locale automatically. Output is otherwise unchanged (compact numbers, narrow relative times, long dates), and relative times are now hydration-stable via a server-stamped `now`.

### Changed
- **Zod 4 idioms** — chained string-format validators replaced with top-level helpers (`z.string().url()` → `z.url()`, `z.string().uuid()` → `z.uuid()`) and `z.ZodSchema` → `z.ZodType`.
- **`motion` package** — migrated all framer-motion imports (93 specifiers across 92 files) to the `motion/react` entry point that motion 12 mandates. Same API, no behavior change.
- **Prisma preview flags** — dropped three now-GA preview features (`fullTextSearchPostgres`, `nativeDistinct`, `relationJoins`); only `partialIndexes` remains required.
- **Tailwind v4 idioms** — deprecated `bg-gradient-to-*` utilities migrated to `bg-linear-to-*/oklab` (preserving the oklab interpolation byte-for-byte with an sRGB fallback), and equal width/height pairs collapsed to the `size-*` shorthand. No visual change.
- **React 19.3 `useEffectEvent`** — adopted for the two effects where it genuinely fits (theme-toggle keyboard shortcut, calculator share-param restore), removing their dependency-list suppressions outright.
- **shadcn/ui `data-slot` convention** — added to every standard UI primitive part; purely additive, no className, variant, or behavior changes.
- **Hono `zValidator` middleware** — all three Cloudflare Workers migrated from hand-rolled `req.json()` + `schema.parse()` to `@hono/zod-validator`, with byte-identical validation error responses.
- **TS7-forward tsgo advisory** — the non-blocking native-preview typecheck job now scopes past the two packages whose Three.js TSL types the Go compiler cannot yet resolve, keeping the advisory green and meaningful (7/7 packages pass).

### Added
- **Real Sentry capture** — manual error capture (`captureError`, `captureMessage`, breadcrumbs, error boundaries) and `onRequestError` are now wired to Sentry instead of only logging to the console, via a code-split adapter.
- **`instrumentation-client.ts` migration** — replaced the deprecated `sentry.client.config.ts` (which does not run under Turbopack, so client-side Sentry was dead in dev) with the Next 15.3+/16 convention, including `onRouterTransitionStart` navigation tracing.

## [1.3.0] — Modernization (push-to-newest) — 2026-06-29

> Branch `modernization/foundation` (PR #50). A bleeding-edge dependency modernization: every dependency pushed to its absolute-newest published version (canary/preview/dev where that is newest), code rewritten to each version's newest idioms, and a complete Biome lint sweep. The pre-push gate (`turbo run typecheck lint build`) is green; tests pass (see remaining browser/deploy QA in [docs/ROADMAP.md](docs/ROADMAP.md)).

### Dependencies (old → new)

| Package | Before | After |
|---|---|---|
| next | 16.2.0-canary.69 | 16.3.0-preview.3 |
| react / react-dom | 19.3 canary (Feb) | 19.3 canary (Jun, 20260623) |
| typescript | 6.0.0-dev | **6.0.3 (GA)** + `@typescript/native-preview` 7.0 (advisory tsgo typecheck) |
| graphql | 16.13.0 | **17.0.1** (via a `pnpm-workspace.yaml` peer override — no fork) |
| @apollo/server / @apollo/client | 5.4.0 / 4.2-alpha | 5.5.1 / 4.3.0-alpha.1 |
| prisma / @prisma/client / adapter-neon | 7.5.0-dev.33 | 7.9.0-dev.13 |
| @neondatabase/serverless | 1.0.2 | 1.1.0 |
| tailwindcss / radix-ui / framer-motion / zustand | 4.2 / 1.4-rc / 12.34 / 5.0.11 | 4.3.1 / 1.6.0 / 12.41.0 / 5.0.14 |
| three / katex / mathjs | 0.183.2 / 0.16.33 / (pre-CVE) | 0.184.0 / 0.17.0 / **15.2.0** |
| next-intl / lucide-react / serwist | — / — / 9.5.6 | 4.13.0 / 1.21.0 / 10.0.0-preview.14 |
| jose / @upstash/redis | 6.1.3 / 1.37 | 6.2.3 / 1.38.0 |
| turbo / @biomejs/biome / vitest | 2.8-canary / 2.4.4 / 4.1-beta | 2.10.0 / 2.5.1 / 5.0.0-beta.5 |
| wrangler / hono | 4.69.0 / 4.12.3 | 4.104.0 / 4.12.27 |
| modern-pdf-lib / modern-cmdk | 0.28.1 / — | 0.40.2 / 1.1.5 (adopted) |
| @types/node / Node (CI) | 25 / 24 | 26.0.1 / **26** (engines floor stays ≥24 for Vercel) |

### Security
- **mathjs → 15.2.0** picks up the RCE-CVE fix (the pinned canary predated it).
- Bumping the Next.js / React / Prisma canaries off the months-old pins pulls in their accumulated upstream security fixes.

### Newest-idiom rewrites (not just version bumps)
- **Three 0.184**: Lorenz GPU particles rewritten from raw-WebGPU to TSL compute; SSAO migrated to `GTAONode` (red-channel fix). Lorenz 50K-particle render verified in a WebGPU browser.
- **next-intl 4.13**: ~30 hardcoded `'en-US'` date/number formats → `useFormatter()`; adopted `hasLocale`/`notFound`.
- **katex 0.17 / tailwind 4.3**: fixed dark-variant wiring + katex output mode.
- **serwist 10**: migrated to `createSerwist` (preview).
- **modern-pdf-lib 0.40.2**: export-service emits tagged-PDF accessibility — the math image is wrapped in a `Figure` structure element via the new high-level `tagFigure()` helper, carrying the LaTeX as `/Alt`; plus `deduplicateImages` (now returning a logged `DeduplicationReport`) and max-FlateDecode (`compressionLevel: 9`) in the save path.
- **modern-cmdk 1.1.5**: replaced the ~820-line hand-rolled command palette with the library's compound `Command.Dialog` components.
- **lucide-react 1.x**: inline GitHub/Google marks for the removed brand icons.

### Lint sweep (Biome 2.5.1)
- **2,222 warnings + 221 infos → 0 warnings + 1 unavoidable info.** `noNonNullAssertion` 1,612 → 0 via a documented hybrid: a scoped override for provably-safe numeric/matrix hot-paths plus 22 genuine masker fixes. Correctness/a11y/array-key/perf-security rules all real-fixed or principled-override; `!**/*.svg` excluded; `useLiteralKeys` disabled (conflicts with `noPropertyAccessFromIndexSignature`). Principle throughout: real fixes, not suppression.

### Tooling / CI
- CI runs on **Node 26**; added a non-blocking `typecheck-fast` job (TS7 `tsgo`, `continue-on-error`).
- Gate compiler moved to `tsc` 6.0.3 GA.

### Accessibility
- ZKP commitment-cell grid restructured to a WAI-ARIA `grid` → `row` → `gridcell` pattern — a `role="row"` layer (`display: contents`, so the CSS-grid layout is untouched) gives the accessibility tree the containment axe-core requires; a new regression test asserts the hierarchy and a clean axe run.

### Auth
- Client session migrated to NextAuth's `SessionProvider` + a thin `useSession` adapter (`lib/auth/hooks.ts`) — replaces the per-component `fetch('/api/auth/session')` + interval poll with one shared session context (single fetch, focus revalidation); the `{ session, status }` shape is preserved so the 7 consumers are unchanged.

### Design
- Topic colors moved off hardcoded Tailwind palette utilities to semantic OKLCH category tokens (`--color-topic-*` in `globals.css` + clean token utilities in `ui/topic-tag.tsx`), with dark handled by the tokens; verified zero visual change. Part of a broader pass converting decorative `rgba()` box-shadows to `oklch()` (~130 colors across 36 files).

### math-engine
- `hasCycleDirected`/`hasCycleUndirected` rewritten from recursion to explicit-stack iterative DFS (3-colour marking / parent-tracking) — removes the recursion-depth ceiling on large graphs; behaviour preserved.
- `astEquals` deduped to a single canonical export in `simplify.ts` — three private copies (in `simplify-advanced`, `step-solver`, `cas-core`) that each omitted the `UnaryOperatorNode` branch were deleted and now import the unary-aware canonical.

### Tooling / Code quality
- Re-enabled `exactOptionalPropertyTypes`, `noPropertyAccessFromIndexSignature`, and `noUnusedLocals` in `apps/web` and `apps/api` (they had overridden the root tsconfig to `false`) — 143 real fixes across 21 files, no workarounds.
- Chore sweep: ESM `await import('react')` in the framer-motion vitest mock (was CommonJS `require`); GraphQL codegen now strips its dead `/* eslint-disable */` banner via an `afterOneFileWrite` hook (`scripts/codegen-strip-header.mjs`) so output stays Biome-native.

### Fixed
- `export-service`: aligned the `modern-pdf-lib` test mock with its tagged-PDF API (`accessibilityPlugin`/`tagFigure`/marked-content/`deduplicateImages`) — unblocks the CI Test job.

### Notes
- **modern-xlsx** was evaluated for an XLSX export path but **not adopted** — the published 1.0.0/rc.1 dist ships without its wasm-bindgen JS glue and fails to import/bundle. Tracked in [docs/ROADMAP.md](docs/ROADMAP.md).
- Remaining browser/deploy QA and provisioning are tracked in [docs/ROADMAP.md](docs/ROADMAP.md).

---

## [1.2.2] - 2026-03-04

### Testing
- **Comprehensive test overhaul across the entire monorepo** (`9a06ce7`) — added `vitest.config.ts` to all three Cloudflare Workers, coverage thresholds, split the monolithic resolver test into focused `__tests__/lib` suites (cache, dataloaders, validation, cursor-pagination, errors), and added ~46 test files across API / web / math-engine / plot-engine.

### Performance
- Optimize `/symbolic` and `/algorithms/transformers` routes (`43d4893`).

### Documentation
- Sync documentation and wiki with v1.2.1 performance optimizations and codebase (`34a1f70`).

---

## [1.2.1] - 2026-03-04

### Performance

- Dynamic-import `SymbolicPanel` (~300KB deferred) via `next/dynamic` + `ssr: false` on `/symbolic` route (`43d4893`)
- Replace Framer Motion orb animations with CSS `@keyframes` on `/symbolic` (compositor thread, zero main-thread cost) (`43d4893`)
- Replace all `m.*` entry animations with plain HTML + CSS animation on `/symbolic` — removes framer-motion from page chunk entirely (~34KB saved) (`43d4893`)
- Add IntersectionObserver gate to TransformerVisualizer `requestAnimationFrame` loop — pauses 60fps canvas when scrolled out of view (`43d4893`)
- Replace Framer Motion pulsing overlays with CSS `@keyframes` on `/algorithms/transformers` — eliminates per-frame React reconciliation for 64+ heatmap cells (`43d4893`)
- Remove staggered entry delay from 64 heatmap cells in TransformerVisualizer — eliminates 64 separate animation timers (`43d4893`)
- Cache KaTeX dynamic import at module level in `MathRenderer` — avoids redundant async resolution across multiple instances (`43d4893`)

### CI/CD Pipeline

- Fix 15 API test failures — add missing mocks for `hasUpvoted` DataLoader, `$transaction`, `invalidateByPrefix`, `updateMany` (`2405bb9`)
- Fix 35 web test failures — add `m` (lazy motion) proxy to framer-motion mock in vitest.setup.ts (`2405bb9`)
- Fix 3 export-service test failures — use valid UUID strings for userId in test data (`2405bb9`)
- Fix 1 rate-limiter test failure — adjust safety margin assertion (`2405bb9`)
- Fix Biome formatting across 170+ files — import organization, line wrapping, JSON formatting (`2405bb9`)
- Upgrade CI actions: `actions/checkout@v4` → `@v6`, `actions/setup-node@v4` → `@v6` (`2405bb9`)
- Provide `AUTH_SECRET` env var in CI build step — NextAuth requires it at build time (`3c9e476`)
- Add `@graphql-codegen/cli` and `@graphql-typed-document-node/core` devDependencies — required for typecheck (`8ef2f61`)
- Update lockfile for `typedoc` devDependency (`ca71852`)
- Update deploy-workers workflow — v6 actions, `pnpm-lock.yaml` path trigger, `workflow_dispatch` support (`b22cae5`)

### Comprehensive Audit (from v1.2.0)

- **78 issues fixed** across the entire monorepo (25 HIGH, 47 MEDIUM, 6 LOW)
- **Security**: path traversal guard in `getTopicPath`, GraphQL redirect sanitization, `importFromJSON` validation
- **Performance**: N+1 queries eliminated with `hasUpvoted` and `commentCountByPostId` DataLoaders, `invalidateByPrefix` cache method using SCAN
- **Code quality**: Redis SCAN cursor type fix, `alternateLocale` metadata fix, `setTimeout` ref type fix, dead state removal
- **Infrastructure**: Vitest `.spec` exclusion fix, `transpilePackages` cleanup, vacuous E2E test removal

---

## [1.2.0] - 2026-03-03

### Auth Fixes
- Fix signIn redirect from `/dashboard` (404) to `/` (`b441eb3`)
- Fix signOut to use CSRF token — NextAuth v5 requires CSRF on POST to `/api/auth/signout` (`b441eb3`)
- Add `onError` fallback to navbar avatar — broken provider images fall back to level icon (`b441eb3`)
- Sync OAuth provider name and image on every sign-in event (`b441eb3`)

### Forum
- Add `commentCount: Int!` field to GraphQL `ForumPost` type with dedicated resolver (`b441eb3`)
- Fix forum post listing and detail pages showing 0 comments (was fetching `comments(limit: 0)`) (`b441eb3`)
- Remove hardcoded fake top contributors, show i18n empty state message (`b441eb3`)

### Level System
- RS3-style XP formula: `sum(floor(i + 300 * 2^(i/7)) / 4)` — exponential curve with 100 levels (`b441eb3`)
- 10 named tiers: Novice, Apprentice, Journeyman, Adept, Expert, Master, Grandmaster, Legend, Mythic, Transcendent (`b441eb3`)
- Admin-only Architect tier (L101) for special users (`b441eb3`)
- OKLCH color progression per level, XP formatting helpers (`b441eb3`)

### Level Icons
- Programmatic crystal SVG component (`LevelIcon`) with 10 visual tiers of increasing geometric complexity (`b441eb3`)
- Pre-generated 103 SVG files via Node.js script (`generate-level-icons.ts`) (`b441eb3`)
- Static SVG loader component (`LevelIconStatic`) for `/icons/levels/level-NNN.svg` (`b441eb3`)
- 3 L101 special variants: Prismatic Crystal Crown, Cosmic Nexus, Phoenix Crystal (`b441eb3`)

### Profile
- Extract `HeroAvatar` component with `onError` image fallback + level icon default (`b441eb3`)
- XP bar with tier name display in profile HeroCard (`b441eb3`)
- Level icon as default avatar in navigation and profile when no provider image (`b441eb3`)

---

## [1.1.4] - 2026-03-02

### Branding / PWA
- Custom geometric crystal favicon with a full PWA icon suite (`94dc7e7`)

### Database
- Upgrade Prisma `7.5.0-dev.32` → `7.5.0-dev.33`, modernize the schema, and document the partial indexes (`1ecd5a1`, `ae99ab2`)

---

## [1.1.3] - 2026-03-02

### Performance
- Fix bookmarks store 5x re-render with `useShallow` selector ([`9acc00a`](https://github.com/ABCrimson/NextCalc/commit/9acc00a))
- Dynamic import KaTeX (~280 KB deferred from initial bundle)
- Add 4 new DataLoaders eliminating N+1 queries (`worksheetsByFolderId`, `forumPostById`, `commentById`, `repliesByParentCommentId`)
- Parallelize sequential DB queries with `Promise.all` in worksheet, forum, and profile resolvers
- Typed arrays (`Uint8Array`/`Float64Array`) in prime sieve and PageRank
- Memoize factorial computation in `series.ts`
- Batch Canvas2D grid draws into single path operations
- Fix GPU memory leak: dispose sprite textures/materials in `webgl-3d.ts`
- Add `loading.tsx` skeletons for `learn/[topic]`, `problems/[id]`, `share/[code]`

### Security
- Timing-safe admin key comparison via SHA-256 + XOR in rate-limiter
- CORS fallback returns empty string for non-matching origins
- Recursive query complexity analysis in GraphQL performance-monitoring plugin
- Remove `prettyJSON` middleware from all workers (prevents information leakage)

### Code Quality
- Fix all `exactOptionalPropertyTypes` violations across 3 Cloudflare Workers
- Fix 50+ pre-existing type errors in CAS service (`FactoryFunctionMap`, `SymbolNode`, null checks)
- Replace `React.EventType` namespace usage with named imports (6 files)
- Replace `slate-*`/`gray-*` Tailwind classes with semantic tokens (3 pages)
- Add `typecheck` scripts to all worker packages
- Create `tsconfig.typecheck.json` for standalone web typechecking

### Infrastructure
- Update Turbo 2.8.12 → 2.8.13-canary.8
- Update CI actions: checkout v4 → v6, setup-node v4 → v6, cache v4 → v5
- Update `compatibility_date` to `2026-03-01` for all workers
- Fix CORS port references 3020 → 3005 across all workers and configs
- Comprehensive documentation and wiki refresh

---

## [1.1.2] - 2026-03-02

### Bug Fixes
- Align API test mocks with security audit changes (IDOR, atomic counters, existence checks) (`4c197c0`)
- Add `account_id` to all 3 worker `wrangler.toml` configs — fixes Cloudflare `/memberships` auth error (`d5ccb91`)
- Set `fail-fast: false` in deploy-workers matrix so each worker deploys independently (`d5ccb91`)

### Infrastructure
- Set `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` GitHub secrets for CI worker deploys (`d5ccb91`)

---

## [1.1.1] - 2026-03-01

### Bug Fixes
- Fix deploy-workers workflow: `pnpm deploy` → `pnpm run deploy` (pnpm 11 conflict) (`e0cabfd`)

---

## [1.1.0] - 2026-03-01

### Dependency Updates
- Update 90+ packages across all 10 workspace packages (`86f3eb3`)
- Next.js 16.2.0-canary.69, React 19.3.0-canary, TypeScript 6.0.0-dev.20260301
- Prisma 7.5.0-dev.32, Biome 2.4.4, Turborepo 2.8.12
- Hono 4.12.3, Wrangler 4.68.0, Vitest 4.1.0-beta.5, KaTeX 0.16.33
- Three.js 0.183.2, jose 6.1.3 (new)

### Security
- JWT signature verification via `jose.jwtVerify()` for WebSocket auth (`86f3eb3`)
- IDOR protection on worksheet queries — enforce ownership, admin-only cross-user access (`86f3eb3`)
- Fix `unshareWorksheet` IDOR — validate shareId belongs to worksheetId (`86f3eb3`)
- Fix profile resolver using wrong field (`authorId` → `userId`) (`86f3eb3`)
- Remove `dangerouslySetInnerHTML` for plain-text problem statements (`86f3eb3`)
- Strip internal error messages from worker responses (`86f3eb3`)
- Atomic forum post view counter (replaces read-then-write) (`86f3eb3`)
- Add existence check to `incrementWorksheetViews` (`86f3eb3`)

### Bug Fixes
- BigInt-safe `modPow` and `lucasLehmer` — fixes silent overflow for large inputs (`86f3eb3`)
- RSA `randomBigIntBelow()` helper — fixes crash for key sizes >= 64 bits (`86f3eb3`)
- Limits copy-paste bug: `v1` → `v2` at evaluation boundary (`86f3eb3`)
- Infinite recursion guard in algebraic simplification (`_skipAlgebraic` flag) (`86f3eb3`)
- PDE `toggleAnimation` stale closure fixed with functional state update (`86f3eb3`)
- Bifurcation renderer stale `gpuParams` closure fixed (`86f3eb3`)

### Performance
- Iterative Tarjan SCC — no stack overflow on large graphs (`86f3eb3`)
- Topological sort uses index pointer instead of `Array.shift()` (O(V+E) vs O(V²)) (`86f3eb3`)
- Lazy-load `Lorenz3DRenderer` with `next/dynamic` + `ssr: false` (`86f3eb3`)
- Replace `Math.min/max(...largeArray)` with `.reduce()` — prevents stack overflow (`86f3eb3`)
- Rate limiter skips KV entirely for unlimited tiers (`86f3eb3`)

### Maintenance
- `isFinite()`/`isNaN()` → `Number.isFinite()`/`Number.isNaN()` across 12 files (`86f3eb3`)
- `node:` import protocol for Node.js builtins in 4 files (`86f3eb3`)
- Remove redundant `@@index([shortCode])` from Prisma schema (`86f3eb3`)
- Export `FavoriteType` enum from `@nextcalc/database` (`86f3eb3`)
- Add Sentry env vars to Turbo build cache keys (`86f3eb3`)
- Fix `test` task dependency: `["build"]` → `["^build"]` (`86f3eb3`)
- Bump all package versions to 1.1.0 (`86f3eb3`)

---

## [1.0.0] - 2026-02-28

### 2026-02-24

#### Features
- Seed Lorenz GPU particles along the attractor trajectory (`6aa3223`)
- 5 procedural space cubemap themes with configurable resolution (`6876731`)
- Add 5 colormaps (inferno, coolwarm, cividis, magma, spectral) and fix zoom sensitivity (`5e2c498`)
- Upgrade PageRank nodes to 3D spheres with proper lighting and size cap (`998631e`)

#### Bug Fixes
- Attention matrix multi-hue OKLCH colormap for dark theme readability (`bddf9f2`)
- Add cubic, Gauss, circle maps to bifurcation WebGPU shader (`6938f89`)
- Use SVG markers for eigenvector arrowheads to fix alignment (`115b2a7`)
- Improve box plot whisker visibility with dashed strokes (`118b708`)
- Symbolic integration of x*ln(x) via integration by parts (`070818f`)
- PDE solver re-runs on all parameter changes, fixing blank heatmap (`1bb87b9`)
- Use seeded PRNG in MetaLearningPlayground to prevent hydration mismatch (`5f7e3a1`)
- Body suppressHydrationWarning, favicon metadata, temperature icon overflow (`81df29d`)

#### Maintenance
- Bump biome 2.4.4, tailwind 4.2.1, hono 4.12.2, typescript 6.0.0-dev.20260223, workers-types 4.20260302.0 (`0ac9bd8`)

### 2026-02-21

#### Features
- Add 4 PDE initial condition presets (double Gaussian, sawtooth, square pulse, sinc) (`d5659f4`)
- Add 3 graph presets and detailed proof section for algorithm results (`53396a3`)
- Detailed rule explanations for integration and derivative solver steps (`58816d2`)
- Add polar plot analysis section (symmetry, petals, area) (`f9b1c31`)

#### Bug Fixes
- Update symbolic page to reflect full integration capabilities (`1490a47`)
- ML attention matrix readability and similarity matrix OKLCH colors (`707114e`)
- Box plot whiskers, end-caps, and hover tooltips (`57878f7`)
- Complex panel Unicode subscripts and conjugate overline rendering (`d29c5ee`)
- Fourier axis labels respect zoom/pan visible window (`746ec18`)
- Bifurcation DPR scaling, Y-axis pan, add 10 presets (`f927b2f`)
- Implement proper SSAO with GTAONode instead of empty AO slot (`aa3d565`)
- Resolve stale closure in Lorenz GPU particle toggle (`a06ceff`)
- Resolve WebGPU init race condition in PDE heatmap (`24cd16d`)
- Prevent PageRank crash when clearing graph (division by zero guard) (`af9228e`)

#### Maintenance
- Bump dependencies: next, biome, three, prisma, framer-motion, hono, etc. (`0465421`)

---

## [0.1.0] - 2025-10-16

### Initial Release

#### Features
- Complete Phase 1 MVP calculator with history, keyboard shortcuts, and LaTeX rendering (`62208ef`)
- Next.js 16.0.0-beta.0 with React 19.2.0 upgrade (`e1e8ba5`)
- Next.js app with App Router and shared types package (`1a9f33f`)

#### Infrastructure
- Initial project setup with Turborepo, TypeScript 5.9.3, and ESNext (`b195e60`)

---

_This changelog is generated from the git history. Commit hashes reference the short SHA for each change._

[Unreleased]: https://github.com/ABCrimson/NextCalc/compare/v1.2.2...HEAD
[1.2.2]: https://github.com/ABCrimson/NextCalc/compare/v1.2.1...v1.2.2
[1.2.1]: https://github.com/ABCrimson/NextCalc/compare/v1.1.4...v1.2.1
[1.2.0]: https://github.com/ABCrimson/NextCalc/commit/b441eb3
[1.1.4]: https://github.com/ABCrimson/NextCalc/compare/v1.1.3...v1.1.4
[1.1.3]: https://github.com/ABCrimson/NextCalc/compare/v1.1.2...v1.1.3
[1.1.2]: https://github.com/ABCrimson/NextCalc/compare/v1.1.1...v1.1.2
[1.1.1]: https://github.com/ABCrimson/NextCalc/releases/tag/v1.1.1
[1.1.0]: https://github.com/ABCrimson/NextCalc/releases/tag/v1.1.0
[1.0.0]: https://github.com/ABCrimson/NextCalc/releases/tag/v1.0.0
[0.1.0]: https://github.com/ABCrimson/NextCalc/releases/tag/v0.1.0

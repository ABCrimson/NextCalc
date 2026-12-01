# D: build probe, experimental.useCache -> top-level cacheComponents (head 17391b3)

## Setup (facts)
- Types: apps/web/node_modules/next/dist/server/config-shared.d.ts:1267-1269 marks `experimental.cacheComponents` `@deprecated use top-level cacheComponents`; :1336-1338 marks `experimental.useCache` `@deprecated use top-level cacheComponents instead`; top-level `cacheComponents?: boolean` at :1820. No other flag is required by the types. Related: `partialPrefetching` (needs cacheComponents: true, :1826).
- Edit: removed `experimental.useCache: true`, added top-level `cacheComponents: true` (nothing else). Config restored afterwards from next.config.ts.orig.
- Env: e2e-run.sh export lines (DB/Redis/OAuth overridden), CI unset; build line `pnpm.exe exec turbo run build --filter=@nextcalc/web...`.

## Build 1 (build-cc.log)
- Exit code 1; turbo time 1m12s (old build deps-1119j: success, 25.2 s). Webpack compile 63 s vs old 10.2 s (old likely cache-assisted; not compared further).
- Typecheck task passed; `next build --webpack` compiled and TypeScript passed; failed in "Generating static pages using 23 workers (0/553)" (old: 457 pages). Route table never printed.
- Stops at first failure: yes (prerenderEarlyExit). Log shows 2 errors (workers in parallel): /[locale]/algorithms/mst (en) and /[locale]/algorithms/quantum (uk), both `new Date()` at i18n/request.ts:39.
- Deprecation line `experimental.useCache is deprecated` is gone.
- New warning (verbatim): "⚠ `cacheComponents` is enabled without a corresponding `partialPrefetching` option. Set `partialPrefetching` to either `true` or `false`." (+ text: only reason for false is migrating an older Cache Components app; both to be on by default next major; https://nextjs.org/docs/app/guides/adopting-partial-prefetching). Also "- Cache Components enabled".
- Upstash "not configured" JSON warnings (level warn, from env override) appear 4x; same class as old build.

## Collect-all flag
Installed docs: apps/web/node_modules/next/dist/docs/01-app/03-api-reference/06-cli/next.md:295-313 and 02-guides/building.md:88-96: `next build --debug-prerender` sets `experimental.prerenderEarlyExit = false` ("Continues building even after the first prerender error, so you can see all issues at once"), also unminified server code + server source maps; not for production. Also `--debug-build-paths` (next.md:316-337) narrows to routes. Passed through turbo as `-- --debug-prerender` (log line 13: `next build --webpack --debug-prerender`).

## Build 2 (build-cc-all.log, with --debug-prerender)
- Exit code 1; 1m24s; extra warning "Prerendering is running in debug mode with NODE_ENV='development'".
- Summary line (log 11041): "Export encountered errors on 489 paths" of 553 prerendered paths; 49 distinct route patterns; route table not printed (build fails before it).
- Error kinds (count of "Error: Route" blocks; each page printed ~2 blocks per path in this log, so 489 paths -> 489 blocks):
  1. `Next.js encountered the unstable value new Date() while prerendering` (docs/messages/blocking-prerender-current-time): 408 blocks, 38 route patterns. Single source: i18n/request.ts:39:10 (`now: new Date(),`), 408/408. Reached via Next.MetadataOutlet (400) i.e. generateMetadata calling getTranslations; generateMetadata sites seen: learn/[topic]/page.tsx:38 (112), forum/layout.tsx:16 (24), pde/layout.tsx:18 (16), units/page.tsx:13, templates/layout.tsx:13, stats/page.tsx:13, solver/page.tsx:12, solver/ode/layout.tsx:13, settings/layout.tsx:17, problems/number-theory/layout.tsx:13, practice/layout.tsx:13 (8 each; list truncated to top 15 by count).
  2. `Next.js encountered uncached or runtime data during prerendering` (docs/messages/blocking-prerender-dynamic): 81 blocks, 11 route patterns. Single source: RootLayout app/layout.tsx:133:29 `const cookieStore = await cookies();` (81/81), through sentry-wrapper-module:26. Routes (8 locales each): /[locale]/[...rest], /[locale]/problems, /[locale]/problems/[id], /[locale]/profile, /[locale]/share/[code], /[locale]/symbolic, /[locale]/symbolic/taylor, /[locale]/worksheet, /[locale]/worksheets, /[locale]/~offline; plus /_not-found (1).
  Fix options the message prints: Suspense / "use cache" / `export const instant = false` (kind 2); connection(), "use cache", "use client", performance.now() (kind 1).
  Note kind 2 hides behind kind 1 on routes that hit both; a route that fails the cookies() check is reported once per path.
- Per-route failing paths listed under the "Export encountered errors" block: 49 patterns; most affected: /[locale]/learn/[topic] 112 paths (14 params x 8 locales), then 8 each (one per locale) for ~44 patterns: ~offline, worksheets, worksheet, units, templates, symbolic/taylor, symbolic, stats, solver/ode, solver, share/[code], ... (full list: build-cc-all.log from line 11041).
- 553 - 489 = 64 paths did not fail.

## Route table comparison
No route table either build (both fail before it), so row-by-row is not possible. Old table (deps-1119j/build.log:43-): 66 rows, 55 `ƒ` dynamic, 3 `○` static, 1 `●` SSG, 457 pages generated. Under cacheComponents the page count to prerender rises to 553 and 489 paths fail; the 4 non-ƒ old rows are among the candidates that remain.

## Restore
cp next.config.ts.orig back; `git status --short` empty and `git diff --stat` empty (verified twice; .next and .turbo are git-ignored).

## Rebuild (build-restore.log)
Exit 0. Turbo "2 cached, 2 total >>> FULL TURBO", 1.162 s: restored from the earlier head build's cache (same inputs), not recompiled. Tree .next is the head's build again by turbo output restore; I did not verify .next contents beyond exit 0.

## What this implies
- Setting cacheComponents: true alone breaks the build in two places: i18n/request.ts `now: new Date()` (kind 1, 408 paths) and app/layout.tsx cookies() read in RootLayout (kind 2, 11 patterns); fixing both will likely expose more errors under the early-exit-off view only once the first layer is fixed (the log shows only first-hit errors per path).
- A `partialPrefetching` decision is required to silence the new warning.
- Use `next build --debug-prerender` for iteration (collect-all), never for the shipped build.

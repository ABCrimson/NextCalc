# E: spike, smallest change set for cacheComponents: true with every route rendered at request time (head 17391b3)

SPIKE: nothing committed. Tree left modified for the browser suite. Backup: .claude/run/2026-11-16/cc/spike-backup.tar (798 entries; lists apps/web/app/layout.tsx, apps/web/i18n/request.ts, apps/web/next.config.ts, apps/web/proxy.ts).

## Step 0
- git status --short at 17391b3: empty.

## Step 1: config (apps/web/next.config.ts)
- Deleted `experimental.useCache: true` and its 10-line comment block; added top-level `cacheComponents: true` and `partialPrefetching: true` with a 6-line comment; header JSDoc bullet updated.
- Justification (installed docs, apps/web/node_modules/next/dist/docs/01-app/03-api-reference/05-config/01-next-config-js/):
  - cacheComponents.md:16 "To enable the `cacheComponents` flag, set it to `true` in your `next.config.ts` file, together with [`partialPrefetching`]"; :22-23 example `cacheComponents: true, partialPrefetching: true`.
  - cacheComponents.md:29 "Set `partialPrefetching` explicitly. Leaving it unset logs a warning ... Set it to `false` only while [migrating an app that adopted Cache Components before Partial Prefetching]". This app never adopted Cache Components before, so `true`.
  - partialPrefetching.md:36 "`partialPrefetching` requires [`cacheComponents`]. Without it, `next dev` and `next build` throw at config validation."; :42 "`true` | Enables Partial Prefetching across the app."; :45 "Leaving the option unset behaves like `false` and logs a warning when `cacheComponents` is enabled."
  - partialPrefetching.md:55 "Routes that read `cookies()` or `headers()` produce an App Shell that includes session data. The framework auto-detects this and caches the shell per session on the client." (relevant: the root layout reads both).

## Step 2: the clock (next-intl 4.15.3, use-intl 4.15.1)
- Consumers of `now` (grep apps/web for useNow, getNow, relativeTime, dateTimeRange, `now` on NextIntlClientProvider): no useNow/getNow/dateTimeRange in app code; no `now` prop on the provider. relativeTime consumers:
  - Server: app/[locale]/gpu-lab/page.tsx:166 `getFormatter({ locale })`, :213 `format.relativeTime(new Date(worksheet.updatedAt))`.
  - Client ('use client', useFormatter): components/profile/profile-overview.tsx:421; components/forum/post-card.tsx:199; components/forum/comment-thread.tsx:128; app/[locale]/forum/[id]/post-detail-client.tsx:363; app/[locale]/forum/user/[id]/user-profile-client.tsx:177; app/[locale]/worksheets/worksheets-page-client.tsx:142 (used at :308, :364).
  - Provider: app/[locale]/layout.tsx:74 `<NextIntlClientProvider>` (server variant, no props).
- What next-intl does without a config `now` (installed dist, apps/web/node_modules/next-intl/dist/esm/development/):
  - server/react-server/getDefaultNow.js:3-7: `function defaultNow() { return new Date(); }` `const getDefaultNow = cache(defaultNow);` (React.cache: one Date per request).
  - server/react-server/getServerFormatter.js:8-12: "Only init when necessary to avoid triggering a `dynamicIO` error unnecessarily (`now` is only needed for `format.relativeTime`)" `get now() { return config.now ?? getDefaultNow(); }` (lazy).
  - server/react-server/getNow.js:5: `return (await getConfigNow(opts?.locale)) ?? getDefaultNow();`
  - react-server/NextIntlClientProviderServer.js:24-28: "Note that we don't assign a default for `now` here, we only read one from the request config - if any. Otherwise this would cause a `dynamicIO` error." `now: now ?? (await getConfigNow())`.
  - Client fallback with no provider `now`: use-intl dist/esm/development/initializeConfig-Ii9ZQd7L.js:355-356 onError ENVIRONMENT_FALLBACK "The `now` parameter wasn't provided to `relativeTime` and there is no global default configured, therefore the current time will be used as a fallback." then `return new Date();` (client and SSR would each take their own clock: possible hydration text mismatch plus a console error per call).
- Why request.ts:39 fails: the request config is evaluated by every generateMetadata that calls getTranslations; metadata prerenders independently of the root layout body, so the root layout's cookies() does not shield it (D probe: 400/408 via Next.MetadataOutlet).
- Change (smallest that keeps every consumer correct):
  1. apps/web/i18n/request.ts: removed `now: new Date()` (comment rewritten to say why and where now comes from).
  2. apps/web/app/[locale]/layout.tsx: `const now = await getNow();` and `<NextIntlClientProvider now={now}>` (getNow from next-intl/server, types/server/react-server/index.d.ts:6). This layout renders only under the root layout's awaited cookies(), i.e. at request time.
- What each consumer's now is after the change: gpu-lab (server) -> getDefaultNow() = React.cache'd `new Date()` of the request (same as before: one stamp per request); all 6 client consumers -> the provider prop = getNow() = the same cached request stamp, serialized to the client (same as before: one server stamp, identical on SSR and hydration). Metadata no longer touches the clock (it never formats relative times).

## Step 3: the root layout's request reads, `instant` (installed docs, apps/web/node_modules/next/dist/docs/01-app/)
- grep -rl "export const instant" docs: adopting-partial-prefetching.md, ai-agents.md, authentication-with-cache-components.md, building.md, instant-navigation.md, migrating-to-cache-components.md, upgrading/codemods.md, 03-file-conventions/02-route-segment-config/instant.md, 04-functions/generate-viewport.md.
- Does `instant = false` on the root layout cover child segments?
  - For navigation validation: NO. instant.md:83 "Setting `instant = false` on a layout does not disable navigation validation for all child pages. Navigations between pages beneath that shared layout are still validated, including pages validated by default. To opt out a child page, export `instant = false` from that page." (and instant.md:47/61/123: that validation runs in development only; ":61 `'warning'`: Validates in development only. Errors appear in the dev overlay; the build is unaffected.")
  - For the static-shell check (what the build enforces): YES. instant.md:117 "Cache Components also validates that each page in your app produces a non-empty static shell at prerender time. To opt a route out of this validation, ensure the highest `instant` config in the route's tree is `false` — a `false` higher in the tree takes precedence over any deeper `true` for the static-shell check." instant.md:119 "Setting `false` on the root layout disables static shell validation for the entire app."
- Does it clear the "uncached or runtime data during prerendering" build error? Per docs, yes for that kind: the error text itself lists "[block] Set `export const instant = false` to allow a blocking route" (A-next-docs section 2, blocking-route-messages.js:136-157), and instant.md:117-119 above. It does NOT clear sync IO: migrating-to-cache-components.md:84 "It also does not clear synchronous IO build errors: calls like `new Date()`, `Math.random()`, and `crypto.randomUUID()` still fail the prerender."; :101 "Fix synchronous IO. It can't be deferred. ... a build error that `instant = false` does not clear". It does not force dynamic: :84 "It does not force the route to be dynamic, so a genuinely prerenderable route still ships a static shell." and instant.md:87 "`instant = false` controls instant-navigation validation. The route still uses prerendering and streaming."
- Incremental adoption (migrating:86-102): step 2 "set `instant = false` on the segment that raised it ... run the `cache-components-instant-false` codemod, which adds the opt-out to every `page`, `layout`, and `default`"; the codemod exists for the dev-time navigation insights, which the build does not enforce.
- Smallest form tried first: apps/web/app/layout.tsx `export const instant = false;` (with a 5-line comment), root layout only.

## Build 1 (spike-build-1.log, `-- --debug-prerender`)
- Changes before it: Step 1 (config), Step 2 (request.ts drops `now`; [locale]/layout.tsx passes `now={await getNow()}`), Step 3 smallest form (root layout `export const instant = false`).
- Exit code 0 (turbo: Tasks 2 successful, 2 total; Cached 0 cached; Time 1m31.24s). "✓ Generating static pages using 23 workers (553/553) in 19.7s". No error kinds remain (grep for 'Error: Route' / 'Export encountered errors': 0 lines).
- Warnings: debug-mode line 14 (expected with --debug-prerender), Upstash 'not configured' JSON warn x9 (env override, same class as old build), Serwist turbopack WARNING from typecheck task (line 9).
- No widening needed: the build passed with instant=false on the root layout only; the codemod rule (every page/layout/default) was not applied.

## Build 2 (spike-build-2.log, plain production build, no --debug-prerender)
- Changes before it: none since build 1.
- Exit code 0. Turbo: "Tasks:    2 successful, 2 total", "Cached:    0 cached, 2 total", "Time:    1m21.606s". "✓ Compiled successfully in 62s"; "✓ Generating static pages using 23 workers (553/553) in 8.7s" (old deps-1119j: 457/457 in 6.2s, compile 10.2s).
- Config banner: "- Cache Components enabled", "- Partial Prefetching enabled"; the old "⚠ `experimental.useCache` is deprecated" line and the D-probe partialPrefetching warning are both gone.
- Remaining error kinds: none (grep 'Error: Route|Export encountered' = 0).

### Every warning line of the final log (verbatim)
```
9:@nextcalc/web:typecheck: [@serwist/next] WARNING: You are using '@serwist/next' with `next dev --turbopack`, but Serwist doesn't support Turbopack at the moment. It is recommended that you set `disable` to `process.env.NODE_ENV !== "production"`. Follow https://github.com/serwist/serwist/issues/54 for progress on Serwist + Turbopack. You can also suppress this warning by setting SERWIST_SUPPRESS_TURBOPACK_WARNING=1.
29:@nextcalc/web:build: {"missingVars":["UPSTASH_REDIS_REST_URL","UPSTASH_REDIS_REST_TOKEN"],"level":"warn","message":"Upstash Redis not configured — rate limiting, cross-instance PubSub and view de-duplication disabled","timestamp":"2026-11-19T19:46:50.729Z","service":"nextcalc-api"}
30:@nextcalc/web:build: {"missingVars":["UPSTASH_REDIS_REST_URL","UPSTASH_REDIS_REST_TOKEN"],"level":"warn","message":"Upstash Redis not configured — rate limiting, cross-instance PubSub and view de-duplication disabled","timestamp":"2026-11-19T19:46:50.751Z","service":"nextcalc-api"}
31:@nextcalc/web:build: {"missingVars":["UPSTASH_REDIS_REST_URL","UPSTASH_REDIS_REST_TOKEN"],"level":"warn","message":"Upstash Redis not configured — rate limiting, cross-instance PubSub and view de-duplication disabled","timestamp":"2026-11-19T19:46:50.952Z","service":"nextcalc-api"}
32:@nextcalc/web:build: {"missingVars":["UPSTASH_REDIS_REST_URL","UPSTASH_REDIS_REST_TOKEN"],"level":"warn","message":"Upstash Redis not configured — rate limiting, cross-instance PubSub and view de-duplication disabled","timestamp":"2026-11-19T19:46:50.951Z","service":"nextcalc-api"}
34:@nextcalc/web:build: {"missingVars":["UPSTASH_REDIS_REST_URL","UPSTASH_REDIS_REST_TOKEN"],"level":"warn","message":"Upstash Redis not configured — rate limiting, cross-instance PubSub and view de-duplication disabled","timestamp":"2026-11-19T19:46:51.683Z","service":"nextcalc-api"}
35:@nextcalc/web:build: {"missingVars":["UPSTASH_REDIS_REST_URL","UPSTASH_REDIS_REST_TOKEN"],"level":"warn","message":"Upstash Redis not configured — rate limiting, cross-instance PubSub and view de-duplication disabled","timestamp":"2026-11-19T19:46:52.064Z","service":"nextcalc-api"}
36:@nextcalc/web:build: {"missingVars":["UPSTASH_REDIS_REST_URL","UPSTASH_REDIS_REST_TOKEN"],"level":"warn","message":"Upstash Redis not configured — rate limiting, cross-instance PubSub and view de-duplication disabled","timestamp":"2026-11-19T19:46:52.104Z","service":"nextcalc-api"}
40:@nextcalc/web:build: {"missingVars":["UPSTASH_REDIS_REST_URL","UPSTASH_REDIS_REST_TOKEN"],"level":"warn","message":"Upstash Redis not configured — rate limiting, cross-instance PubSub and view de-duplication disabled","timestamp":"2026-11-19T19:46:58.921Z","service":"nextcalc-api"}
41:@nextcalc/web:build: {"missingVars":["UPSTASH_REDIS_REST_URL","UPSTASH_REDIS_REST_TOKEN"],"level":"warn","message":"Upstash Redis not configured — rate limiting, cross-instance PubSub and view de-duplication disabled","timestamp":"2026-11-19T19:46:59.238Z","service":"nextcalc-api"}
```
(9 Upstash JSON warnings: env override per e2e-run.sh, same class as the old build; Serwist WARNING comes from the typecheck task's next typegen, also in old builds.)

### Final route table (verbatim, spike-build-2.log)
```
Route (app)
┌ ƒ /_not-found
├   /[locale]
│ ├ ƒ /[locale]
│ ├ ƒ /en
│ ├ ƒ /ru
│ └ ƒ [+6 more paths]
├   /[locale]/[...rest]
│ ├ ◐ /[locale]/[...rest]
│ ├ ◐ /en/[...rest]
│ ├ ◐ /ru/[...rest]
│ └ ◐ [+6 more paths]
├   /[locale]/~offline
│ ├ ƒ /[locale]/~offline
│ ├ ƒ /en/~offline
│ ├ ƒ /ru/~offline
│ └ ƒ [+6 more paths]
├   /[locale]/algorithms
│ ├ ƒ /[locale]/algorithms
│ ├ ƒ /en/algorithms
│ ├ ƒ /ru/algorithms
│ └ ƒ [+6 more paths]
├   /[locale]/algorithms/astar
│ ├ ƒ /[locale]/algorithms/astar
│ ├ ƒ /en/algorithms/astar
│ ├ ƒ /ru/algorithms/astar
│ └ ƒ [+6 more paths]
├   /[locale]/algorithms/dijkstra
│ ├ ƒ /[locale]/algorithms/dijkstra
│ ├ ƒ /en/algorithms/dijkstra
│ ├ ƒ /ru/algorithms/dijkstra
│ └ ƒ [+6 more paths]
├   /[locale]/algorithms/graph-traversal
│ ├ ƒ /[locale]/algorithms/graph-traversal
│ ├ ƒ /en/algorithms/graph-traversal
│ ├ ƒ /ru/algorithms/graph-traversal
│ └ ƒ [+6 more paths]
├   /[locale]/algorithms/meta-learning
│ ├ ƒ /[locale]/algorithms/meta-learning
│ ├ ƒ /en/algorithms/meta-learning
│ ├ ƒ /ru/algorithms/meta-learning
│ └ ƒ [+6 more paths]
├   /[locale]/algorithms/mst
│ ├ ƒ /[locale]/algorithms/mst
│ ├ ƒ /en/algorithms/mst
│ ├ ƒ /ru/algorithms/mst
│ └ ƒ [+6 more paths]
├   /[locale]/algorithms/pagerank
│ ├ ƒ /[locale]/algorithms/pagerank
│ ├ ƒ /en/algorithms/pagerank
│ ├ ƒ /ru/algorithms/pagerank
│ └ ƒ [+6 more paths]
├   /[locale]/algorithms/quantum
│ ├ ƒ /[locale]/algorithms/quantum
│ ├ ƒ /en/algorithms/quantum
│ ├ ƒ /ru/algorithms/quantum
│ └ ƒ [+6 more paths]
├   /[locale]/algorithms/transformers
│ ├ ƒ /[locale]/algorithms/transformers
│ ├ ƒ /en/algorithms/transformers
│ ├ ƒ /ru/algorithms/transformers
│ └ ƒ [+6 more paths]
├   /[locale]/algorithms/zero-knowledge
│ ├ ƒ /[locale]/algorithms/zero-knowledge
│ ├ ƒ /en/algorithms/zero-knowledge
│ ├ ƒ /ru/algorithms/zero-knowledge
│ └ ƒ [+6 more paths]
├   /[locale]/auth/signin
│ ├ ƒ /[locale]/auth/signin
│ ├ ƒ /en/auth/signin
│ ├ ƒ /ru/auth/signin
│ └ ƒ [+6 more paths]
├   /[locale]/chaos
│ ├ ƒ /[locale]/chaos
│ ├ ƒ /en/chaos
│ ├ ƒ /ru/chaos
│ └ ƒ [+6 more paths]
├   /[locale]/complex
│ ├ ƒ /[locale]/complex
│ ├ ƒ /en/complex
│ ├ ƒ /ru/complex
│ └ ƒ [+6 more paths]
├   /[locale]/formulas
│ ├ ƒ /[locale]/formulas
│ ├ ƒ /en/formulas
│ ├ ƒ /ru/formulas
│ └ ƒ [+6 more paths]
├   /[locale]/forum
│ ├ ƒ /[locale]/forum
│ ├ ƒ /en/forum
│ ├ ƒ /ru/forum
│ └ ƒ [+6 more paths]
├   /[locale]/forum/[id]
│ ├ ◐ /[locale]/forum/[id]
│ ├ ◐ /en/forum/[id]
│ ├ ◐ /ru/forum/[id]
│ └ ◐ [+6 more paths]
├   /[locale]/forum/new
│ ├ ƒ /[locale]/forum/new
│ ├ ƒ /en/forum/new
│ ├ ƒ /ru/forum/new
│ └ ƒ [+6 more paths]
├   /[locale]/forum/user/[id]
│ ├ ◐ /[locale]/forum/user/[id]
│ ├ ◐ /en/forum/user/[id]
│ ├ ◐ /ru/forum/user/[id]
│ └ ◐ [+6 more paths]
├   /[locale]/fourier
│ ├ ƒ /[locale]/fourier
│ ├ ƒ /en/fourier
│ ├ ƒ /ru/fourier
│ └ ƒ [+6 more paths]
├   /[locale]/game-theory
│ ├ ƒ /[locale]/game-theory
│ ├ ƒ /en/game-theory
│ ├ ƒ /ru/game-theory
│ └ ƒ [+6 more paths]
├   /[locale]/gpu-lab
│ ├ ƒ /[locale]/gpu-lab
│ ├ ƒ /en/gpu-lab
│ ├ ƒ /ru/gpu-lab
│ └ ƒ [+6 more paths]
├   /[locale]/graphs-full
│ ├ ƒ /[locale]/graphs-full
│ ├ ƒ /en/graphs-full
│ ├ ƒ /ru/graphs-full
│ └ ƒ [+6 more paths]
├   /[locale]/learn
│ ├ ƒ /[locale]/learn
│ ├ ƒ /en/learn
│ ├ ƒ /ru/learn
│ └ ƒ [+6 more paths]
├   /[locale]/learn/[topic]
│ ├ ƒ /[locale]/learn/[topic]
│ ├ ƒ /en/learn/[topic]
│ ├ ƒ /en/learn/calculus
│ └ ƒ [+118 more paths]
├   /[locale]/matrix
│ ├ ƒ /[locale]/matrix
│ ├ ƒ /en/matrix
│ ├ ƒ /ru/matrix
│ └ ƒ [+6 more paths]
├   /[locale]/ml-algorithms
│ ├ ƒ /[locale]/ml-algorithms
│ ├ ƒ /en/ml-algorithms
│ ├ ƒ /ru/ml-algorithms
│ └ ƒ [+6 more paths]
├ ● /[locale]/opengraph-image/[__metadata_id__]
├   /[locale]/pde
│ ├ ƒ /[locale]/pde
│ ├ ƒ /en/pde
│ ├ ƒ /ru/pde
│ └ ƒ [+6 more paths]
├   /[locale]/pde/3d
│ ├ ƒ /[locale]/pde/3d
│ ├ ƒ /en/pde/3d
│ ├ ƒ /ru/pde/3d
│ └ ƒ [+6 more paths]
├   /[locale]/plot
│ ├ ƒ /[locale]/plot
│ ├ ƒ /en/plot
│ ├ ƒ /ru/plot
│ └ ƒ [+6 more paths]
├   /[locale]/practice
│ ├ ƒ /[locale]/practice
│ ├ ƒ /en/practice
│ ├ ƒ /ru/practice
│ └ ƒ [+6 more paths]
├   /[locale]/problems
│ ├ ƒ /[locale]/problems
│ ├ ƒ /en/problems
│ ├ ƒ /ru/problems
│ └ ƒ [+6 more paths]
├   /[locale]/problems/[id]
│ ├ ◐ /[locale]/problems/[id]
│ ├ ◐ /en/problems/[id]
│ ├ ◐ /ru/problems/[id]
│ └ ◐ [+6 more paths]
├   /[locale]/problems/number-theory
│ ├ ƒ /[locale]/problems/number-theory
│ ├ ƒ /en/problems/number-theory
│ ├ ƒ /ru/problems/number-theory
│ └ ƒ [+6 more paths]
├   /[locale]/profile
│ ├ ƒ /[locale]/profile
│ ├ ƒ /en/profile
│ ├ ƒ /ru/profile
│ └ ƒ [+6 more paths]
├   /[locale]/settings
│ ├ ƒ /[locale]/settings
│ ├ ƒ /en/settings
│ ├ ƒ /ru/settings
│ └ ƒ [+6 more paths]
├   /[locale]/share/[code]
│ ├ ◐ /[locale]/share/[code]
│ ├ ◐ /en/share/[code]
│ ├ ◐ /ru/share/[code]
│ └ ◐ [+6 more paths]
├   /[locale]/solver
│ ├ ƒ /[locale]/solver
│ ├ ƒ /en/solver
│ ├ ƒ /ru/solver
│ └ ƒ [+6 more paths]
├   /[locale]/solver/ode
│ ├ ƒ /[locale]/solver/ode
│ ├ ƒ /en/solver/ode
│ ├ ƒ /ru/solver/ode
│ └ ƒ [+6 more paths]
├   /[locale]/stats
│ ├ ƒ /[locale]/stats
│ ├ ƒ /en/stats
│ ├ ƒ /ru/stats
│ └ ƒ [+6 more paths]
├   /[locale]/symbolic
│ ├ ƒ /[locale]/symbolic
│ ├ ƒ /en/symbolic
│ ├ ƒ /ru/symbolic
│ └ ƒ [+6 more paths]
├   /[locale]/symbolic/taylor
│ ├ ƒ /[locale]/symbolic/taylor
│ ├ ƒ /en/symbolic/taylor
│ ├ ƒ /ru/symbolic/taylor
│ └ ƒ [+6 more paths]
├   /[locale]/templates
│ ├ ƒ /[locale]/templates
│ ├ ƒ /en/templates
│ ├ ƒ /ru/templates
│ └ ƒ [+6 more paths]
├   /[locale]/units
│ ├ ƒ /[locale]/units
│ ├ ƒ /en/units
│ ├ ƒ /ru/units
│ └ ƒ [+6 more paths]
├   /[locale]/worksheet
│ ├ ƒ /[locale]/worksheet
│ ├ ƒ /en/worksheet
│ ├ ƒ /ru/worksheet
│ └ ƒ [+6 more paths]
├   /[locale]/worksheets
│ ├ ƒ /[locale]/worksheets
│ ├ ƒ /en/worksheets
│ ├ ƒ /ru/worksheets
│ └ ƒ [+6 more paths]
├ ƒ /api/auth/[...nextauth]
├ ƒ /api/graphql
├ ƒ /api/graphql/stream
├ ƒ /api/health
├ ƒ /api/worksheets
├ ƒ /api/worksheets/[id]
├ ○ /manifest.webmanifest
├ ○ /robots.txt
└ ƒ /sitemap.xml


ƒ Proxy (Middleware)

○  (Static)             prerendered as static content
●  (SSG)                prerendered as static HTML (uses generateStaticParams)
◐  (Partial Prerender)  prerendered as static HTML with dynamic server-streamed content
ƒ  (Dynamic)            server-rendered on demand
```

### Counts per marker (scratchpad count2.mjs over the table; one count per route pattern, a grouped pattern takes the marker of its first child line)
- New: 59 route patterns: ƒ 51, ◐ 5, ● 1, ○ 2. Every marker line incl. per-locale children and [+N more]: ƒ 180, ◐ 20, ● 1, ○ 2.
- Old (e2e/deps-1119j/build.log, same script): 59 patterns: ƒ 55, ● 1, ○ 3.
- ◐ (5): /[locale]/[...rest], /[locale]/forum/[id], /[locale]/forum/user/[id], /[locale]/problems/[id], /[locale]/share/[code] (the dynamic-param routes without generateStaticParams). ● 1: /[locale]/opengraph-image/[__metadata_id__] (unchanged). ○ 2: /manifest.webmanifest, /robots.txt (unchanged).
- Changed vs old: /sitemap.xml ○ -> ƒ (app/sitemap.ts:133 `const now = new Date();` used for lastModified at :148; under Cache Components a metadata route that reads the clock is rendered on demand instead of failing; lastModified becomes request time instead of build time). Not fixed in the spike (not a build error; a fix would be `'use cache'` + cacheLife in sitemap.ts, a behaviour decision).
- Do ◐ rows still render at request time? Yes: .next/prerender-manifest.json dynamicRoutes for all 40 locale paths of the 5 ◐ patterns read `"renderingMode":"PARTIALLY_STATIC","routeType":"shell","response":"empty","compute":"dynamic","htmlSize":0`. Over the 452 manifest routes: 441 PARTIALLY_STATIC/empty/dynamic, 8 PARTIALLY_STATIC/empty/dynamic with revalidate 900 (/{locale}/learn, its existing 'use cache'), 1 PARTIALLY_STATIC/complete (/_global-error), 2 STATIC/complete (manifest, robots). Prerendered shells are 0 bytes (wc -c: .next/server/app/en.html 0, en/chaos.html 0, en/forum/[id].html 0): no page serves prerendered content; every page body renders per request behind the root layout's cookies()/headers().
- Builds used: 2 of 6.
- Correction to the sitemap line above: "rendered on demand instead of failing" is my inference about the mechanism; what is observed is only the marker change ○ -> ƒ and the `new Date()` at sitemap.ts:133. Not checked in the installed docs.

## Step 5: changed files (spike.patch, spike-status.txt)
git status --short (also in spike-status.txt):
```
 M apps/web/app/[locale]/layout.tsx
 M apps/web/app/layout.tsx
 M apps/web/i18n/request.ts
 M apps/web/next.config.ts
```
git diff --stat: 4 files changed, 28 insertions(+), 20 deletions(-).
- apps/web/next.config.ts: drop deprecated `experimental.useCache` and its comment; add top-level `cacheComponents: true` and `partialPrefetching: true` (cacheComponents.md:16,29; partialPrefetching.md:36,45); header JSDoc bullet trued.
- apps/web/i18n/request.ts: remove `now: new Date()`, the only sync-IO source of the 408 "unstable value new Date()" paths (metadata evaluates the request config during prerender).
- apps/web/app/[locale]/layout.tsx: `<NextIntlClientProvider now={await getNow()}>` so the 6 client relativeTime consumers keep one server stamp per request, equal on SSR and hydration (the provider no longer gets one from the request config: NextIntlClientProviderServer.js:24-28).
- apps/web/app/layout.tsx: `export const instant = false` on the root layout only, clearing the 81-path "uncached or runtime data during prerendering" error from the cookies()/headers() reads (instant.md:117-119). No page or child layout needed it; the codemod rule was not applied.
- Not run here: unit tests, biome, type-check beyond the build's own typecheck task + "Finished TypeScript" (both passed in build 2). Tree left modified for the browser suite; backup tar for the restore.

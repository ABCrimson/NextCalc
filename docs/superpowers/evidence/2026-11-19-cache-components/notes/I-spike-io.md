# I spike io (part a)

## Step 0
- git status --short before: empty; head 17391b3. git apply spike.patch; after:
     M apps/web/app/[locale]/layout.tsx
     M apps/web/app/layout.tsx
     M apps/web/i18n/request.ts
     M apps/web/next.config.ts

## Step 1: what the installed docs and code say (paths under apps/web/node_modules/next/)
Docs root: dist/docs/01-app/. Export: cache.d.ts:17 `export { io } from 'next/dist/server/request/io'`; server.d.ts:22 `export { connection } from 'next/dist/server/request/connection'`.

io() per render kind (doc quote, then the installed implementation dist/server/request/io.js):
- Build prerender: io.md:8 "To keep it out of the static shell, use `await io()`, which suspends during prerendering." io.md:108 "With Cache Components enabled, awaiting this promise stops prerendering so the code that follows is excluded from the prerender output." Code io.js:45-51: store types 'prerender', 'prerender-client', 'prerender-runtime' -> `makeDynamicHangingPromise(workUnitStore.renderSignal, workStore.route, '`io()`')` ("we consider `io()` to be actual IO if not in a cache scope and we can avoid actually executing anything after it by making it return a hanging promise").
- Request render: io.md:10 "During a request, inside cached scopes, in the browser, and apps without Cache Components (including the Pages Router), calling `io()` resolves immediately." Code io.js:29-44: 'request' -> resolvedIOPromise in production (asyncApiPromises.io when staged; dev instruments it at RenderStage.Dynamic).
- Runtime prefetch (the embedded runtime prerender H-spike-sources.md (a) describes, store type 'prerender-runtime', app-render.js:992): same branch as build prerender, io.js:47 -> hanging promise. io.md:86 "With Partial Prefetching, these APIs [cookies()/headers()] can resolve during runtime prerendering. An uncached read of time or randomness after these APIs can still trigger a prerender error, even inside `<Suspense>`." io.md:88 "Call `await io()` before the synchronous read, or before calling a helper that performs it." io.md:92 "the code after either one is excluded from every prerender, whether the prerender runs at build time or for a prefetch".
- Cached scope: io.md:54 "If `CurrentTime` were rendered inside a "use cache" scope instead, `io()` would be a no-op, the value is captured into the static shell"; io.js:52-58 'cache', 'private-cache', 'unstable-cache' -> resolvedIOPromise ("Caches can contain IO-dependent code like new Date() — it will simply return the value at cache-fill time").
- Browser: io.md:10 (above), io.md:56 "In a Client Component, call `io()` with React's `use` hook"; io.js:81-84 no work store -> resolvedIOPromise; io.js:65 'validation-client' -> resolved.

io() or connection():
- io.md:92 "Unlike `connection()`, `io()` also works inside a "use cache" scope, where it resolves immediately ... Calling `connection()` inside a cache scope throws an error. Outside a cache scope, the two behave the same ... Prefer `io()` over `connection()`, and reach for `connection()` only when you need to wait for a real user request."
- connection.md:85 "With Cache Components, prefer `io()` for excluding content from the static shell. ... Reach for `connection()` only when rendering should wait for a real user request." connection.md:8 its use case is "needs to produce different output per request, such as `Math.random()` or `new Date()`"; connection.md:36 sync DB drivers "call `connection()` before your query".
- Code: connection.js:41-57 throws in 'cache' and 'private-cache' ("we don't consider runtime prefetches as "actual requests" (in the navigation sense), despite allowing them to read cookies"); :63-66 'prerender-runtime' -> hanging promise (same as io()).
- 08-caching.md:331-335 "Operations like `Math.random()`, `Date.now()`, or `crypto.randomUUID()` produce different values each time they execute. ... To generate unique values per request, defer to request time by calling `connection()` before these operations, and wrap the component in `<Suspense>`"; :333 "`performance.now()` is meant for telemetry, so Next.js doesn't treat it as a value to guard". (The caching guide predates io(), v16.3.0 per io.md:114; io.md/connection.md:85 are the newer, more specific word, so io() is the default here and connection() is used only where a real user request is the point.)
- io.md:82 "If an operation already suspends prerendering, such as an uncached `fetch` or async database query inside `<Suspense>`, you don't need an additional `io()` call before it." That covers an async query that suspends; it does not cover a sync read that runs before the first await inside a driver (the Neon WebSocket key, the CSRF token).

instant.md:87 "`instant = false` controls instant-navigation validation. The route still uses prerendering and streaming." (so the root layout's `instant = false` does not stop the runtime prerender).
partialPrefetching.md:51 "Next.js prefetches one reusable App Shell per route ... URL-specific content ... resolves after navigation by default"; :55 "Routes that read `cookies()` or `headers()` produce an App Shell that includes session data. The framework auto-detects this and caches the shell per session on the client."
cachedNavigations: no page in dist/docs mentions it (grep -rn cachedNavigations dist/docs: 0). Code only: dist/server/config.js:1586-1596 "Enable cachedNavigations by default when cacheComponents is enabled. ... Done silently"; :483-484 requires cacheComponents.

What the runtime prefetch leaves out after the remedy: everything after the awaited io()/connection() in that component's subtree becomes a hanging promise in the 'prerender-runtime' store (io.js:47-51), so the embedded runtime prefetch carries the layout/page output up to that point (the nearest Suspense fallback, or a partial result: app-render.js:613-621 "Close the stream gracefully — the navigation still works, we just won't get cached runtime data"), and the code after it runs only in the request render. Concretely: for routes under [locale]/layout.tsx, the runtime prefetch stops at the io() before getNow(), i.e. it contains nothing below that layout's NextIntlClientProvider; for DB pages, nothing from the DB read on.

## Step 2: remedy per site (all `await io()` from 'next/cache', cache.d.ts:17; each with a one-line comment citing io.md:86-88)
Rule that decides every site: io.md:86 (cookies()/headers() resolve in the runtime prerender, so a later uncached read of time or randomness errors "even inside <Suspense>") and io.md:88 "Call `await io()` before the synchronous read, or before calling a helper that performs it." io() over connection(): io.md:92 / connection.md:85 "Prefer io()"; none of these sites needs to wait for a real user request beyond what io() already gives (the code after either is excluded from every prerender, io.md:92), and io() stays safe if a caller is later moved into a cache scope (connection() throws there, connection.js:41-57). Not "use cache": each value is per request (clock stamp, session, per-user rows). io.md:82 (an async query needs no io()) does not apply: the sync read (randomBytes for the WebSocket key, getRandomValues for the CSRF token) runs inside the driver before its first await.
| site | where the call went | sync read it guards |
|---|---|---|
| apps/web/app/[locale]/layout.tsx | before `const now = await getNow();` (comment block rewritten: the old "read here, under the root layout's cookies(), so it runs at request time" was no longer true under the runtime prerender) | next-intl getDefaultNow `new Date()` (H source 1) |
| apps/web/lib/graphql/rsc-client.ts | first line of the registerApolloClient factory, before auth() | @auth/core CSRF getRandomValues (H source 3) and the DB socket of the resolvers' queries; covers gpu-lab (getGalleryWorksheets) and share/[code] (getSharedCalculation), incl. their generateMetadata |
| apps/web/app/[locale]/forum/new/page.tsx | before auth() | CSRF getRandomValues |
| apps/web/app/[locale]/learn/[topic]/page.tsx | before auth() (after the 'use cache' getTopicStaticContent, so the cached part stays above it) | CSRF + the prisma reads that follow |
| apps/web/app/[locale]/worksheets/page.tsx | before auth() | CSRF + listWorksheets |
| apps/web/app/[locale]/problems/page.tsx | ProblemsPage, before the Promise.all that starts all three reads (toManagerFilters, getProblems, getCatalogueStats) | Neon WebSocket randomBytes (H source 4) |
| apps/web/app/[locale]/problems/[id]/resolve-problem.ts | first line of resolveProblem (React cache; shared by page and generateMetadata) | same |
| apps/web/app/[locale]/forum/[id]/page.tsx | first line of getPost (React cache; page + generateMetadata) | same |
| apps/web/app/[locale]/forum/user/[id]/page.tsx | before prisma.user.findUnique | same |
| apps/web/app/sitemap.ts:133 | NOT changed | `new Date()` in a Route Handler. route-handlers (01-getting-started/15-route-handlers.md:126) "Prerendering stops if the GET handler accesses ... non-deterministic operations" and sitemap.md:44 "`sitemap.js` is a special Route Handler": a Route Handler's clock read just ends prerendering (the observed ○ -> ƒ), it is not a runtime-prefetch error (0 sitemap lines in H's census). An explicit io()/connection() would need `async`, which breaks apps/web/app/sitemap.test.ts:10 `const entries = sitemap();` (a file outside this spike's site list). Left as an open question. |

## Step 3: plain production build 1 of 3 (cc/spike3a-build.sh = the export lines + build line of bin/e2e-run.sh; log cc/spike3a-build.log)
- Exit 0. "Tasks:    2 successful, 2 total", "Cached:    0 cached, 2 total". "✓ Compiled successfully in 17.3s", "✓ Generating static pages using 23 workers (553/553) in 7.9s".
- Warnings: the Serwist/turbopack WARNING from the typecheck task (line 9) and the Upstash JSON warns, same as E-spike.md build 2; no "Error: Route" lines.
- Markers (cc/i-count.mjs, one per route pattern; group header takes its first child's marker): 59 patterns, ƒ 51, ◐ 5, ● 1, ○ 2. E-spike.md: 51, 5, 1, 2 (the brief's "(51, 5, 2, 1)" is the same four numbers with ● and ○ in the other order). The same script on spike-build-2.log prints the identical counts and the identical non-ƒ list (◐ [...rest], forum/[id], forum/user/[id], problems/[id], share/[code]; ● opengraph-image; ○ manifest, robots).

## Step 4: browser suite (bash bin/e2e-run.sh cc-spike3a; output e2e/cc-spike3a/)
- build.log: turbo "typecheck: cache hit, replaying logs 03c919a79c43d741", "build: cache hit, suppressing logs 018fe78bc6ca1567", Tasks 2 successful, Cached 2 cached: the .next of Step 3's build (same tree), restored by turbo. error-boundaries.txt: 0. After the run: no LISTENING socket on :3005.
- Census script cc/i-census.mjs (unstable-value lines per route/expression, other error lines normalised, chromium.json walk).
- chromium: expected 417, unexpected 1, flaky 0, skipped 2. Head deps-1119j: 418 / 0 / 2. cc-spike: 416 / 2 / 2. mobile: 6 / 0 / 0 / 0.
- Unexpected (1): density.spec.ts:63 "compact never carries over a client-side navigation from /matrix to /solver" :: "Error: expect(locator).toHaveCount(expected) failed" at spec line 83 (the same test and line as cc-spike's failure 1 in F-spike-browser.md). cc-spike's second failure (line-performance.spec.ts:178, a 120 s timeout) passed here.
- server.log counts (grep -c; e2e/cc-spike3a vs e2e/deps-1119j head vs e2e/cc-spike):
  | line | cc-spike3a | deps-1119j (head) | cc-spike |
  |---|---|---|---|
  | "unstable value" (total) | 0 | 0 | 2635 |
  | per expression | none | none | new Date() 2633, crypto.getRandomValues() 1, require('node:crypto').randomBytes(size) 1 |
  | per route | none | none | 33 routes (H-spike-sources.md table) |
  | prisma:error | 54 | 50 | 64 |
  | "Error: [object ErrorEvent]" (⨯ line) | 2 | 2 | 2 |
  | "Next.js request error" JSON (paths /en/forum/1, /en/problems, digest 3718881842) | 2 | 2 | 2 |
  | GraphQL resolver error forumPosts | 22 | 20 | 22 |
  | GraphQLError "Unexpected error value: { clientVersion: \"8.1.0-dev.12\" }" | 22 | 20 | 22 |
  | "GraphQL request completed" errors:1 / METRICS errors:1 | 22 / 22 | 20 / 20 | 22 / 22 |
  | DEP0169 url.parse() DeprecationWarning | 1 | 1 | 1 |
  | ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL + "pnpm recursive exec failed" (the server being stopped by e2e-serve.sh stop) | 1 + 1 | 1 + 1 | 1 + 1 |
  | total lines | 187 | 177 | 55529 |
  Every remaining error kind is in the head's log too (database unreachable by design); the +2 forumPosts / +4 prisma differences against the head are request-count variation of the /forum visits (not investigated further).

## Step 5
- No "unstable value" line remains, so no --debug-prerender build and no second round. Builds used for part (a): 1 of 3 (plus the turbo-cached replay inside e2e-run.sh).
- Comment truth pass after the suite: the one-line comments said "auth() mints a random CSRF token" / "opens a database socket"; @auth/core mints one only when no csrf cookie is present (H source 3) and the Neon socket is opened once per process (H source 4), so the 8 comments now say "may mint" / "may open" (sed over the 8 files; comment-only). biome check on the 9 edited files and on apps/web/app/[locale] + rsc-client.ts: "No fixes applied".
- Build 2 of 3 (cc/spike3a-build2.log, same script, after the comment edit): exit 0; Tasks 2 successful, Cached 0 cached, 2 total; 553/553; 0 "Error: Route"; markers ƒ 51, ◐ 5, ● 1, ○ 2. The browser suite ran on the tree before this comment-only edit.
- git diff > cc/spike3a.patch; git status --short > cc/spike3a-status.txt. Tree left modified.

## Changed files (vs head 17391b3; the first four are spike.patch, the rest are part (a))
- apps/web/next.config.ts: (spike.patch) cacheComponents: true + partialPrefetching: true, experimental.useCache removed.
- apps/web/app/layout.tsx: (spike.patch) `export const instant = false` on the root layout.
- apps/web/i18n/request.ts: (spike.patch) `now: new Date()` removed from the request config.
- apps/web/app/[locale]/layout.tsx: (spike.patch) `now={await getNow()}` on NextIntlClientProvider; (a) `await io()` before getNow(), comment trued.
- apps/web/lib/graphql/rsc-client.ts: (a) `await io()` first in the registerApolloClient factory, before auth() (covers gpu-lab and share/[code]).
- apps/web/app/[locale]/forum/new/page.tsx: (a) `await io()` before auth().
- apps/web/app/[locale]/learn/[topic]/page.tsx: (a) `await io()` before auth() and the prisma reads.
- apps/web/app/[locale]/worksheets/page.tsx: (a) `await io()` before auth() and listWorksheets.
- apps/web/app/[locale]/problems/page.tsx: (a) `await io()` before the Promise.all of the three reads.
- apps/web/app/[locale]/problems/[id]/resolve-problem.ts: (a) `await io()` first in resolveProblem.
- apps/web/app/[locale]/forum/[id]/page.tsx: (a) `await io()` first in getPost.
- apps/web/app/[locale]/forum/user/[id]/page.tsx: (a) `await io()` before prisma.user.findUnique.
- apps/web/app/sitemap.ts: not changed (Step 2 table).

# Cache Components for apps/web: design

> **Status:** written by the controller under the owner's standing consent of 2026-11-16 ("continue working on this project. Super long horizon here." and "You have full authority to think outside the box and be as creative as you'd like.") and ruling 134 of the Witness S3 run. The owner ratified rulings 89 to 261 and approved executing the plan `docs/superpowers/plans/2026-11-19-cache-components.md` once the dependency wave of 2026-12-01 is green, on 2026-12-01: "All of this is approved except that I want to see the screenshots." and, later the same day, "I saw the screenshots, everything approved." (the Witness S3 ledger, section "Owner ratification, 2026-12-01").
> · **Owner:** the repository owner · **Branch:** `modernize/2026-11-16` (pushed to origin as a backup since `e6f6f6a`, 2026-12-01; no pull request) · **Base:** `17391b3`
> · **Sibling authorities:** `apps/web/AGENTS.md` (the installed Next docs are the API authority), `docs/superpowers/specs/2026-11-16-witness-line-ink-design.md` (the product spec whose pages this touches), `docs/ROADMAP.md` (the row this closes)
> · **Evidence directory (git-ignored):** `.claude/run/2026-11-16/cc/` (files A to P; cited below as `cc/A` and so on; file P holds what the plan's rehearsal in throwaway clones measured on 2026-11-20; the rulings behind this spec and its plan are `cc/rulings.md`, from ruling 161 on)

## 1. Intent

Move `apps/web` off the deprecated `experimental.useCache` flag and onto Next's top-level `cacheComponents` option, with the code written to that model's own idioms, without changing what a visitor sees or weakening the Content-Security-Policy.

"Cache Components" is load-bearing: it is not a rename of the old flag. It turns on prerender validation of every route at build time, keeps the previous route mounted but hidden on navigation (React `<Activity>`), changes what a link prefetches, and removes five route segment config exports. This spec covers all of that, not the one config line.

"Blocking route" is load-bearing too: a route whose document is rendered whole for each request, as every page of this app is today, because its root layout awaits the theme cookie and the CSP nonce header; `export const instant = false` on that layout declares it allowed to block and turns off static-shell validation, without itself making a route dynamic (R7). It is the model's documented opt-out, not a workaround.

## 2. Context: why now

1. Every build prints `experimental.useCache is deprecated. Please use the top-level cacheComponents option instead` (`cc/A` section 1; `next/dist/server/config.js:1148`). The version-16 upgrade guide already calls the flag removed. The house law treats a deprecated path as a defect.
2. The upstream blocker recorded in `docs/ROADMAP.md` is lifted: next-intl issue 1493 closed on 2026-08-04, and the installed next-intl 4.16.3 marks `requestLocale` and `setRequestLocale` deprecated in favour of `next/root-params` (`cc/C` section 1).
3. `@sentry/nextjs` 11.23.0 reads only the top-level option (`buildTime.js:37`); with the old flag its shell-aware tracing and its `use cache` spans are off (`cc/C` section 4).
4. Ruling 134 of the S3 run deferred this migration to its own plan. S3 is closed at `17391b3`; the tree is quiet.

## 3. Goals and non-goals

Goals
- G1. `apps/web/next.config.ts` sets `cacheComponents: true` and an explicit `partialPrefetching`; `experimental.useCache` is gone; the production build prints neither deprecation line.
- G2. The production build, the gate and the whole browser suite are green with the flag on, with every route's rendering mode stated in code and listed in this spec's route table.
- G3. No deprecated next-intl locale API remains (`requestLocale`, `setRequestLocale`): the locale comes from `next/root-params`.
- G4. Every `"use cache"` scope declares its lifetime; a tag exists exactly where something expires it.
- G4b. Everything that reads the session, the database, the clock or randomness during a render says so at the read with `await io()`; the production server logs no prerender error while it serves the browser suite.
- G5. Navigation under `<Activity>` keeps every page correct: no duplicated ids, no leaked global listeners, no stale dialogs, no browser test that passes by seeing a hidden page.
- G6. Docs and comments that describe the caching model are true: the `next.config.ts` header, `docs/ROADMAP.md`, `CHANGELOG.md`, and the comments named in section 6.7.

Non-goals (named, not silently dropped)
- N1. Prerendered static shells for the pages. They need every document to carry no per-request value, and this app's CSP puts a per-request nonce on every inline script. That is the owner's fork (section 11, F1); this slice keeps the nonce and declares the routes blocking.
- N2. A change to the CSP, the proxy, the auth flow or the session model.
- N3. A Turbopack production build. `@serwist/next` injects the service worker through a webpack plugin; the build stays `next build --webpack`.
- N4. A remote cache handler (`"use cache: remote"`, `cacheHandlers`). Nothing in the app has an upstream expensive enough to need one.
- N5. New caching of signed-in data. Session-derived UI stays uncached; `"use cache: private"` is not adopted in this slice.
- N7. The status of unknown pages. At the head an unknown page under a locale answers 200 with the not-found UI (R53). This slice keeps every status as it is (section 10, item 12). Owner of the 200: the page sweep, as a register row.
- N6. The page sweep's visual items and the Witness S4 slice. Their register rows keep their owners.

## 4. Research inputs (graded)

Grades: **A** = observed on this repository on 2026-11-19 by building or running it (a spike; nothing committed, tree restored), or by reading or grepping its tree at `17391b3` (marked "A (read)" or "A (grep)"); rows R60 to R64 were observed on 2026-11-20 in the plan's rehearsal in throwaway clones (`cc/P`), and R64's 16.6.0-canary.3 reading on 2026-12-04 at Task 15's M1 tree on the branch (ruling 511); **B** = read on 2026-11-19 in the installed package (code, types or shipped docs) with file and line (R43's request-render clause was read in canary.58 on 2026-11-20); **C** = an upstream statement read on 2026-11-19 (issue, pull request, vendor blog), not verified here. `N:` = `apps/web/node_modules/next/dist/`; since 2026-12-04 every `N:` cite and every cite into the installed Next docs names its path and line in 16.6.0-canary.4 (re-derived by content on 16.6.0-canary.2, ruling 494; checked with every continuation on 16.6.0-canary.3, which moves no cited line, ruling 498, and on 16.6.0-canary.4, which moves none either, ruling 576), while each reading keeps its date. Every evidence file is under `.claude/run/2026-11-16/cc/` (git-ignored; the plan's Task 2 copies the ones this spec cites into `docs/superpowers/evidence/2026-11-19-cache-components/`).

### 4.1 The flag and what it brings

| # | Fact | Grade | Where |
|---|---|---|---|
| R1 | Installed Next was 16.5.0-canary.56 when the rows of this table were read on 2026-11-19 (then the newest build on any channel; `latest` was 16.4.6). The tree moved to 16.5.0-canary.57 on 2026-11-20 (`c13ee14`); the lane and its hostile check diffed the two installed builds and the release notes and found no change to the proxy, `io()`, `cacheLife`, `instant`, root params, `experimental.useCache`, `cacheComponents`, the webpack build or the development overlay. It moved to 16.5.0-canary.58 the same day (`fd23cbc`). Against canary.57 the installed `app-render.js`, `config-shared.js`, its types, the route-message module and the whole `dist/docs` tree are byte-identical and `config.js` differs in its version string only; of the 119 installed-file cites of this spec, its plan and the rehearsal note, 118 hold at the same lines and one moved (6.4, `use-cache-wrapper.js`). The migrated tree and the base were measured again on canary.58 and read the same (`cc/P` section 11). | B | `cc/A` section 8; commits `c13ee14`, `fd23cbc`; `cc/P` section 11 |
| R2 | `experimental.useCache` is deprecated, still read; it warns on every build while `cacheComponents` is off, and warns differently ("no longer needed") if both are set. Only deleting it silences both. | B | `N:server/config.js:1137-1157` |
| R3 | `cacheComponents: true` with `partialPrefetching` unset logs a warning; the installed docs pair `cacheComponents: true` with `partialPrefetching: true` and say `false` is only for migrating an older Cache Components app. | B, A | `N:docs/.../cacheComponents.md:16-29`; `cc/D` build 1 |
| R4 | Flipping the flag alone fails this build on 489 of 553 paths, two kinds: `new Date()` in `apps/web/i18n/request.ts:39` (408 paths, reached from every `generateMetadata` that calls `getTranslations`) and `await cookies()` in `apps/web/app/layout.tsx:133` (81 paths). | A | `cc/D` build 2 |
| R5 | `next build --debug-prerender` lists every failing path instead of stopping at the first; it is for iteration only. | B, A | `N:docs/app/api-reference/cli/next.md:329-347`; `cc/D` |
| R6 | Four edits in four files make the plain production build pass (553 of 553 pages): the config change, removing `now` from the request config, passing `now` to the client provider from the locale layout, and `export const instant = false` on the root layout only. | A | `cc/E`, `cc/spike.patch` |
| R7 | `instant = false` on the root layout turns off static-shell validation for the whole app; it does not turn off the development-only navigation insights for child pages; it never clears a synchronous IO error such as `new Date()`; and it does not force a route to be dynamic ("a genuinely prerenderable route still ships a static shell"). Every route here renders per request because the root layout awaits `cookies()` and `headers()`, not because of the declaration. | B | `N:docs/.../route-segment-config/instant.md:75, 99-101`; `migrating-to-cache-components.md:84, 101` |
| R8 | Route table with the spike: 51 `ƒ`, 5 `◐`, 2 `○`, 1 `●` (before: 55, 0, 3, 1). The five `◐` rows are the dynamic-parameter routes without `generateStaticParams` (`[...rest]`, `forum/[id]`, `forum/user/[id]`, `problems/[id]`, `share/[code]`); their shells are empty (prerender manifest: response "empty", compute "dynamic", htmlSize 0), as are the shells of the `ƒ` pages (441 of the 452 manifest routes are PARTIALLY_STATIC, empty, dynamic: `cc/E`). `/sitemap.xml` moves from `○` to `ƒ` because `app/sitemap.ts:133` reads the clock. | A | `cc/E` |
| R9 | With the spike the whole chromium suite runs 416 expected, 2 unexpected, 2 skipped (head: 418, 0, 2); Mobile Chrome 6 of 6; no Content-Security-Policy failure, no strict-mode duplicate, no offline failure. | A | `cc/F`, `e2e/cc-spike/chromium.json` |
| R10 | Unexpected 1: `density.spec.ts:63` finds one `[data-density]` element after a client navigation from `/matrix` to `/solver`, where the head finds none: the previous route stays mounted, hidden. | A (the failure), B (the mechanism; its role in this failure is inferred: `cc/F` took no DOM dump) | `cc/F`; `N:docs/.../cacheComponents.md:47-61` |
| R11 | Unexpected 2: `line-performance.spec.ts:178` (the never-gating STIX case) timed out at 120 s; cause not established. | A | `cc/F` |
| R12 | Segment config exports that the flag forbids (`dynamic`, `dynamicParams`, `revalidate`, `fetchCache`, `runtime`, `experimental_ppr`): none exist in `apps/web` or the packages. | A (grep), B (the rule) | `cc/B` section 3; `N:docs/.../route-segment-config/index.md:25` |
| R13 | No codemod rewrites the config key; `cache-components-instant-false` adds the opt-out to every page, layout and default file that is not a `'use client'` or `'use server'` module. | B (installed `codemods.md`), C (the `@next/codemod` 16.5.0-canary.56 tarball, read, not installed) | `cc/A` section 7 |
| R14 | `revalidateTag` requires a second argument in the installed types; `updateTag` works only in Server Actions; `revalidatePath` is unchanged. The app calls `revalidatePath` 9 times and the other two never. | B, A (grep) | `N:server/web/spec-extension/revalidate.d.ts:17-43`; `cc/B` section 4b |
| R15 | On navigation the previous route stays mounted in `<Activity mode="hidden">`: state, form values and scroll persist, effects are cleaned up on hide and re-created on show, hard-coded ids can collide, tests see hidden elements. | B | `N:docs/app/guides/preserving-ui-state.md:17-421` |
| R16 | With Partial Prefetching a `<Link>` prefetches the route's App Shell; for a route that reads cookies or headers the shell is session-specific and cached per session on the client. | B | `N:docs/.../partialPrefetching.md:48`; `adopting-partial-prefetching.md:73-79, 87` |
| R52 | The build with the flag prints: "Both Cache Components and Partial Prefetching will be enabled everywhere in the next major release, and the old configurations will be removed." | A | `cc/D` build 1 (`cc/build-cc.log:20`) |

### 4.2 The nonce

| # | Fact | Grade | Where |
|---|---|---|---|
| R20 | The policy is strict: `script-src 'self' 'nonce-<per request>'` (plus `'unsafe-eval'` in development only), set in `apps/web/proxy.ts:37-75` through nosecone 1.16.0; the root layout reads the nonce from the request header and puts it on two inline theme scripts. | A (read) | `cc/G` section 3; `apps/web/app/layout.tsx:141-165` |
| R21 | The installed guide: "When you use nonces in your CSP, all pages must be dynamically rendered" and "Partial Prerendering (PPR) is incompatible with nonce-based CSP since static shell scripts won't have access to the nonce". | B | `N:docs/app/guides/content-security-policy.md:169-175` |
| R22 | A prerendered shell cannot carry a nonce: the nonce is read from the request header, and at build prerender there is no request. | B | `N:server/app-render/get-script-nonce-from-header.js:24-45`; `app-render.js:5181-5186` |
| R23 | The hash-based alternative (`experimental.sri`, `script-src 'self'`) covers external script files only; inline flight scripts get no integrity and are blocked; the option that would hash them (`experimental.inlineScriptHashes`) is an open pull request and is not in the installed build. | B, C | `N:server/app-render/required-scripts.js:32-43`; next.js issue 95354, PR 98332 |
| R24 | Upstream's open docs change recommends, for the guide's nonce policy, "disabling Cache Components and opting the affected pages into dynamic rendering"; "Request-time framework scripts can receive the nonce, while scripts already in a prerendered shell are not rewritten"; "`connection()` does not remove the shell with Cache Components enabled". This slice keeps the flag and departs from the first clause on purpose (section 11, F0): every route is blocking, so no route serves a non-empty shell (R8, R25). | C | next.js PR 101381 (`cc/G` section 2, `G-csp.md:16`) |
| R25 | With every route blocking and the flag on, every script the browser suite needed ran under the unchanged policy (R9). | A | `cc/F` |
| R60 | The suite of R25 never checked every document. `e2e/csp.spec.ts` (section 7) fails 4 of its 106 cases at the head, before any migration: `/en/forum` and `/de/forum` carry Apollo's server-data inline script without the nonce (the integration's `extraScriptProps` is not set; the browser refuses the script and the client fetches again, so nothing visible breaks), and `/en/worksheet` and `/de/worksheet` report an `eval` because zod 4.6.7 probes `new Function("")` when the first object schema is built in the browser (zod falls back to its interpreted parser; the page loses nothing). With the nonce passed to the provider and `z.config({ jitless: true })` in the browser, all 106 cases pass and the whole suite reads 528 expected, 0 unexpected. | A | `cc/P` sections 1 and 2 |

### 4.3 The libraries

| # | Library (installed) | Fact | Grade | Where |
|---|---|---|---|---|
| R30 | next-intl 4.15.3 (latest) | Supports Cache Components through `next/root-params` (Next 16.3+); `requestLocale` in `getRequestConfig` and `setRequestLocale` are `@deprecated` in the installed types. | B, C | `node_modules/next-intl/dist/types/server/react-server/getRequestConfig.d.ts:28`; `RequestLocaleCache.js:15-20`; next-intl issue 1493 (closed 2026-08-04) |
| R31 | next-intl | Without a pinned locale every server-side locale read calls `headers()`. The request config's default `now` is `new Date()`. | B | `RequestLocale.js:8-34`; `getDefaultNow.js:5` |
| R32 | Next | A root parameter is a dynamic segment above the root layout. Here the root layout is `app/layout.tsx`, above `[locale]`, so `locale` is not a root parameter today. Root parameters do not work in Route Handlers or Server Actions. | B, C | `N:docs/.../next-root-params.md:16, 32, 42`; next-intl blog "nextjs-root-params" |
| R33 | next-auth 5.0.0-beta.32 (newest beta) | No upstream statement. `auth()` in a Server Component reads `headers()`; 3 pages and the RSC Apollo client factory call it. | B | `node_modules/next-auth/lib/index.js:60, 106`; `cc/C` section 2 |
| R34 | @sentry/nextjs 11.15.0 (latest) | First-class support, keyed on the top-level option only. | B | `build/cjs/config/withSentryConfig/buildTime.js:37` |
| R35 | @serwist/next 10.0.0-preview.14 (newest preview) | A webpack plugin only; no server hook. The app precaches `/{locale}/~offline`. | B | `cc/C` section 3 |
| R36 | @apollo/client 4.4.0-alpha.1, client-integration-nextjs 0.14.5 | No upstream statement; no request or clock read in the packages. The app's RSC client calls `auth()`. | B | `cc/C` section 5 |
| R37 | @vercel/analytics, @vercel/speed-insights | Client components wrapped in their own `<Suspense>`. | B | `cc/C` section 6 |

### 4.4 What the spikes showed about request time

| # | Fact | Grade | Where |
|---|---|---|---|
| R40 | With the flag and Partial Prefetching on, the production server runs a second render pass while it answers a request: the embedded runtime prefetch (render kind `prerender-runtime`). `experimental.cachedNavigations` is switched on by the flag and spawns it. `instant = false` does not stop it. | B | `N:server/config.js:1626-1636`; `N:server/app-render/app-render.js:595, 973, 2130-2165`; `cc/H` step 5 |
| R41 | In that pass `cookies()` and `headers()` resolve, so a later synchronous read of the clock or of randomness logs `Next.js encountered the unstable value ... while prerendering`. The response is still served (status 200); the pass's result is dropped. | A, B | `cc/H` step 3 (16 of 16 sample paths 200, on spike2's `--debug-prerender` build); `app-render.js:614-622, 1047-1051` |
| R42 | With only the four edits of R6 the browser suite leaves 2635 such lines in the server log (head: 0): 2633 from next-intl's `getNow()` in the locale layout (`cache(() => new Date())`), 1 from `@auth/core` minting a CSRF token inside `auth()` (`crypto.getRandomValues`), 1 from the Neon driver opening its WebSocket (`randomBytes`). | A | `cc/H` steps 1 and 4; `e2e/cc-spike/server.log` |
| R43 | `await io()` (`next/cache`) is the documented remedy: "Call `await io()` before the synchronous read, or before calling a helper that performs it"; both `io.md` and `connection.md` say to prefer `io()`. It is a hanging promise in a build prerender and in the runtime prefetch, and resolves at once inside a cached scope and in the browser; in the production request render it resolves at once under this slice's config, `experimental.cachedNavigations: false` (6.1, R62): the request render is then not staged, the request store holds no staged promise, and `io()` returns a resolved one (`N:server/app-render/app-render.js:2130, 3051-3053`; `N:server/request/io.js:41-44`; read in canary.58 on 2026-11-20; lines of 16.6.0-canary.4). In the flag's default form, which is what the flag does when the option is left out (`N:server/config.js:1634-1636`), the request render is staged and `io()` resolves when the render reaches its dynamic stage (`app-render.js:2148`; `:3748` `io: delayUntilStage(Dynamic)`). In either form everything after an `await io()` is left out of the runtime prefetch. | B | `N:docs/app/api-reference/functions/io.md:55-65`; `connection.md:65`; `N:server/request/io.js:45-84` |
| R44 | With `await io()` before the clock read, before each `auth()` reached from a Server Component and before each page's first database read (8 more files), the suite leaves 0 such lines; chromium 417 expected, 1 unexpected (R10), 2 skipped; every other error kind in the log is also in the head's log (the database is unreachable on purpose). | A | `cc/I`, `cc/spike3a.patch`, `e2e/cc-spike3a/` |
| R45 | Placed in the locale layout above the providers, `io()` leaves everything below that layout out of every runtime prefetch. | B | `cc/I` open question 1; `io.js:47-51` |
| R46 | A nested client-side `IntlProvider` inherits `messages`, `formats`, `timeZone` and `now` from its parent when they are not passed. | B | `node_modules/.pnpm/use-intl@4.15.1*/node_modules/use-intl/dist/esm/development/react.js` (`function IntlProvider`: `now: now || prevContext?.now`) |
| R47 | The locale can come from `next/root-params`: with `app/layout.tsx` removed and `<html>` in `app/[locale]/layout.tsx`, the request config reading `await locale()` and every `setRequestLocale` gone, the plain build exits 0 (553 of 553 pages; with `app/layout.test.ts` set aside, the one file that fails the typecheck because it imports the removed module) and the suite runs 416 expected, 2 unexpected (R10, R11), 0 "unstable value" lines, no next-intl error. | A | `cc/J`, `cc/spike3b.patch`, `e2e/cc-spike3b/` |
| R48 | No server-side next-intl call exists in a Route Handler, a Server Action, a metadata route or the proxy, where root parameters throw; `generateMetadata` and `generateViewport` can read them. | A (grep), B | `cc/J`; `N:server/request/root-params.js:25-40, 65-113` |
| R49 | With no `app/layout.tsx`, a URL outside every root layout gets Next's built-in 404 page (`/_not-found` becomes `○`): no theme, no fonts, English. `experimental.globalNotFound` with `app/global-not-found.tsx` is the documented alternative. | A, B | `cc/J`; `N:docs/.../not-found.md:35-57` |
| R50 | The restructure fails 8 test files: 7 tests, plus `app/layout.test.ts`, which cannot import its module. They import `app/layout`, assert `setRequestLocale`, or read `app/layout.tsx` as text. It also breaks two scripts that rewrite that file (`scripts/favicon-rewrites.ts`, `scripts/generate-favicons.ts`). | A | `cc/J` (vitest: 3317 passed, 7 failed) |
| R51 | Route table after both changes: 59 patterns: 50 `ƒ`, 5 `◐`, 3 `○`, 1 `●`. | A | `cc/J` build 3 |
| R53 | HTTP statuses are the same at the head and on the restructured tree for eleven probe URLs. Unknown pages under a locale answer 200 at both (`/en/no-such-page`, `/en/forum/user/nonexistent`, `/en/problems/nonexistent`, `/en/share/nonexistent-code`, `/en/learn/nonexistent-topic`). `/xx/matrix` answers 307 to `/en/xx/matrix`, then 200. `/wasm/nope` and `/favicons/nope.png` answer 404 at both, but their body changes from the app's 404 page to Next's `<html id="__next_error__">` document with no `lang` and no `<title>`. | A | `cc/L` steps 1 and 3 |
| R61 | The spike of R53 measured the head and the restructured tree, not the state between. With the flag on and `app/layout.tsx` still the root layout, `/wasm/nope` and `/favicons/nope.png` answer 200, not 404: the built-in not-found route renders through the blocking root layout, the response is postponed, and the status is sent before `notFound` can set it. The 200 carries the asset path's headers (`/wasm/nope`: `Content-Type: application/wasm`, `Cache-Control: public, max-age=31536000, immutable`). On the restructured tree both answer 404 again and the eleven statuses equal the head's. | A | `cc/P` section 4 |
| R62 | The cost of R40's embedded runtime prefetch, measured locally against the head (50 requests per route, each build measured twice). As the flag ships (`cachedNavigations` on): the whole response of `/en` takes 28.5 to 28.8 ms against 10.5 to 10.7 ms; the document is 145 KB gzipped against 76 KB, because the second render's whole Flight stream is put into the payload (189 KB decoded); server time per document with 8 requests in flight is 12 to 13 ms against 7 to 8; a navigation request takes 46 ms and 14.5 KB against 2.5 ms and 6.1 KB. With `experimental.cachedNavigations: false`: whole response +3 to +4% against the head, document +0.3%, navigation 2.5 ms and 7.1 KB; the route table, the CSP spec (106 of 106) and the server log are unchanged, and Partial Prefetching stays on. Under the flag curl's first byte is the response headers (3.5 ms), sent before any HTML, so a first-byte measure cannot see any of this. The option is experimental, absent from the installed docs, and marked for removal once the behaviour is unconditional. Measured on Windows; not on Linux. | A | `cc/P` section 6; `N:server/app-render/app-render.js:402-403, 595-622, 2161-2209`; `N:server/config.js:1626-1636` |
| R63 | With `cachedNavigations` off a missing `await io()` prints nothing. Probe: one guarded site with its `io()` removed, and an argument-less `new Date()` planted after `cookies()` in a Server Component; a document request, a link's prefetch request and a client navigation each leave 0 "Next.js encountered" lines with the option off, where the default form leaves 1 on the document request for both probes and 1 on the navigation for the planted read. In production only the runtime-prefetch render prints these lines. The build reports no prerender error for either probe. The site's order test catches the first probe and the forbidden-pattern test's clock rule the second. | A | `cc/P` section 7; `N:server/app-render/app-render.js:1047-1051, 1695-1697` |
| R64 | At the M1 tree (the flag on, the locale layout, the pages and the generated metadata still awaiting `params`) `next dev` on next 16.6.0-canary.3 prints four navigation insights: `Route "/[locale]": Next.js encountered URL data during prerendering or a navigation` twice (`app/[locale]/layout.tsx:62`), ``Route "/[locale]/forum": Next.js encountered URL data in `generateMetadata()` `` (Next's generated metadata wrapper for `app/[locale]/opengraph-image.tsx`) and `Route "/[locale]/learn": Next.js encountered URL data during prerendering or a navigation` (`app/[locale]/locale-params.ts:11`); on next 16.5 it printed the `/[locale]/learn` line alone. They are the installed build's URL-data insights, not request-time errors: the root layout's `instant = false` does not silence them (R7) and F6 leaves the insights on. From M2 on, where root parameters replace the awaited `params` (6.5), the development server is expected to print none: 0 at M2, M3 and the close (a metadata line that outlives 6.5 is ruled at M2, ruling 511 (b)). The production server's log of the same tree holds no such line. | A | `cc/P` section 10; ruling 511; `N:server/app-render/blocking-route-messages.js:145, 160` |
| R54 | With the build date in a separate `buildEnv` export of `lib/stack-env.ts`, spread into `env` beside `stackEnv`, and `sitemap.ts` reading `process.env['BUILD_DATE']`, the build exits 0 and `sitemap.xml` is `○` again. Route table: 59 patterns: 49 `ƒ`, 5 `◐`, 4 `○`, 1 `●`. Every `lastmod` is the one build timestamp. | A | `cc/L` step 2; `cc/spike4.patch` |
| R55 | After the restructure, the language menu's soft switch (`router.replace(pathname, { locale })`) breaks the document. With no theme cookie, `data-theme` is removed from `<html>` and does not come back. The document holds two `#main-content` elements, one of them `display: none`. Each inline theme script appears twice in `<head>`. `html[lang]` does follow the switch, and no Content-Security-Policy violation and no page error fires. | A | `cc/L` step 4; `e2e/cc-spike4/` |
| R56 | With the switch as a document navigation (`window.location.assign(getPathname({ href: pathname, locale }))`), the same measurements are clean in both directions: `html[lang]` follows, one `<html>`, one `#main-content`, none hidden, `data-theme` kept (`light` with no cookie, `dark` with the `theme=dark` cookie), two inline theme scripts, 0 violations, 0 page errors, 0 "unstable value" lines in the server log. `getPathname` is already exported (`i18n/navigation.ts:4`). The typecheck exits 0 after the build regenerates `.next/types`. | A | `cc/N` test B; `cc/spike5.patch`; `e2e/cc-spike5/` |
| R57 | An ordinary soft navigation on the restructured tree keeps the frame single: one `<html>`, one `<main>`, one `#main-content`, `data-theme` kept, two inline theme scripts, through three navigations and one `goBack()`. The route that was left stays mounted and hidden: `[data-density]` is present once and visible zero times after leaving `/matrix`, and the id `examples-heading` occurs twice (`matrix/page.tsx:109`, `solver-content.tsx:234`). | A | `cc/N` test A |
| R58 | `export const ensureStatic = false` on the root layout is not a build guard against a static shell. The installed doc says it "keeps the route's normal rendering behavior and fails the build if another segment sets 'shell', 'prefetch', or 'navigation'", and the code resolves it to the same level as `'auto'`. The build with it exits 0 with the same route table, the five `◐` routes included. | A, B | `cc/L` step 5; `N:docs/.../route-segment-config/ensureStatic.md:44, 109`; `N:server/app-render/segment-config/ensure-static.js:36-42, 91-93` |

## 5. Architecture

```
request
  │
  ▼
proxy.ts ── nonce CSP (nosecone) · locale routing (next-intl) · protected-route check (next-auth)      unchanged
  │
  ▼
app/[locale]/layout.tsx  ← the root layout; [locale] is a root parameter
  │   export const instant = false      allowed to block; no static-shell validation (R7)
  │   reads: theme cookie, CSP nonce    request data, allowed by the declaration
  │   <html lang={locale}> <head> two nonce'd theme scripts </head>
  │   NextIntlClientProvider · MotionProvider · ApolloWrapper · AuthSessionProvider · Navigation
  ▼
segment layout → page
  │   deterministic part: translations, static content, 'use cache' scopes       in every render pass
  │   ── await io() ──────────────────────────────────────────────────────────── the request-time line
  │   request part: auth(), database and GraphQL reads                            request render only
  ▼
client components: relative times read the browser's clock after hydration
```

**Principle.** Every document is rendered for its request. Code above an `await io()` is deterministic and may run in any render pass; code that reads the session, the database, the clock or randomness sits below an `await io()` placed in the function that does the read. Nothing reads the clock on the server on behalf of the client.

The three render passes and what each sees (R40 to R43):

| Pass | When | `cookies()`, `headers()`, root params | `await io()` | A clock or random read above `io()` |
|---|---|---|---|---|
| Build prerender | `next build` | root params only; `cookies()` and `headers()` never resolve | never resolves | build error |
| Request render | each request | resolve | resolves at once with `experimental.cachedNavigations: false`, this slice's config; at the render's dynamic stage in the flag's default form, when the option is left out (R43) | allowed (this pass is the request) |
| Runtime prefetch | with this slice's config, only a request that asks for a runtime prefetch (none of R63's requests did, a link's prefetch included); in the flag's default form, which this slice switches off (6.1, R62), also each request, beside the request render (R40) | resolve | never resolves | logged error, result dropped |

Toolchain pins are the repository's (the sweep at the head: 95 pins, 0 behind, 7 held). This slice adds no dependency.

## 6. Per-layer designs

### 6.1 Config (`apps/web/next.config.ts`)

```ts
const nextConfig: NextConfig = {
  // ...
  // Cache Components: prerender validation at build time, the 'use cache'
  // directive, Activity-preserved navigation. Every route of this app is a
  // blocking route (see `instant = false` on the root layout), because the CSP nonce is
  // per request. `partialPrefetching` is set explicitly, as the installed
  // cacheComponents.md requires.
  cacheComponents: true,
  partialPrefetching: true,

  experimental: {
    // (no useCache)
    // Off since 2026-11-20 (K2): cacheComponents turns it on by default, and then
    // every response renders twice to embed a runtime prefetch in its payload.
    // Whole response of /en: 28.5 to 28.8 ms on, 10.9 to 11.0 ms off, base 10.5
    // to 10.7 ms. Re-measure at every Next bump: the option goes when the behaviour
    // becomes unconditional, next/dist/server/config.js:1634.
    cachedNavigations: false,
    optimizePackageImports: [/* unchanged */],
  },
};
```

Nothing else in the file changes: the wrappers (`withSentryConfig(withSerwist(withNextIntl(nextConfig)))`), `reactCompiler`, `images`, `headers()`, `redirects()` and the webpack production build stay.

### 6.2 The clock

No server code reads the clock for rendering.

1. `apps/web/i18n/request.ts` returns no `now`. (It is evaluated in every pass, including metadata during the build prerender: R4.)
2. No provider receives `now`. Relative times become a client concern with one owner:

```tsx
// apps/web/lib/time/use-now.ts
'use client';
/**
 * The browser's clock as an external store: `null` on the server and during
 * hydration, then the current time, ticking once a minute while anything
 * subscribes. One timer for the whole page. getSnapshot returns the stored
 * Date object unchanged between ticks (a new Date on every call never
 * settles). When the last subscriber leaves, the timer stops and the stored
 * time is kept; the first subscriber after that refreshes it. A page that
 * Activity shows again therefore renders the kept time at once (no flash of
 * the absolute date) and then the current one.
 */
export function useNow(): Date | null;

// apps/web/components/ui/relative-time.tsx
'use client';
/**
 * Renders <time dateTime={iso}>. Before the browser's clock is known it shows
 * the absolute date in the request locale (UTC, the app's fixed zone); after,
 * the relative form ("3 hours ago"), kept current by useNow(). The absolute
 * form is always in the title attribute. An instant the Date constructor
 * cannot parse renders nothing and never throws; an instant after the
 * browser's clock is read as now.
 */
export function RelativeTime(props: { date: Date | string | number; className?: string; style?: Intl.RelativeTimeFormatStyle; title?: string }): ReactElement | null;
// style is passed through to format.relativeTime(date, { now, style }); title
// overrides the default absolute title (profile-overview keeps its
// hour-and-minute title and drops its own <time>).
```

`useNow` is built on `useSyncExternalStore(subscribe, getSnapshot, () => null)`: the server snapshot is `null`, so the server and the hydrating client render the same absolute date and no effect sets state. The six client call sites of `format.relativeTime(date)` (`components/profile/profile-overview.tsx:421`, `components/forum/post-card.tsx:199`, `components/forum/comment-thread.tsx:128`, `app/[locale]/forum/[id]/post-detail-client.tsx:363`, `app/[locale]/forum/user/[id]/user-profile-client.tsx:177`, `app/[locale]/worksheets/worksheets-page-client.tsx:142`) render `<RelativeTime>` (or call `format.relativeTime(date, now)` with `now` from `useNow()` where the string is interpolated into a message, falling back to `format.dateTime(date, { dateStyle: 'medium' })` while `now` is `null`; the request config defines no named formats, so a name such as `'short'` throws MISSING_FORMAT). `RelativeTime`'s absolute form uses the same options. The one server call site (`app/[locale]/gpu-lab/page.tsx:213`, which builds an `updatedLabel` string) passes the date to the card as an ISO string, and the card renders a client `UpdatedLabel` that returns `t('updated', { time })` from `useTranslations('gpuLab')`, with `time` from `format.relativeTime(date, { now })` once `useNow()` is known and from `format.dateTime(date, { dateStyle: 'medium' })` before. The eight `gpuLab.updated` messages are unchanged (`t.rich` cannot put a component in the `{time}` argument: use-intl `TranslationValues.d.ts:2-5`).

Behaviour change, deliberate (section 11, F8): a relative time shows the absolute date until hydration, then the relative form, and it keeps counting. Today it is stamped once per request and frozen. Under Activity a frozen stamp would be wrong for a page shown again later (R15).

3. `app/sitemap.ts:133` stops reading the clock at render: `lastModified` (set for the two paths in `dynamicContentPaths`) is the build's date, a constant exported from `lib/stack-env.ts` as its own object (`export const buildEnv = { BUILD_DATE: new Date().toISOString() } as const`), spread beside `stackEnv` in `next.config.ts` (`env: { ...stackEnv, ...buildEnv }`) and read once when the config loads. It does not join `stackEnv`, whose contract tests require exactly one semver value per badge (`test/contracts/stack-versions.test.ts:89-101`; the test checks only `...stackEnv`, `:119-121`). The module header ("Build-time `env` map for the homepage hero badges") is widened in the same commit. `sitemap.ts` reads `new Date(process.env['BUILD_DATE'])` and stays synchronous, so `sitemap.test.ts:10` is unaffected. The route stays static (`○`) and the value is what it is at the head, where the static route froze the build-time clock (R8).

Fallback if a call site cannot take the client form (K7 in section 9): the spike's proven arrangement, `await io()` then `getNow()` in the locale layout with `now` passed to the provider (R44), at the cost R45 names.

### 6.3 The blocking declaration and the request-time line

`app/[locale]/layout.tsx` (the root layout after 6.4; `app/layout.tsx` until then):

```ts
// Every document of this app is rendered for its request: the CSP nonce in
// <head> and the theme cookie on <html> are per request, and a prerendered
// shell cannot carry a nonce (installed content-security-policy.md:169-175).
// On the root layout this turns off static-shell validation for the whole app
// (installed .../route-segment-config/instant.md:99-101).
export const instant = false;
```

`await io()` goes in the function that does the read, as its first statement or directly before the read, each with a one-line comment that names what is read. The sites the spike proved (R44; `cc/spike3a.patch` is the reference text, minus its locale-layout hunk, which 6.2 replaces):

| File | Before | Guards |
|---|---|---|
| `lib/graphql/rsc-client.ts` (the `registerApolloClient` factory) | `auth()` | the session read and the resolvers' database socket; covers `gpu-lab` and `share/[code]`, pages and metadata |
| `app/[locale]/forum/new/page.tsx`, `learn/[topic]/page.tsx`, `worksheets/page.tsx` | `auth()` | the CSRF token `@auth/core` may mint |
| `app/[locale]/problems/page.tsx` | the `Promise.all` (two database reads, two `getTranslations`) | the database socket |
| `app/[locale]/problems/[id]/resolve-problem.ts` (`resolveProblem`) | first statement | the database read, page and metadata |
| `app/[locale]/forum/[id]/page.tsx` (`getPost`) | first statement | the database read, page and metadata |
| `app/[locale]/forum/user/[id]/page.tsx` | `prisma.user.findUnique` | the database read |

In `learn/[topic]/page.tsx` the `'use cache'` call stays above the line and the session read below it. Route Handlers and Server Actions need no `io()`: neither gets a runtime prefetch. A Server Action runs only for a request, and a `GET` Route Handler that reads the clock, randomness or request data stops prerendering at build and runs per request instead of failing (installed `app/getting-started/route-handlers.md:65-100`; the spike's `/sitemap.xml` moved from `○` to `ƒ`).

Known limit: the browser gates run with the database unreachable, so a read that executes only when data is present is seen by no gate. The plan carries a census of clock and randomness reads in client modules (its section E9, A5); a render-path row becomes a register row unless the server log shows a line for it, and the first deploy's logs are checked for those rows (K8).

With `experimental.cachedNavigations: false` (6.1) the production server does not run the render that prints these lines for any request this app makes (a document request, a link's prefetch, a client navigation: R63), so on the shipped config the server-log gate cannot see a missing `io()` or a clock read after `cookies()` (R63). The rule is enforced three ways: by each listed site's order test (the `io()` call precedes the read), by the forbidden-pattern test's clock and randomness rules (section 7), and by one whole browser run per milestone on a build of the same tree with the `cachedNavigations` line removed, where the server-log gate (section 10, item 4) reads what the flag's default form prints. What no per-task gate sees: a missing `io()` in front of a library's own read at a site that is not listed; under the option it costs nothing (`io()` resolves at once in a request render, R43); only a milestone's default-form run sees it, on a route the browser suite visits, and it matters on the day the option goes (K9). The log gate is needed because the build cannot see these reads (the root layout awaits `cookies()` and `headers()`, so the build prerender never reaches them: `cc/H` step 5c). The existing browser suite never renders `share/[code]`, `forum/user/[id]` or `learn/[topic]` (`e2e/share.spec.ts:8` skips without auth env, `forum-detail.spec.ts:9` excludes `/forum/user`, `learn.spec.ts:5` visits `/learn` only), and the new `e2e/csp.spec.ts` loads the same four URLs but asserts no status, so a new `e2e/request-time.spec.ts` loads `/en/share/nonexistent-code`, `/en/forum/user/nonexistent`, `/en/learn/<first slug of TOPICS>` and `/en/problems/nonexistent`; each reaches its guarded read (the three unknown ids before `notFound()`), and pins the status and what the body renders (section 7; ruling 490).

### 6.4 The locale from root parameters

`app/layout.tsx` is removed; `app/[locale]/layout.tsx` becomes the root layout, so `[locale]` is a root parameter (R32, R47). `cc/spike3b.patch` is the reference text. In outline:

```tsx
// app/[locale]/layout.tsx
import '../globals.css';
export const instant = false;
export function generateStaticParams() { return routing.locales.map((locale) => ({ locale })); }
export async function generateViewport(): Promise<Viewport> { /* moved unchanged: reads the theme cookie */ }
export async function generateMetadata({ params }): Promise<Metadata> {
  // BASE_METADATA is the object app/layout.tsx exported as `metadata`; a
  // segment cannot export both forms.
  return { ...BASE_METADATA, openGraph: { /* per-locale, as today */ } };
}
export default async function RootLayout({ children, params }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  // theme cookie, CSP nonce: moved unchanged
  return (
    <html lang={locale} className={fontVariableClasses(locale)} suppressHydrationWarning /* data-theme */>
      <head>{/* the two nonce'd theme scripts, moved unchanged */}</head>
      <body className="antialiased" suppressHydrationWarning>
        <NextIntlClientProvider>{/* JSON-LD, skip link, providers, Navigation, <main> as today */}</NextIntlClientProvider>
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
```

```ts
// i18n/request.ts
import { locale as rootLocale } from 'next/root-params';
export default getRequestConfig(async ({ locale: explicit }) => {
  // An explicit locale (getTranslations({ locale })) wins; otherwise the URL's.
  const requested = explicit ?? (await rootLocale());
  if (!hasLocale(routing.locales, requested)) notFound();
  // messages as today; timeZone: 'UTC'; no `now`
});
```

Consequences, all in this slice:
- Every `setRequestLocale` call and import goes (five files). Every page that takes `params` keeps `await localeFromParams(params)`, including the three (`page.tsx`, `complex/page.tsx`, `learn/page.tsx`) that no longer use the value: the call keeps the unknown-locale 404 at page level and the page signatures their tests call (dropping `params` failed the typecheck with 9 TS2554 errors in `cc/J` build 1).
- Tests: `app/layout.test.ts` is merged into the existing `app/[locale]/layout.test.tsx` (which today mocks `next-intl/server` with `setRequestLocale` and mocks neither `next/headers` nor `next/cache`), and that one file tests the merged layout. `app/[locale]/learn/page.metadata.test.tsx` (mocks `setRequestLocale`) and `app/[locale]/~offline/page.test.ts` (mocks `getLocale`) are reviewed with it. The four `setRequestLocale` assertions go; the three tests that read `app/layout.tsx` as text (`favicon-rewrites`, `fonts`, `stack-versions`) and the two scripts that rewrite it (`scripts/favicon-rewrites.ts`, `scripts/generate-favicons.ts`) point at the new path (R50).
- `app/global-error.tsx`, `manifest.ts`, `robots.ts`, `sitemap.ts`, `app/api/**` are outside the root layout and untouched by this restructure (`sitemap.ts` changes only under 6.2 item 3); none calls next-intl on the server (R48).
- A URL outside every root layout (in practice an asset path the proxy's matcher excludes, such as `/wasm/nope`) gets Next's built-in 404 page instead of the app's frame (R49; section 11, F7).

Rule for later code: a Server Action or Route Handler that needs translations passes the locale explicitly (`getTranslations({ locale, namespace })`), because root parameters throw there.

The language menu switches locale by a soft navigation (`router.replace(pathname, { locale })`, `components/layout/navigation.tsx:117`). The installed router compares a root parameter's name and type, not its value (`client/components/router-reducer/is-navigating-to-new-root-layout.js`), so after this restructure a switch re-renders the segment that owns `<html>`, the nonce'd `<head>` scripts and the providers, with Activity on. No browser test switches locale through the UI today (the only `lang` assertion is a full load, `offline.spec.ts:51`). `e2e/activity.spec.ts` gains that test, and it is in M2's gate: on `/en/matrix` it opens the language menu, picks Deutsch and waits for `/de/matrix`; then `html[lang=de]`, exactly one `#main-content`, `data-theme` unchanged, no `securitypolicyviolation`, no `pageerror`; then it switches back to English and asserts `html[lang=en]`.

Spike 4 took that test's measurements against the soft switch, and it fails there (R55): the theme attribute is lost and a hidden copy of the old locale's frame stays in the document. The locale is the root parameter that owns `<html>`, so changing it is a change of document. The language switch therefore becomes a document navigation, which spike 5 proved clean in both directions and with a theme cookie (R56):

```tsx
// components/layout/navigation.tsx (LanguageSwitcher)
import { getPathname, Link, usePathname } from '@/i18n/navigation';

const handleLocaleChange = (newLocale: Locale) => {
  // The locale is the root parameter that owns <html>. A soft switch remounts
  // that element under Activity and drops the theme attribute, so the switch
  // is a document load.
  const target = getPathname({ href: pathname, locale: newLocale });
  window.location.assign(`${target}${window.location.search}${window.location.hash}`);
};
```

`useRouter` leaves the component. `components/layout/navigation.test.tsx:16-18` mocks `@/i18n/navigation` without `getPathname` and changes with it. The change lands in M2 with the restructure, test first: the locale-switch test is written against the restructured tree with the soft switch, seen failing on `data-theme` and the `#main-content` count, then made green by this edit.

Rule for later code: every in-app change of locale is a document navigation. The plan's census lists every router call with a `locale` option and every `Link` with a `locale` prop under `apps/web` (this spec has read one, `navigation.tsx:117`), and the forbidden-pattern contract test (`apps/web/test/contracts/forbidden-patterns.test.ts`, section 7) forbids both in non-test code, with an allowlist that carries a reason per entry.

Cost, accepted: a language switch reloads the document, so in-page state (an expression typed into the Line) does not survive it. Whether that state survives a switch at the head was not measured.

### 6.5 Cached scopes

Two functions carry `'use cache'` today, both over the static knowledge base in `packages/math-engine` (`app/[locale]/learn/page.tsx:36` `getLearnPageData`, `app/[locale]/learn/[topic]/page.tsx:66` `getTopicStaticContent`). Neither reads a request API. Each gains an explicit lifetime as its first statement after the directive:

```ts
async function getLearnPageData() {
  'use cache';
  // The knowledge base changes only with a deployment, and the cache key
  // already includes the build id, so the longest profile is the true lifetime.
  cacheLife('max');
  // ...
}
```

No `cacheTag`: nothing invalidates these entries except a deployment and the implicit path tag that `revalidatePath('/[locale]/learn', 'page')` expires (below), and a tag nobody expires is a false signal. The rule this slice sets for later code: every `'use cache'` scope calls `cacheLife` with a named profile; it calls `cacheTag` exactly when a Server Action or Route Handler expires that tag, and then the expiring call is `updateTag(tag)` in an action or `revalidateTag(tag, 'max')` in a handler (R14).

The nine `revalidatePath` calls stay. They refresh the client's copy of a page after a mutation; that contract is unchanged under the flag (R14), and the pages they name are blocking routes. One of them, `/[locale]/learn` (`lib/actions/learn.ts:51, 63`), holds `getLearnPageData`. `revalidatePath` also expires the `'use cache'` entries read under that path through their implicit tags (`N:server/use-cache/use-cache-wrapper.js:1778-1825` in canary.58; `:1694-1741` in canary.56 and canary.57; it holds at `:1778-1825` in 16.6.0-canary.4), so the next visit after a learn action refills that entry once. Accepted.

The comment at `app/[locale]/gpu-lab/page.tsx:9` ("no 'use cache' (cacheComponents intentionally not adopted)") is rewritten to say why that page caches nothing: it reads public worksheets per request through the session-authenticated RSC client (below `await io()`, 6.3). The resolver's 60 s cache hint and `setWorksheetVisibility`'s `revalidatePath` (`lib/actions/worksheet.ts:342`) keep it fresh.

### 6.6 Navigation under Activity

With the flag on, a client navigation hides the previous route instead of unmounting it (R15). The slice audits and fixes four classes, each with a test that fails on the old behaviour:

| Class | What goes wrong when the old route stays mounted | Rule | Proof |
|---|---|---|---|
| A1. Selectors that count | a test or a script finds the hidden route's element (R10: `[data-density]`) | product code that queries the document scopes to the visible route; browser tests assert on visible elements (`getByRole`, `:visible`, `toBeVisible`) and never on a bare count of a class or attribute that a hidden route can carry | `density.spec.ts:63` passes with the flag on; a grep gate over `e2e/` for `toHaveCount(0)` on unscoped attribute selectors, each hit reviewed in the plan's census task |
| A2. Global side effects | a listener on `window` or `document`, a `document.title` or `<html>` attribute writer, a keyboard shortcut, a running animation frame, a worker or a WebGL/WebGPU context that the page starts in an effect | every such effect has a cleanup that releases it (effects are cleaned up on hide and re-created on show, so a correct cleanup is sufficient); nothing page-level is started outside an effect | a census of `addEventListener`, `requestAnimationFrame`, `new Worker`, `getContext`, `document.` writes under `apps/web/app` and `apps/web/components`, each row marked "cleanup present" with file:line; a Vitest test per census component that renders it inside React's `<Activity mode>`, switches to `'hidden'`, and asserts that every listener, frame, worker and context it started was released (spies on `removeEventListener`, `cancelAnimationFrame`, `Worker.prototype.terminate`); and a browser test that navigates away from the home Line and asserts its keyboard shortcut does not act on the visible page (a frame count is not observable in a browser: the visible page's own loops, `variable-sliders.tsx:746`, `webgpu-heatmap.tsx:779`, keep it moving) |
| A3. Hard-coded ids | two mounted routes carry the same `id`, breaking `aria-labelledby`, `htmlFor` and `#main-content` skip links | an id value inside route content occurs in one route module only: a route-prefixed literal (`matrix-examples-heading`), or `useId` in a client component that can mount twice (`useId` in a Server Component restarts per request, so two routes would render the same generated id); a contract test (`test/contracts/route-ids.test.ts`) fails on a literal id value in two files; ids on the persistent frame (`#main-content`, navigation) are outside the Activity boundary and stay literal | after a navigation chain home, `/matrix`, `/solver`, home, a DOM check finds no `id` value twice in the document, and an axe run limited to `duplicate-id-aria` has it in neither `violations` nor `incomplete` (axe-core 4.14.1-canary.f0d05bb marks the rule `reviewOnFail: true`, so its failures land in `incomplete`; `duplicate-id` is disabled and deprecated); `test/contracts/route-ids.test.ts`, a contract file of two cases, a fixture self-test and the tree case, which fails when a literal id value occurs in more than one `.tsx` file under `app/[locale]` and `components`; its one allowlist entry, `main-content`, names the exact files that carry the value and its reason, and fails again when those files change |
| A4. State that should reset | a dialog left open, a form with a stale value or a stale `useActionState` result, when the visitor returns | state that must not survive leaving the page is derived from the URL or reset in a layout-effect cleanup; state that may survive (the Line's expression, a plot's viewport) survives, and that is the feature | a browser test per page that has a dialog or a form: open, navigate away, navigate back, assert the documented state |

Spike 5 measured classes A1 and A3 on the restructured tree (R57). After leaving `/matrix`, its `[data-density]` element is present and hidden, which is what `density.spec.ts` counts at lines 40, 63 and 83. The id `examples-heading` is carried by both `matrix/page.tsx:109` and `solver-content.tsx:234`, so it occurs twice once both routes are mounted. The frame itself (`<html>`, `<main id="main-content">`, the navigation) stays single.

Two more classes from the installed guide go into the census and need no code today. Page-level styles (`preserving-ui-state.md:345-413`): the only route `<style>` is the symbolic page's `@keyframes` (`app/[locale]/symbolic/symbolic-page-client.tsx:104`), harmless while hidden, and nothing under `app`, `components` or `lib` uses a `:has(` rule or writes `<html>`/`<body>` styles. Identity changes (`preserving-ui-state.md:321-343`): sign-in and sign-out are full page loads (`lib/auth/hooks.ts` `signIn` sets `window.location.href`; next-auth `react.js:201-206`), which also drops the client's per-session App Shell. Activity keeps at most 3 routes (`:19`), so a test that returns after more than three navigations sees a fresh page.

What is deliberately kept: returning to the home page shows the Line with the expression the visitor left, and returning to `/plot` shows the same viewport. The Witness spec's "the Line is the instrument" reads better with it. It is a behaviour change (today the home page resets on return), so it stands before the owner as F2 in section 11, default as written, and is reported again at the close.

### 6.7 Docs and comments

True to the code after the change, in the same commits that change the code:
- `apps/web/next.config.ts`: the header comment and the block above `cacheComponents`.
- `docs/ROADMAP.md`: the "cacheComponents ⟂ next-intl" row leaves "Upstream-Blocked Items"; a dated "Resolved" note replaces it, as the TypeScript 7 row did.
- `CHANGELOG.md`: an entry under the unreleased heading for the migration; line 120 ("Reference-data API routes adopt `use cache` + `cacheLife`/`cacheTag`") was true of v1.5.0 and names routes that commit `2885865` deleted on 2026-11-16 (`cc/B` open question 3 asked; `git show --stat 2885865 -- apps/web/app/api` answers), so it keeps its text and gains a dated note in parentheses, and the unreleased heading gains a Removed line for those routes.
- Comments that name `app/layout.tsx`, untrue once 6.4 removes it; after 6.4 they name `app/[locale]/layout.tsx`: `app/[locale]/formulas/layout.tsx:8`, `app/[locale]/forum/[id]/page.tsx:40`, `styles/fonts.ts:4`, `styles/tokens.css:70`, `styles/fonts.test.ts:5`, `lib/theme.test.ts:17`, `scripts/generate-favicons.ts:13, 148`, `scripts/favicon-rewrites.ts:19`. (`DEVELOPMENT.md` and `apps/web/README.md` name none of `experimental.useCache`, `cacheComponents`, `setRequestLocale` or a rendering mode at `17391b3`.)
- `packages/graphql/README.md:274` ("ISR for worksheets"): read in context and trued, or left with a reason.
- `apps/web/components/calculator/calculator.tsx:39-41`: the comment says a Suspense boundary in `page.tsx` wraps its `useSearchParams`; there is none, the component is loaded with `ssr: false` (`cc/B` section 7). The comment states what is.
- `apps/web/app/[locale]/layout.tsx:35-38` (`generateStaticParams` "enables static rendering for each locale") and `learn/page.tsx:56` ("Pins the request locale so the route stays statically renderable"): rewritten to the model as it is after the change.

## 7. Testing strategy

| Layer | Tool | What |
|---|---|---|
| Config | the production build (`next build --webpack`, the run's build line) | exit 0; prints "Cache Components enabled" and "Partial Prefetching enabled"; prints none of "is deprecated", "is no longer needed", "without a corresponding `partialPrefetching`" |
| Forbidden patterns | a Vitest contract test over the tree text (`apps/web/test/contracts/forbidden-patterns.test.ts`; the repository had no such gate) | no `experimental.useCache`, `setRequestLocale`, `requestLocale`, `unstable_cache`, `unstable_noStore` and no segment config export (`dynamic`, `revalidate`, `fetchCache`, `runtime`, `dynamicParams`) in non-test code under `apps/web`; no argument-less `new Date()`, no `Date.now()`, no `Math.random()`, no `crypto.randomUUID()` and no `crypto.getRandomValues(` in a module under `apps/web/app` that is not a client module, comments and string literals excluded, with an allowlist that carries a reason per entry (the Route Handlers under `app/api`). This is stricter than "unless an `await io()` precedes it" and decidable from the text; a Server Component that needs the clock after `io()` adds an allowlist line |
| Clock | Vitest + Testing Library | `useNow`: `null` server snapshot, the browser's time after subscribe, one shared timer, cleared when the last subscriber leaves; `RelativeTime`: absolute form with `now === null`, relative form after, `dateTime` and `title` always |
| Activity cleanup | Vitest + React `<Activity>` | each census component of 6.6 A2, switched to `'hidden'`, releases every listener, frame, worker and context it started |
| Root layout | Vitest (the merged `app/[locale]/layout.test.tsx`, 6.4) | `lang`, font classes, theme attribute, nonce on both scripts, `generateViewport` per theme cookie, `generateMetadata` merge, unknown locale calls `notFound()` |
| Request config | Vitest | explicit locale wins; root parameter otherwise; unknown locale calls `notFound()`; no `now` in the result |
| Request-time line | the server-log check after every browser run | zero lines matching `Next.js encountered` or `unstable value` in the production server's log; the run kit's script, the CI smoke and line jobs and the nightly full run (`.github/workflows/e2e-nightly.yml`) fail on one. Next writes these lines with `console.error` (`N:server/app-render/app-render.js:1047-1051`), which Playwright's `webServer` pipes by default (`stderr: 'pipe'`; `apps/web/playwright.config.ts:99-104` must not set it to `'ignore'`), so each CI step runs Playwright under `set -o pipefail` with `2>&1 \| tee e2e-output.log`, and a following step fails if `grep -cE 'Next.js encountered\|unstable value' e2e-output.log` is not 0. With `cachedNavigations` off these lines are printed only on a build with the option line removed (R63): each milestone walk makes one whole browser run on such a build and reads its log; on the shipped config the check costs nothing and regains its meaning on the day the option goes (K9) |
| Unvisited routes | Playwright, new `e2e/request-time.spec.ts`, chromium | loads `/en/share/nonexistent-code`, `/en/forum/user/nonexistent`, `/en/learn/<first slug of TOPICS>` and `/en/problems/nonexistent`, asserting the status the head gives and what the body renders (the page, the not-found page or the locale error boundary; ruling 490); its purpose is that the server-log check sees those routes in every run (6.3) |
| Development server | `next dev` | starts; `/en`, `/en/forum` and `/en/learn` render; the dev server's console shows zero "Next.js encountered" lines that are request-time errors (a line that holds "Next.js encountered URL data during prerendering or a navigation" or "Next.js encountered URL data in `generateMetadata()`" is a navigation insight, which F6 leaves on: the run kit's `dev-check.sh` counts those apart and the walk records them, and every other such line fails; four are expected at M1 and none from M2 on, R64); the run kit's `dev-page-check.mjs` counts zero console errors and uncaught page errors on those pages, the known-noise script URLs excluded (the overlay's own issue count is not read: the installed overlay exposes it only as text in a minified bundle; F6 leaves the insights on) |
| CSP | Playwright, new `e2e/csp.spec.ts`, chromium | for every route of the sitemap in `en` and one more locale, and one URL of each `◐` route of section 10, item 6: the document response carries `content-security-policy` with a nonce; every executable `<script>` without `src` in the served HTML (no `type`, or a JavaScript or `module` type) carries that nonce, and the `application/ld+json` data block that `app/[locale]/layout.tsx:76-77` renders without a nonce is exempt; no `securitypolicyviolation` event fires through load and one client navigation. At the head 4 cases fail for two defects of the head (R60); the plan fixes both, test first, before the spec lands (F9), and the spec carries no exception list |
| Navigation | Playwright, new `e2e/activity.spec.ts` | the four classes of 6.6: scoped selectors, no shortcut from a hidden page, no duplicate id (the DOM check and axe of 6.6 A3), dialog and form state on return; the Line's expression and a plot's viewport survive a round trip; the locale switch of 6.4 |
| Whole product | the existing browser suite | chromium 0 unexpected; Mobile Chrome 6; `line.spec.ts` in three engines; the one-worker keystroke gate at or under 150 ms p75; `offline.spec.ts` (the precached offline pages) |
| Server cost | a script over `curl` timings against `next start` | median time to first byte and median time to the whole response of `/en`, `/en/learn`, `/en/forum` over 50 requests each, head against the migrated tree (K2 is judged on the whole response: under the flag the first byte is the response headers, sent before any HTML, R62) |

Every test that this slice adds is written first and seen failing for the right reason (the request-time test is the exception: it passes at the head and must keep passing; the CSP test fails 4 cases at the head, R60, is the failing test of the two fixes that precede it, and must keep passing from then on). A guard test for behaviour that is already correct (the Activity cleanup tests: every cleanup exists today) is seen failing by mutation: the named line is removed, the test fails for the stated reason, the line is restored, and `git diff --exit-code` on the product file proves the restore.

## 8. Milestones

| # | Outcome | Gate (advance only on it) |
|---|---|---|
| M0 | Evidence and baselines are in the repository: the spike notes and patches this spec cites, the head's route table, the head's server-log counts, the head's time-to-first-byte numbers, the head's HTTP statuses (section 10, item 12); `e2e/csp.spec.ts` and `e2e/request-time.spec.ts` exist and pass once the head's two nonce defects are fixed (R60, F9); the server-log check exists in the run kit and passes at the head. Before any baseline is measured, the Line spec's timing-dependent one-announcement case is repaired (in WebKit it failed 2 runs in 5 on a quiet machine) and the run kit's failure listing is corrected (it read only the first browser project of a spec and reported a failing run as clean): `cc/P` section 3. | gate four exits 0; chromium 0 unexpected with the new specs; log check green |
| M1 | The flag is on: 6.1, 6.2, 6.3 with `app/layout.tsx` still the root layout. This state is not shippable: two asset-path misses answer 200 with a year-long cache header until M2 restores the 404 (R61), so M1 and M2 land together; `density.spec.ts` and any other class-A1 selector fixed (6.6 A1); CI's smoke, line and nightly jobs run the log check (section 7). | build prints both banners and no warning of section 7's first row; gate green; chromium 0 unexpected; three-engine line run 0 unexpected; log check zero; CSP spec green; K2 measured and inside its bound; `next dev` starts, `/en`, `/en/forum` and `/en/learn` render, the dev server's console shows zero "Next.js encountered" lines that are request-time errors (navigation insights are counted apart and recorded: four are expected at M1, R64; another count is recorded and ruled), and the run kit's `dev-page-check.mjs` counts zero errors on those pages |
| M2 | The locale comes from root parameters: 6.4 with its tests and scripts, and the language switch as a document navigation. | as M1, plus the forbidden-pattern gate for `setRequestLocale` and `requestLocale`; the locale-switch test of 6.4 in `e2e/activity.spec.ts`; the route table equals section 10's |
| M3 | Navigation under Activity is correct: 6.6 A2, A3, A4 with `e2e/activity.spec.ts`. | as M2, plus the activity spec, the Activity cleanup tests of 6.6 A2 and the duplicate-id check of 6.6 A3 |
| M4 | Cached scopes, docs, closing: 6.5, 6.7; the sweep; the closure ledger. | the whole exit gate (section 10) |

Process shape: one slice, one branch, a commit per green task, the milestones in this order. Rejected: (a) M2 before M1 (root parameters work without the flag, installed `next-root-params.md:42`, so the order is a choice: spike 3a proved M1 green on its own, the restructure is easier to verify against a flag that is already green, and K3's fallback is M1 plus a task that restores the root not-found through `experimental.globalNotFound` (F7's alternative), which this slice's plan does not hold: M1 alone is not shippable (R61), so K3 firing is a stop and a report to the owner, section 9); (b) a single big commit (section 12).

## 9. Risks and fallbacks

| # | Bet | What could go wrong | Fallback | Kill criterion (pre-agreed) |
|---|---|---|---|---|
| K1 | Every route keeps rendering per request under the unchanged CSP: the root layout awaits `cookies()` and `headers()`, and `instant = false` on it lets the build accept that (R7). Two routes violate the policy at the head for reasons the flag does not touch (R60); they are fixed before the flag is (F9). | A later canary changes what `instant = false` on the root layout covers, or starts serving a shell without the nonce. | The gate in 10.3 (every HTML response carries the policy header and every executable inline script the nonce) runs in CI on every build; a red run blocks the bump that caused it and a hold is written with the repro. `ensureStatic = false` on the root layout is not a build-time guard for this (R58), so `e2e/csp.spec.ts` also loads one URL of each `◐` route. | If no installed Next build can render every document per request with the flag on, the slice reverts to `experimental.useCache` until the flag is removed upstream, and the nonce fork (F1) goes to the owner as blocking. |
| K2 | Server cost per request stays at the head's. The flag's default, the embedded runtime prefetch (one extra render pass per request, R40), was measured in the plan's rehearsal and is not affordable with every route blocking: +150 to +169% on the whole response (R62). This row's fallback as first written, `experimental.cachedNavigations: false`, is therefore part of the design from the flag flip on (6.1), and with it the whole response is within +3 to +4% of the head. | Server time per request rises noticeably with the option off. | `partialPrefetching: false` as well (measured: at the head's cost; it gives up the per-route App Shell prefetch), on the owner's word and recorded with the measurement. | Local median time to the whole response of `/en` and `/en/learn` over 50 requests rises by more than 25% against the head and the fallback does not bring it back: stop and report. The first-byte median is recorded and decides nothing: under the flag it times the response headers, which are sent before any HTML (R62). |
| K3 | The locale can come from root parameters with `<html>` inside the locale layout. | A root-level route or the not-found path breaks; a Server Action loses its locale. | The M1 state (keep `app/layout.tsx` and the deprecated `requestLocale`, with a register row and a dated note in the code) with the root not-found restored through `experimental.globalNotFound` and an `app/global-not-found.tsx` (F7's alternative), so that `/wasm/nope` and `/favicons/nope.png` answer 404 again (R61; R49 names it the documented alternative, and neither the spikes nor the rehearsal tried it). M1 without that is not shippable (section 8). The plan holds no such task: K3 firing is a stop and a report to the owner. | The milestone's gate shows a regression that needs a product change to fix. |
| K4 | Activity preservation is an improvement, not a regression. | A page misbehaves when shown again (a canvas that lost its context, a stale dialog). | Fix the page (A2, A4): the installed guide `preserving-ui-state.md` gives a remedy per symptom. The installed build has no configuration switch for route-level Activity (none in `N:server/config-shared.d.ts`); the documented reset is `useRouter().bfcacheId` as a React key on a subtree (`preserving-ui-state.md:21`, `use-router.md:198-210`), which the guide calls mainly a migration tool, and it is the fallback for a page the per-pattern remedies cannot fix. | More than three pages cannot be made correct with the guide's remedies: stop, report, let the owner weigh the flag against the churn. |
| K5 | The service worker's precached `/{locale}/~offline` pages still work. | The precached response of a blocking route differs (headers, streaming markers). | `offline.spec.ts` is in the milestone gate; the precache entry list and its revision logic do not change. | The offline page cannot be served from the precache with the flag on. |
| K7 | Relative times can be a client concern (6.2). No spike ran this design with the flag on (each kept `getNow()` behind `io()` in the locale layout); its first browser run with the flag is the plan's flag-flip task. The plan's rehearsal ran the whole browser suite at that task's state and at the final state: no hydration line, no error naming a relative-time module, no request-time line (`cc/P` section 5). The gates close the database, so no relative time renders with data there; that part stays with K8's first-deploy check. | A call site interpolates the relative time into a server-built string that cannot become a component; or the absolute-then-relative switch reads badly on a page. | The spike's proven arrangement: `await io()` then `getNow()` in the locale layout, `now` passed to the provider (R44). It leaves everything below the layout out of the runtime prefetch (R45). | More than two of the seven call sites need the fallback: use it for all, record the cost, and keep one clock design. |
| K6 | The canary line keeps the APIs this spec names (`instant`, `partialPrefetching`, `io`). | A canary renames or removes one (the docs call several experimental). | `instant` and `partialPrefetching` are each in one file and `io` in eight (6.3); the dependency lane that bumps Next re-runs the gate and the peak-modern law rewrites the call site. | none; this is the standing cost of the canary line. |
| K8 | Sentry's Cache Components paths (the client trace-meta-tag decision, the server `use cache` spans) work once the flag is on (R34). | No gate exercises them: the client SDK loads only with `NEXT_PUBLIC_SENTRY_DSN` (`apps/web/instrumentation-client.ts:18-25`) and CI sets none. Verified by reading only (`cc/C` section 4). | The first production deploy with a DSN checks that a pageload trace links to its server request. This check is owner-physical. | none: no gate in this slice can observe it. |
| K9 | `experimental.cachedNavigations: false` keeps existing (K2, R62). | A later Next build removes the option or makes the embedded runtime prefetch unconditional, as the comment at `N:server/config.js:1634` announces. | None inside this design: with every route blocking the cost returns in full (about 1.8 times the server work per document, 1.9 times the bytes). | The K2 measurement, the default-form log run of 6.3 and the `io()` probe of R63 are repeated at every Next bump. When K2 is over the bound with no option left, the bump stops and the owner chooses between paying the cost, holding Next at the last build with the option, and the nonce fork F1 (routes that are not blocking can use what the prefetch buys). |

## 10. Exit gate

All of these, read firsthand by the controller at the closing head:

1. `apps/web/next.config.ts` sets `cacheComponents: true`, `partialPrefetching: true` and `experimental.cachedNavigations: false` (K2, R62); `experimental.useCache` is gone; a plain production build exits 0, prints both banners and none of the three warnings of section 7.
2. The gate: four exits 0; test counts reported as deltas against the head's with every delta explained.
3. The nonce: `e2e/csp.spec.ts` green; no `securitypolicyviolation` in the whole chromium run.
4. The request-time line: the production server's log after the whole browser suite, `e2e/request-time.spec.ts` included, has zero `Next.js encountered` and zero `unstable value` lines, on the closing build and on a build of the same tree with the `cachedNavigations` line removed (R63); the same check is in CI's smoke and line jobs and the nightly full run (`e2e-nightly.yml`).
5. The browser suite: chromium 0 unexpected; Mobile Chrome all expected; `line.spec.ts` in chromium, firefox and webkit 0 unexpected; the one-worker keystroke gate at or under 150 ms p75 warm and cold; `offline.spec.ts` green.
6. The route table of the closing build, by script, against this table: 59 patterns: 49 `ƒ`, 5 `◐` (`[...rest]`, `forum/[id]`, `forum/user/[id]`, `problems/[id]`, `share/[code]`, each with an empty shell), 4 `○` (`/_not-found`, `manifest.webmanifest`, `robots.txt`, `sitemap.xml`), 1 `●` (`opengraph-image`). A different table is a finding to explain, not a failure by itself.
7. No deprecated locale API and no forbidden pattern (section 7, second row), by the forbidden-pattern contract test (`apps/web/test/contracts/forbidden-patterns.test.ts`).
8. Navigation: `e2e/activity.spec.ts` green (the locale switch of 6.4 included); the Activity cleanup tests of 6.6 A2 green; the census tables of 6.6 are in the closure ledger with a file:line per row.
9. Server cost: the K2 numbers (whole-response medians, with the first-byte medians beside them), head and closing, in the ledger; inside the bound with `experimental.cachedNavigations: false` (R62), or K2's fallback applied and recorded.
10. Docs and comments of 6.7 true, checked by a hostile reader against the code.
11. The freshness sweep at the close: 0 behind.
12. HTTP status parity: the statuses of the URLs in `e2e/request-time.spec.ts` and of an unknown page, an unknown locale and an unknown asset path equal the head's (R53; the head's table is `cc/L` step 1). The body of an unknown asset path differs by design (F7).

What this gate does NOT authorize: a push, a merge, a tag or a deploy (only the owner's explicit "land it"); any change to the Content-Security-Policy; static shells (F1).

## 11. Deliberately unresolved (with assumed defaults), and the owner's forks

| # | Open item | Default this slice executes | Who decides |
|---|---|---|---|
| F0 | **Adopt Cache Components now, or stay off it.** Upstream's open docs change (PR 101381, R24) says: "For the policy shown in the CSP guide, recommend disabling Cache Components and opting the affected pages into dynamic rendering." The alternative: delete `experimental.useCache` and the two `'use cache'` directives, in one small commit, with no flag. New input from the plan's rehearsal (R62, K9): as the flag ships it costs this app about 1.8 times the server work per document and 12 times per navigation request, for cached shells that blocking routes cannot use; this slice switches that part off with an experimental option that upstream means to remove, so adopting now accepts K9. | Adopt. The installed build says both features will be enabled everywhere in the next major release (R52). The installed types deprecate the old flag (R2). Sentry's integration keys on the new one (R34). The request-time line (`io()`) and the Activity audit are work the next major forces anyway. | the owner; nothing in M1 starts before the owner has read the plan |
| F1 | **Static shells or the strict nonce.** A prerendered shell and a per-request nonce exclude each other in the installed Next (R21 to R24). The alternatives today are `'unsafe-inline'` for scripts or waiting for hashed inline scripts (PR 98332, not shipped). | Keep the nonce; every route is a blocking route. Revisit when `experimental.inlineScriptHashes` or its successor ships in an installed build: that is a register row with the pull request as its resume condition. | the owner |
| F2 | The Line and plot state surviving a return to the page (6.6). | Kept. It can be reversed per page. | the owner; default as written |
| F3 | `/sitemap.xml` `lastModified`: the clock at build time today. | The build date as a constant (6.2, item 3); the route stays static. | resolved by default |
| F4 | `partialPrefetching: true` or `false`. | `true`, as the installed docs prescribe for a new adoption (R3). | resolved by default |
| F5 | `"use cache: private"` for session-derived UI (bookmarks on `learn/[topic]`, the worksheets list). | Not adopted; those reads stay uncached (N5). | the next plan that touches those pages |
| F7 | The 404 page for a URL outside every root layout (R49). | Next's built-in document, which has no `lang` and no `<title>` (R53). Such URLs are asset paths the proxy does not route; `experimental.globalNotFound` with an `app/global-not-found.tsx` is the alternative if the owner wants the app's frame there. | the owner, if it matters to them |
| F8 | Relative times (6.2): the absolute date until hydration, then a live relative time, instead of a per-request stamp frozen at load. | The client form. The fallback (K7) restores the frozen stamp. | the owner; default as written |
| F9 | The head's two nonce-policy defects (R60): fix them in this slice, or leave them and exempt the two routes in the new gate. | Fixed in this slice, test first, before the flag is touched: the Apollo provider passes the nonce to its server-data scripts; zod runs `jitless` in the browser (a parse of a 50-cell worksheet takes microseconds longer; the server keeps the compiled parser). The policy is not widened. The alternative, a per-route exception list in `e2e/csp.spec.ts`, blinds the gate on exactly the routes that fail. | the owner; default as written |
| F6 | The development overlay's navigation insights for the child pages (R7): the root opt-out does not silence them. | Left on: they are the migration map for F1. The codemod that silences them (`cache-components-instant-false`) is not run. | resolved by default |

## 12. Deliberately rejected

- **Leave `experimental.useCache` until Next removes it.** The flag is deprecated in the installed types, the upgrade guide already calls it removed, and Sentry's integration ignores it. Waiting means doing this migration later against a moving canary with no warning period left.
- **Stay off Cache Components: delete `experimental.useCache` and the two `'use cache'` directives** (upstream's open docs change recommends this for a nonce policy, R24). It silences the warning with no Activity and no runtime prefetch. But the installed build says both Cache Components and Partial Prefetching "will be enabled everywhere in the next major release, and the old configurations will be removed" (R52), so it only defers this migration. Adopting is the controller's default, not a closed question: the owner decides (F0).
- **Flip the flag and add `instant = false` to every page with the codemod.** The root opt-out is sufficient for the build (R6, R7). Fifty identical exports (the codemod skips the 16 `'use client'` files among the 66 pages and layouts) would silence the development insights that say which pages are closest to a static shell, and each would need removing later.
- **Drop the nonce for `'unsafe-inline'` to get static shells now.** It trades a strict script policy for a faster first byte. Not a trade the controller makes; it is F1.
- **`experimental.sri` with `script-src 'self'`.** Inline flight scripts carry no integrity and are blocked; the page does not hydrate (R23).
- **Wrap the root layout's cookie and header reads in `<Suspense>`.** They set attributes on `<html>` and the nonce on `<head>` scripts; there is no child to wrap (`migrating-to-cache-components.md:540`). The documented remedy, an inline script, is what the theme already uses, and that script needs the nonce.
- **`await connection()` in the root layout as the opt-out** (nosecone's README recipe). Upstream's own note says `connection()` does not remove the shell under the flag (R24); `instant = false` is the documented declaration.
- **Remove the two `'use cache'` directives** because the data is static module data. They are correct under the model, they keep a cached entry warm across requests, and they are the app's working example of the directive.
- **One commit for everything.** Each milestone in section 8 is independently green and independently revertible; the flag flip, the locale restructure and the Activity fixes fail in different ways.

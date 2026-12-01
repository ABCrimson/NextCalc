# C: third-party support for top-level `cacheComponents` (read 2026-11-19)

Repo the repository root, branch modernize/2026-11-16 (head 17391b3). Read-only research; no tracked file changed.
Installed Next: 16.5.0-canary.56 (apps/web/node_modules/next/package.json). Config site: apps/web/next.config.ts:50-59 (`experimental.useCache: true`).

## 0. Inventory: installed versions and registry dist-tags (pnpm.exe view <pkg> dist-tags --json, 2026-11-19)

| package | pinned in apps/web/package.json | installed | dist-tags today | pin vs newest |
|---|---|---|---|---|
| next | 16.5.0-canary.56 | 16.5.0-canary.56 | canary 16.5.0-canary.56, latest 16.4.6, preview 16.3.0-preview.10 | newest canary |
| next-intl | 4.15.3 | 4.15.3 | latest 4.15.3 | newest |
| next-auth | 5.0.0-beta.32 | 5.0.0-beta.32 | beta 5.0.0-beta.32, latest 4.24.15 | newest beta |
| @auth/prisma-adapter | 2.11.3 | 2.11.3 | latest 2.11.3 | newest |
| @auth/core (transitive of next-auth, not in package.json) | - | 0.41.3 (node_modules/.pnpm/@auth+core@0.41.3) | latest 0.41.3 | newest |
| @serwist/next | 10.0.0-preview.14 | 10.0.0-preview.14 | preview 10.0.0-preview.14, latest 9.5.15 | newest preview |
| serwist | 10.0.0-preview.14 | 10.0.0-preview.14 | preview 10.0.0-preview.14, latest 9.5.15 | newest preview |
| @sentry/nextjs | 11.15.0 | 11.15.0 | latest 11.15.0, next 11.0.0-rc.1 | newest |
| @apollo/client | 4.4.0-alpha.1 | 4.4.0-alpha.1 | alpha/next 4.4.0-alpha.1, latest 4.3.8 | newest alpha |
| @apollo/client-integration-nextjs | 0.14.5 | 0.14.5 | latest 0.14.5, alpha 0.12.3-alpha.5 | newest |
| @vercel/analytics | 2.1.0-canary.5 | 2.1.0-canary.5 | beta 2.1.0-canary.5, latest 2.0.1, canary 1.0.2 (stale tag) | newest (beta tag) |
| @vercel/speed-insights | 2.1.0 | 2.1.0 | latest 2.1.0, beta 2.1.0-canary | newest |
| @nosecone/next, nosecone | 1.16.0 | 1.16.0 | latest 1.16.0 | newest |
| server-only | 0.0.1 | 0.0.1 | latest 0.0.1 | newest |

Not present (checked node_modules): nuqs, next-themes (no URL-state or theme library). Other deps that do not hook into the Next server (react-virtual, motion, katex, zustand, etc.) are out of scope.
Wiring found in config: `withSentryConfig(withSerwist(withNextIntl(nextConfig)))` (apps/web/next.config.ts, last export).

## 1. next-intl 4.15.3 (installed = latest, published 2026-11-19T14:30:55Z per `gh release list`)

(a) Installed 4.15.3 (apps/web/node_modules/next-intl/package.json:3); dist-tag latest 4.15.3. Peer `next` range `^12 || ... || ^16.0.0` (package.json:131).

(b) Installed source (the package ships no docs and no CHANGELOG, only README and dist; grep of the whole package for cacheComponents / "use cache" finds nothing; only `dynamicIO` comments):
- node_modules/next-intl/dist/esm/development/server/react-server/RequestLocale.js:1,7-8,17: `import { headers } from 'next/headers'` ... `const promiseOrValue = headers();` ... `locale = (await getHeaders()).get(HEADER_LOCALE_NAME)`. So without `setRequestLocale`, every server-side locale read (`getLocale`, `getTranslations`, `getMessages`, `getFormatter`, `<NextIntlClientProvider>` without props) calls `headers()`. :32-34: `getCachedRequestLocale() || (await getLocaleFromHeader())`.
- RequestLocale.js:20: the wrapped error text "Usage of next-intl APIs in Server Components currently opts into dynamic rendering. This limitation will eventually be lifted, but as a stopgap solution, you can use the `setRequestLocale` API ...".
- server/react-server/RequestLocaleCache.js:15-20: `@deprecated Please migrate to [next/root-params](https://next-intl.dev/blog/nextjs-root-params).` on `setCachedRequestLocale` (exported as `setRequestLocale`, server.react-server.js:9).
- dist/types/server/react-server/getRequestConfig.d.ts:14: the same `@deprecated ... next/root-params` on the `requestLocale` parameter (type `Promise<string | undefined>`, :17).
- react-server/NextIntlClientProviderServer.js:17-29: provider auto-reads formats, locale, messages, now, timeZone from the request config (comments at :18-19 cite next-intl issue 631 about reading headers; :24-26 "we don't assign a default for `now` here ... Otherwise this would cause a `dynamicIO` error"). getServerFormatter.js:8: "Only init when necessary to avoid triggering a `dynamicIO` error unnecessarily".
- server/react-server/getDefaultNow.js:5: default `now` is `new Date()` (current time read; under cacheComponents a bare `new Date()` in a Server Component before request data is a prerender error unless guarded; this app avoids the default by returning `now: new Date()` from i18n/request.ts, see (d)).
- The plugin (dist/esm/development/plugin/getNextConfig.js:185-215) only touches `turbopack` / `experimental.turbo` resolveAlias and rules; it sets no cacheComponents or rootParams flag.

(c) Upstream, read 2026-11-19:
- https://github.com/amannn/next-intl/issues/1493 "Support for `cacheComponents`", CLOSED 2026-08-04. Maintainer's closing comment: "nextjs 16.3 root-params its here ... I'm going to close this issue now since that should be the proper fix for `next-intl` to support `cacheComponents`. If someone still runs into a problem, please file a new issue!" (gh api repos/amannn/next-intl/issues/1493/comments).
- https://next-intl.dev/blog/nextjs-root-params (WebFetch 2026-11-19): "Next.js v16.3 was just released and comes with a new feature: `next/root-params`"; setup reads the locale in i18n/request.ts with `const paramValue = await rootParams.locale(); if (hasLocale(routing.locales, paramValue)) { locale = paramValue; } else { notFound(); }`; `generateStaticParams` still needed; "`dynamicParams = false` doesn't work with Cache Components" so validate at runtime with `notFound()`; "If you've previously used `setRequestLocale` to enable static rendering, you can now remove it"; `next/root-params` does not work in Route Handlers or Server Actions (pass an explicit locale, e.g. with `bind`).
- https://next-intl.dev/docs/usage/configuration (WebFetch 2026-11-19): `requestLocale` is "considered legacy and is no longer recommended"; the page does not mention cacheComponents or Suspense.
- Issue #2229 (CLOSED 2026-01-29), "Link triggers headers() inside use cache": maintainer, "it's currently just unfortunately not really reliable with 'use cache' ... the real fix here is for Next.js to add support for 'use cache' with rootParams". Resolved by Next 16.3 root-params.
- Issue #2412 (CLOSED 2026-09-14), `createNavigation().useRouter()` called `usePathname()` at hook level and blocked the route shell under Cache Components ("Next.js encountered URL data 'usePathname()' in a Client Component outside of <Suspense>"); closed, so a fix is in a release at or before 4.15.3 (I did not locate the fixing release; verify by reading the installed navigation code if the plan uses `useRouter`).
- `gh search issues "Cache Components" --repo amannn/next-intl --state open`: no open issue (result `[]`).

(d) Code pattern required (from the above):
- Locale must come from `next/root-params` (`await rootParams.locale()` in i18n/request.ts), not `requestLocale` or `headers()`. Installed Next has it: apps/web/node_modules/next/root-params.d.ts and dist/server/request/root-params.js exist; doc at node_modules/next/dist/docs/01-app/03-api-reference/04-functions/next-root-params.md:16 "if your root layout is inside `app/[locale]`, you import `locale` from `next/root-params`", :44 "Root parameters are the dynamic segments that appear before the root layout", :54 "A generateStaticParams function is only required with Cache Components, where each root parameter must have at least one value or the build fails".
- THIS APP differs: the root layout is apps/web/app/layout.tsx (it renders `<html>`/`<body>`, line 144-167) and app/[locale]/layout.tsx is nested under it, so `[locale]` is NOT a root parameter today; the root layout itself calls `await cookies()` (line 133), `await getLocale()` (line 139) and `(await headers()).get('content-security-policy')` (line 141) outside any Suspense. Using `next/root-params` would require moving `<html>`/`<body>` into app/[locale]/layout.tsx (a multiple-root-layout structure).
- App's current i18n/request.ts (apps/web/i18n/request.ts) uses `getRequestConfig(async ({ requestLocale }) => { const requested = await requestLocale; ...})` and returns `now: new Date()` (a per-request clock read) and `timeZone: 'UTC'`.
- `setRequestLocale` is called in 5 files (app/[locale]/layout.tsx:67 region, page.tsx, complex/page.tsx, learn/page.tsx, learn/[topic]/page.tsx); it is deprecated in the installed types and removable per the blog.
- `generateStaticParams` exists in app/[locale]/layout.tsx (returns the 8 locales).
- Server Actions (apps/web/app/actions) and route handlers (app/api) cannot use root-params; they need an explicit locale.

(e) Verdict: SUPPORTED WITH A CHANGE IN THIS APP: install is current and root-params-capable, but the app's i18n/request.ts, root-layout placement of `<html>` and the five `setRequestLocale` calls must change; `now: new Date()` in i18n/request.ts needs review under cacheComponents.

What this implies: the locale-resolution path (root layout + i18n/request.ts) is the first design decision of the migration, not a library bump.

## 2. next-auth 5.0.0-beta.32 and @auth/* (@auth/core 0.41.3, @auth/prisma-adapter 2.11.3)

(a) next-auth 5.0.0-beta.32 installed; dist-tags: beta 5.0.0-beta.32, latest 4.24.15 (v4 line). GitHub release next-auth@5.0.0-beta.32 published 2026-07-20T23:23:14Z (`gh release list --repo nextauthjs/next-auth`). @auth/core 0.41.3 is transitive only (apps/web/node_modules has no @auth/core; it is in node_modules/.pnpm/@auth+core@0.41.3), latest 0.41.3. @auth/prisma-adapter 2.11.3 = latest. Peer `next` `^14.0.0-0 || ^15.0.0 || ^16.0.0` (apps/web/node_modules/next-auth/package.json:85).

(b) Installed text: grep of next-auth, @auth/prisma-adapter for cacheComponents / "use cache" / dynamicIO / cacheLife / connection(): zero hits (no CHANGELOG, no docs shipped). Request-time reads in source:
- next-auth/lib/index.js:3 `import { headers } from "next/headers";` :60 `const _headers = await headers();` (lazy-config RSC path) and :106 `return Promise.resolve(headers()).then((h) => getSession(h, config)...` (RSC path, `auth()` with no args). So `auth()` in a Server Component is a request-time `headers()` read.
- next-auth/lib/actions.js:3,45,66,82: `cookies()` in sign-in / sign-out / update actions.
- `@auth/prisma-adapter` is a pure DB adapter, no Next hook (no hits).

(c) Upstream, read 2026-11-19:
- `gh search issues` in nextauthjs/next-auth for "cacheComponents", "Cache Components", "dynamicIO", "partial prerendering", "use cache": no matching issue (empty results; only unrelated old issues came back). No Cache Components release note found in the latest releases (beta.32, 2026-07-20).
- Next's own guide, installed: node_modules/next/dist/docs/01-app/02-guides/authentication-with-cache-components.md:18 "a session read happens at request time, so it can't be prerendered into the static shell. Authenticated UI streams in behind a <Suspense> boundary instead"; :117 "A component that reads the session must sit behind a <Suspense> boundary. With Cache Components, reading cookies() outside a boundary is a build error."; :53 neither plain `use cache` nor `use cache: remote` can call cookies(); :58 `use cache: private` may read cookies() and headers().
- A web search 2026-11-19 found no Auth.js page on Cache Components; one unresolved community thread reports a next-auth sign-in component failing prerender under cacheComponents (Discord mirror; not authoritative).

(d) Code pattern required (derived from the installed next-auth source + Next guide, not from an Auth.js doc): every Server Component that calls `auth()` must render inside a `<Suspense>` boundary (or be in a route that is fully dynamic behind one); `auth()` must never run inside a `use cache` scope (it reads headers()); `auth()` may stay as is in Route Handlers (app/api/*), Server Actions (lib/actions/*) and proxy.ts.
App sites of `auth()` in Server Components: app/[locale]/forum/new/page.tsx:32, app/[locale]/learn/[topic]/page.tsx:101, app/[locale]/worksheets/page.tsx:20, lib/graphql/rsc-client.ts:40 (RSC Apollo client; reaches every RSC that queries GraphQL). Route handlers: app/api/graphql/stream/route.ts:46,135, app/api/worksheets/route.ts:9, app/api/worksheets/[id]/route.ts:11. Server actions: lib/actions/{learn,practice,problems,profile,worksheet}.ts (17 calls).
Client side: components/providers/session-provider.tsx wraps the app in `SessionProvider` from `next-auth/react` ('use client', mounted in app/[locale]/layout.tsx inside ApolloWrapper); it fetches /api/auth/session on the client, so it adds no server request read of its own (not verified against a cacheComponents build).

(e) Verdict: UNKNOWN as a library claim (no upstream statement either way); behaviour is derivable: `auth()` is a request-time read, so SUPPORTED WITH A CHANGE IN THIS APP: the three pages and rsc-client.ts need Suspense placement. No upstream issue exists to cite.

What this implies: next-auth needs no version change; the work is placing the four RSC `auth()` callers behind Suspense.

## 3. @serwist/next and serwist 10.0.0-preview.14

(a) Both installed 10.0.0-preview.14; dist-tags preview 10.0.0-preview.14, latest 9.5.15 (pnpm view 2026-11-19). Peer `next >=14.0.0` (apps/web/node_modules/@serwist/next/package.json:87). Not top-level installed: @serwist/webpack-plugin (dependency of @serwist/next).

(b) Grep of node_modules/@serwist/next/{dist,src} for cacheComponents / "use cache" / dynamicIO / prerender / experimental: no hits. The package is a build-time webpack plugin only: node_modules/@serwist/next/src/index.ts:24 `withSerwistInit` returns `(nextConfig = {}) => ({ ...nextConfig, webpack(config, options) {...` (:31-33), uses `InjectManifest` from @serwist/webpack-plugin (:5); :28 warns that Turbopack is unsupported (issue 54). It adds no server runtime code, no route, no provider in this app (app/sw.ts imports only `serwist`: createSerwist, RuntimeCache, addEventListeners; the worker is a plain service-worker bundle, public/sw.js).

(c) Upstream, read 2026-11-19 (`gh search issues --repo serwist/serwist`): queries "cacheComponents", "cache components", "use cache", "Next.js 16" return no issue about Cache Components. Related open items: #54 (open, 2026-10-04) `next dev --turbo` support; #360 (open, 2026-11-09) `createSerwistRoute` crashes on Vercel (ERR_MODULE_NOT_FOUND for next/dist/server/config.js); this app does not use `createSerwistRoute` (it uses `withSerwistInit`, apps/web/next.config.ts). Closed: #301 "Support next.js 16", #335, #348, #357. Latest GitHub release is 9.5.12-line (@serwist/build@9.5.12, 2026-07-22); the 10.0.0-preview line is npm-only per the release list (not further investigated).

(d) Pattern required: none in the library. App-side coupling to note: next.config.ts `additionalPrecacheEntries: offlinePrecacheEntries(...)` precaches `/{locale}/~offline` pages (app/sw-offline.ts:36-38,46-47) by a revision (VERCEL_GIT_COMMIT_SHA or random UUID, next.config.ts) because "the offline pages are server-rendered, so no build file hash tracks them"; under cacheComponents the shape of those pages (static shell + streamed parts) changes what the service worker caches, which is an app/SW concern, not a library one. Build stays `next build --webpack` (apps/web/package.json scripts.build), which is where the plugin runs.

(e) Verdict: SUPPORTED AS INSTALLED (no Next server hook, nothing for cacheComponents to affect in the library); remaining risk is the precached offline pages' content (app side).

What this implies: no Serwist change; the webpack-only build constraint stays; re-test the offline page precache after the migration.

## 4. @sentry/nextjs 11.15.0 (installed = latest; GitHub release 11.15.0 published 2026-11-19T15:54:06Z)

(a) Installed 11.15.0; dist-tags latest 11.15.0, next 11.0.0-rc.1, v10 10.78.0. Peer next `^14.0 || ^15.0.0-rc.0 || ^16.0.0-0` (apps/web/node_modules/@sentry/nextjs/package.json:124).

(b) Installed code (the package ships no docs/CHANGELOG; types + build only) has explicit, first-class support:
- build/cjs/config/withSentryConfig/buildTime.js:37 `if (userNextConfig.cacheComponents) buildTimeVariables._sentryCacheComponents = "true";` and build/types/config/types.d.ts:37 `cacheComponents?: boolean;`. The Sentry plugin reads ONLY the top-level `cacheComponents`; I found no read of `experimental.useCache` (grep of build/cjs/config for `useCache\b`: no hit). In this app `withSentryConfig` is outermost (next.config.ts), so it sees the merged config including `cacheComponents` once set.
- build/cjs/client/routing/traceMetaTags.js:11 `hasCacheComponents()` ("Whether the build enabled `cacheComponents`, so a document can resume a prerendered shell"), :41-47 `canObserveTraceMetaTag`: "the app has `cacheComponents` enabled, so a document can resume a prerendered shell and get its tag with the resumed part ... Without `cacheComponents` a tag is either in <head> from the start or never comes."
- build/types/server/prerenderContext.d.ts: marks Next prerenders on the OTel context so the `sentry-trace`/`baggage` meta tags of a cached shell are not baked in ("a prerender produces a shell that is cached and served to later visitors").
- build/cjs/server/index.js:85 `customDefaultIntegrations.push(nextjsUseCacheIntegration())`; build/types/server/useCacheInstrumentation.d.ts: "Wraps Next.js' `use cache` handlers with `cache.get`/`cache.put` spans" with hit/miss and a `cache_origin` span link; build/types/common/utils/isUseCacheFunction.d.ts; build/types/server/useCacheSourceFile.d.ts ("With Turbopack on Next.js 16.3 the manifest only covers component-tree functions ... Webpack and 16.4 canary include route handlers").
- build/types/client/routing/traceMetaTags.d.ts:55 `getServerRenderingType(...)`: 'static' | 'partially_static' | undefined.
- build/cjs/config/withSentryConfig/getFinalConfigObjectUtils.js:106-118 adds `experimental.clientTraceMetadata` to the Next config (the meta tags Next computes at render).

(c) Upstream (`gh` on getsentry/sentry-javascript, read 2026-11-19):
- #24298 "Reconnect pageload and serving request under `cacheComponents`" CLOSED 2026-11-17 (shell HTML is cached, so `sentry-trace` tags were disabled; now reconnected). #24944 "Client decision rule for trace meta tags under cacheComponents" CLOSED 2026-10-23. #24945 Server-Timing header trace context CLOSED 2026-11-16. #24289 `use cache` data-cache spans CLOSED 2026-09-23. #24290 E2E baseline for cacheComponents CLOSED 2026-10-01. The SDK has an e2e app `nextjs-16-streaming-cacheComponents` (flaky-CI issues #22429, #22431 closed).
- #23592 CLOSED 2026-08-31 (fetch() HANGING_PROMISE_REJECTION noise under cacheComponents with SDK 10.70.0; fixed by PR 23691 "Don't report Next.js prerender control flow errors"; installed 11.15.0 is later).
- #26431 CLOSED 2026-11-17 (profiling-node timestamp breaks Cache Components prerendering; this app does not enable profiling: apps/web/instrumentation.ts initialises Sentry with dsn, tracesSampleRate and environment only).
- Still open and relevant: #24297 (synthesize shell cache spans from RDC enumeration, 2026-11-13, an enhancement); #24200 (the CLI-generated example page uses `export const dynamic`, incompatible with cacheComponents; this app has no `sentry-example` route and no route segment config: grep of app/ for `export const dynamic|revalidate|fetchCache|runtime|dynamicParams` found none).

(d) Pattern required: none in app code; the SDK reads the flag from the config. App-side facts: `Sentry.init` runs in instrumentation.ts (server) and instrumentation-client.ts (client, lazy `import('@sentry/nextjs')` only when NEXT_PUBLIC_SENTRY_DSN is set), so the meta-tag wait logic (client) is active only if the client SDK loads. The SDK's own `new Date`-style reads happen in its internals, not in the app's tree.

(e) Verdict: SUPPORTED AS INSTALLED (top-level `cacheComponents` is the flag it detects; `experimental.useCache` alone is not detected, so today the SDK treats this app as non-cacheComponents).

What this implies: switching the flag turns on Sentry's shell-aware tracing and `use cache` spans with no code change; the current `useCache` flag gives neither.

Correction to (c): that grep's only hit was app/sw-caching.ts:13 `export const runtimeCaching` (a service-worker config array, not a route segment config); no route segment config export exists.

## 5. @apollo/client 4.4.0-alpha.1 and @apollo/client-integration-nextjs 0.14.5

(a) @apollo/client installed 4.4.0-alpha.1; dist-tags alpha/next 4.4.0-alpha.1, latest 4.3.8, beta 4.0.12-beta.0. @apollo/client-integration-nextjs installed 0.14.5; dist-tags latest 0.14.5 (GitHub release 2026-04-09T15:20:11Z), alpha 0.12.3-alpha.5. Its dependency @apollo/client-react-streaming 0.14.5 (apps/web .../client-integration-nextjs/package.json:112; transitive, not top-level). Peers: `@apollo/client ^4.0.0`, `next ^15.2.3 || ^16.0.0`, `react ^19` (package.json:106-109). By the node-semver prerelease rule `4.4.0-alpha.1` does not satisfy `^4.0.0` without includePrerelease (my inference, not tested; flag only).

(b) Installed text: README.md and dist for cacheComponents / "use cache" / dynamicIO / PPR: no mention (only an unrelated "prerender" at README.md:292 about `@defer` in SSR). Facts from dist (client-react-streaming/dist/index.rsc.js): `import React2, { cache } from 'react'` (:1); `registerApolloClient(makeClient)` returns `getClient`, `query`, `PreloadQuery` (:416-440); `query` warns if used outside a stable React `cache()` scope ("should not be used in Server Action or Middleware environments", :421-428), i.e. the RSC client is per-request via React `cache`, and the package itself does not import next/headers or read the clock (grep of dist for `next/headers|Math.random|Date.now|new Date`: no hit). README.md:47-49 "We do handle RSC and SSR use cases as completely separate."; README.md:186-199 `PreloadQuery` with a `<Suspense>` boundary "optional and only for demonstration purposes".

(c) Upstream (read 2026-11-19, `gh` on apollographql/apollo-client-integrations and apollographql/apollo-client): searches "cacheComponents", "Cache Components", "dynamicIO" return no issue in either repo; "use cache" returns only unrelated older issues (#339 "DynamicServerError at build time when cache: no-store is enabled", open, 2024-12-19; #158 "ISR with SSR", open, 2026-01-29). The upstream integration-test app (integration-test/nextjs/package.json:25 `next ^16.0.8`; next.config.js) does not set cacheComponents (contents read via `gh api`). Latest releases: nextjs 0.14.5 (2026-04-09), tanstack-start 0.14.6-rc.0 (2026-11-17). Docs URL https://www.apollographql.com/docs/react/api/react/integrations/nextjs returned 404 on 2026-11-19; no Cache Components doc found.

(d) What the app does (apps/web):
- lib/graphql/rsc-client.ts:36-40: `registerApolloClient(async () => { const session = await auth(); ... new ApolloClient({ cache: new InMemoryCache(), link: new SchemaLink({ schema, context: () => ({ user, prisma, loaders: createDataLoaders(prisma), req: { headers: {} } }) }) }) })`. So every RSC `getClient()`/`query()` runs `auth()` (a `headers()` read, see section 2) and a DB lookup `loadSessionUser`; it can never run inside `use cache` and must sit behind Suspense. RSC callers: app/[locale]/gpu-lab/page.tsx:54 and app/[locale]/share/[code]/page.tsx:36 (`query`, via `query` import at :25 and :15).
- components/providers/apollo-provider.tsx ('use client'): `ApolloNextAppProvider makeClient={makeClient}` wraps the tree in app/[locale]/layout.tsx; lib/graphql/ssr-schema-link.server.ts is the anonymous SSR link (no request reads). The provider is a client component in the SSR tree; it sits above `{children}` in the locale layout.
- The `RSC` and `SSR` clients are separate by design (README.md:47).

(e) Verdict: UNKNOWN for the library (no upstream statement or issue; the packages show no request-time or clock reads); the app's own `rsc-client.ts` needs Suspense-bound callers: SUPPORTED WITH A CHANGE IN THIS APP (two RSC pages, plus verifying that the client `ApolloNextAppProvider` renders without a request read, which only a cacheComponents build can prove).

What this implies: no Apollo version change; the two `query()` pages and the `auth()` inside `registerApolloClient` decide the Suspense placement.

## 6. @vercel/analytics 2.1.0-canary.5 and @vercel/speed-insights 2.1.0

(a) @vercel/analytics installed 2.1.0-canary.5 (published 2026-10-02T14:13:44Z); npm dist-tags: beta 2.1.0-canary.5, latest 2.0.1, canary 1.0.2 (stale). The npm version list also holds 2.2.0-canary and 2.3.0-canary (2.3.0-canary published 2026-08-26T16:25:52Z): by semver they are above the pin, by date below it; they sit on no dist-tag. Reported as a follow-up for the pin owner, not changed. @vercel/speed-insights installed 2.1.0 = latest (GitHub release v2.1.0 2026-11-05T16:39:33Z).

(b) Installed dist (apps/web/node_modules/@vercel/{analytics,speed-insights}/dist/next/index.mjs); grep of both packages for cacheComponents / "use cache" / dynamicIO / prerender: no hit. Both are `"use client"` components whose exported wrapper is `<Suspense fallback={null}>` around an inner component: analytics/dist/next/index.mjs:357-358 `function Analytics2(props) { return React.createElement(Suspense, { fallback: null }, React.createElement(AnalyticsComponent, ...` and speed-insights/dist/next/index.mjs:248-249 likewise. The inner components read `useParams()`, `useSearchParams()`, `usePathname()` from `next/navigation.js` (analytics :318-322; speed-insights :210-214, with `useSearchParams() || new URLSearchParams()`). They read no server request API.

(c) Upstream: `gh search issues` in vercel/analytics and vercel/speed-insights for "cacheComponents", "Cache Components", "use cache": empty. No Cache Components doc or note found. Not read: the vercel.com docs pages (not fetched).

(d) Pattern required: none from the library (the Suspense boundary is built in, which is what the Next docs require for client hooks that read URL data). App site: apps/web/app/layout.tsx:171-172 region renders `<Analytics />` and `<SpeedInsights />` inside `<body>` after `{children}` (root layout).

(e) Verdict: SUPPORTED AS INSTALLED (self-suspended client components); the version pin of @vercel/analytics (canary line behind 2.2/2.3 canaries) is a separate follow-up.

What this implies: nothing to change for the flag; both stay in the root layout.

## 7. @nosecone/next 1.16.0 and nosecone 1.16.0 (CSP nonce; hooks into the Next server through proxy.ts)

(a) Both installed 1.16.0 = latest (arcjet GitHub release v1.16.0, 2026-11-16T21:38:53Z).

(b) Installed README (apps/web/node_modules/@nosecone/next/README.md):
- :52-72 (the documented layout step) "...then use `connection` from `next/server` in `app/layout.tsx`: `// Opt-out of static generation for every page so the CSP nonce can be applied` `await connection()`".
- :102-108 "The page must be dynamically rendered for the nonce to be available, which is the same requirement as applying the nonce to Next.js scripts" (about the `nonce()` helper; dist/index.js:69-71 `async function nonce()` reads `await headers()`).
No mention of cacheComponents, PPR or "use cache".

(b2) Installed Next docs: node_modules/next/dist/docs/01-app/02-guides/content-security-policy.md:390-397 "When you use nonces in your CSP, all pages must be dynamically rendered ... Static optimization and Incremental Static Regeneration (ISR) are disabled ... Partial Prerendering (PPR) is incompatible with nonce-based CSP since static shell scripts won't have access to the nonce"; :458 SRI (`experimental.sri.algorithm`) is offered as the alternative that "allows you to maintain static generation while still having a strict CSP"; :487 nonces can be combined with SRI for dynamic rendering. A grep of the cache-components docs (migrating-to-cache-components.md, cacheComponents.md) for nonce/CSP finds nothing.

(c) Upstream (arcjet/arcjet-js, 2026-11-19): `gh search issues` for "cacheComponents" empty; "nonce" shows #3133 "Add an API to Nosecone to get the nonce" (closed 2026-06-30), no Cache Components issue. A cross-repo search ("nonce Content-Security-Policy cacheComponents", vercel/next.js "Cache Components nonce CSP") returned nothing.

(d) App wiring: apps/web/proxy.ts:19,33-35,37-75 uses `nosecone` from `@nosecone/next` with a per-request `cspNonce()` in `scriptSrc` and forwards the header on the request; apps/web/app/layout.tsx reads it back: `(await headers()).get('content-security-policy')` (line 141) and passes `nonce` to the two inline theme scripts in <head>. The root layout also awaits `cookies()` (theme cookie, line 133) at the top, so today every page is already request-dynamic at the root. The app does NOT call `connection()` (the README's step) because the root layout's cookies()/headers() reads already opt the tree out of static generation.
Under cacheComponents those top-level request reads in the root layout, outside any Suspense, are the build-time blockers (Next guide authentication-with-cache-components.md:117 "reading cookies() outside a boundary is a build error"); and a per-request nonce cannot be baked into a prerendered shell (Next CSP doc :397). So the nonce design and the cacheComponents migration are in direct tension; the libraries offer no resolution of their own.

(e) Verdict: NOT SUPPORTED AS WIRED, BY DESIGN OF NONCES: the library is fine, but nonce-based CSP is documented by Next as incompatible with a prerendered static shell (CSP doc :397); this app needs an app-level decision (SRI/hash CSP, or keep nonce reads behind Suspense with a dynamic-only shell). Upstream issue: none found.

What this implies: the CSP nonce is the largest architectural constraint of the migration, larger than any library version.

Correction to (d) above: `<Analytics />` and `<SpeedInsights />` are at apps/web/app/layout.tsx:169-170 (not 171-172).

## 8. Other apps/web dependencies that hook into the Next server (census)

Found by reading apps/web/package.json, next.config.ts, proxy.ts, instrumentation*.ts and the app tree:
- `server-only` 0.0.1 (= latest): import marker in lib/graphql/rsc-client.ts:21; no runtime behaviour, no cacheComponents interaction.
- `babel-plugin-react-compiler` 0.0.0-experimental-a1856f3-20260507 with `reactCompiler: true` (next.config.ts): a build transform of components, not a server hook; the installed Next docs for cacheComponents (migrating-to-cache-components.md, cacheComponents.md) do not mention it (grep: no hit). Not otherwise verified here.
- `@nextcalc/database` (Prisma) and `@nextcalc/graphql/server`: workspace packages used in RSC pages and route handlers (e.g. app/[locale]/forum/[id]/page.tsx, learn/[topic]/page.tsx); they are first-party, outside this file's scope, but any Prisma read in a Server Component is uncached request-time work that needs Suspense or `use cache` under cacheComponents.
- `graphql-sse` 2.6.4, `rxjs`, `zod`, `zustand`, `immer`, `motion`, `radix-ui`, `modern-cmdk`, `katex`, `mathjs`, `three`, `lucide-react`, `@tanstack/react-virtual`, `tailwind-merge`, `class-variance-authority`, `clsx`: client or pure libraries with no Next server hook (not individually grepped).
- Not present in apps/web/package.json or node_modules: nuqs (or any URL-state library), next-themes (the theme is handled in-app: lib/theme-constants.ts, a cookie read in the root layout and an inline script), @auth/core as a direct dep (transitive only).
- Installed Next facts relevant to the flag swap (apps/web/node_modules/next/dist/server/config.js): :1100-1110 `experimental.useCache` is read only when set and is deprecated in favour of top-level `cacheComponents` (config-shared.d.ts:1336-1338 `@deprecated use top-level cacheComponents instead`); :494-496 when `cacheComponents` is enabled without `partialPrefetching` set, a warning asks to set it to true or false (:489-490 `partialPrefetching` requires `cacheComponents`); :503 `experimental.ppr` is a hard-deprecated error ("merged into cacheComponents").

## 9. Verdict table (versions as installed, 2026-11-19)

| library | installed | upstream says about Cache Components | verdict | what this app must change |
|---|---|---|---|---|
| next-intl | 4.15.3 (latest) | Supported via `next/root-params` since Next 16.3; issue 1493 closed 2026-08-04; blog nextjs-root-params | supported with a change in this app | i18n/request.ts to `rootParams.locale()`, `<html>` into app/[locale]/layout.tsx (root layout is app/layout.tsx today), drop 5 `setRequestLocale` calls, review `now: new Date()`, explicit locale in actions/route handlers |
| next-auth | 5.0.0-beta.32 (latest beta) | Nothing in docs/issues; `auth()` reads headers() (lib/index.js:60,106) | unknown (library); supported with a change in this app | Suspense around `auth()` in 3 pages and rsc-client.ts |
| @auth/prisma-adapter, @auth/core | 2.11.3, 0.41.3 (latest) | Not a Next hook | supported as installed | none |
| @serwist/next, serwist | 10.0.0-preview.14 (latest preview) | No Cache Components issue; webpack-plugin only | supported as installed | re-test offline precache (app side) |
| @sentry/nextjs | 11.15.0 (latest) | First-class: reads top-level `cacheComponents` (buildTime.js:37); `use cache` spans; issues 24298/24944 closed | supported as installed | none; note it ignores `experimental.useCache` |
| @apollo/client + client-integration-nextjs | 4.4.0-alpha.1 / 0.14.5 (latest alpha / latest) | Nothing found | unknown (library); supported with a change in this app | Suspense for the two `query()` pages; auth() inside registerApolloClient |
| @vercel/analytics | 2.1.0-canary.5 (beta tag; 2.2/2.3-canary exist untagged) | Nothing found; self-suspended client component | supported as installed | none (pin follow-up) |
| @vercel/speed-insights | 2.1.0 (latest) | Nothing found; self-suspended client component | supported as installed | none |
| @nosecone/next, nosecone | 1.16.0 (latest) | Next CSP doc: nonce CSP incompatible with PPR/static shell (:397) | not supported as wired (design conflict, no upstream issue) | decide nonce vs SRI/hash CSP; root-layout cookies()/headers() reads need Suspense |
| nuqs, next-themes | not installed | n/a | n/a | n/a |

Follow-ups noticed, not done: (1) @vercel/analytics 2.2.0-canary and 2.3.0-canary exist on npm above the pinned 2.1.0-canary.5 (peak-modern law: pin owner decides); (2) @apollo/client-integration-nextjs peer range `^4.0.0` versus installed 4.4.0-alpha.1 (semver inference); (3) next-intl #2412 fix release not located (read the installed navigation code before relying on `useRouter` under the flag).

# B. apps/web census (read-only; head 17391b3, branch modernize/2026-11-16, clean tree)

Paths are relative to apps/web unless stated. Method: grep and reading, nothing run.
Installed pins (apps/web/package.json): next 16.5.0-canary.56 (:54), next-intl 4.15.3 (:56), next-auth 5.0.0-beta.32 (:55), @sentry/nextjs 11.15.0 (:39), @serwist/next 10.0.0-preview.14 (:40).

## 1. next.config.ts whole

File: next.config.ts (139 lines). Imports :1-8: node:path resolve, withSentryConfig from '@sentry/nextjs/config', withSerwistInit from '@serwist/next', NextConfig type, createNextIntlPlugin from 'next-intl/plugin', offlinePrecacheEntries (./app/sw-offline), legacyRedirects (./lib/legacy-redirects), stackEnv (./lib/stack-env).

Options of the `nextConfig: NextConfig` object (:21-101):
| line | option | value |
|---|---|---|
| 22 | reactStrictMode | true |
| 27 | env | { ...stackEnv } (build-time constants) |
| 32 | reactCompiler | true |
| 35-37 | turbopack.root | resolve(import.meta.dirname, '../../') |
| 40-46 | images | formats avif+webp; deviceSizes [640,750,828,1080,1200,1920,2048,3840]; imageSizes [16,32,48,64,96,128,256,384]; qualities [50,75,90,100]; minimumCacheTTL 14400 |
| 49-70 | experimental | useCache: true (:59); optimizePackageImports [lucide-react, motion/react, radix-ui, katex, three, mathjs] (:62-69) |
| 73-75 | redirects() | returns legacyRedirects() |
| 78-100 | async headers() | /api/:path* (nosniff, X-Frame-Options DENY, Referrer-Policy); /api/auth/:path* (Cache-Control no-store, max-age=0); /wasm/:path* (Content-Type application/wasm, Cache-Control public, max-age=31536000, immutable) |
No `cacheComponents`, no `output`, no `cacheLife`/`cacheHandlers`, no `serverExternalPackages`, no `typedRoutes`, no `staleTimes`, no `ppr`, no `dynamicIO` key anywhere in the file (grep).

The useCache comment, verbatim (:50-58), directly above `useCache: true,` (:59):
```
    // Enables the 'use cache' directive for per-function caching. Next 16 marks
    // the flag `@deprecated` in favour of top-level `cacheComponents` and logs
    // "`experimental.useCache` is deprecated" when it loads this config, but
    // still honours it (next/dist/server/config.js); the version-16 upgrade
    // guide lists it as removed. No route segment config (`dynamic`,
    // `revalidate`, `fetchCache`) remains to block the switch, but
    // `cacheComponents` also turns on instant-navigation validation for every
    // route, so it is its own migration (see the installed
    // next/dist/docs/01-app/02-guides/migrating-to-cache-components.md).
    useCache: true,
```
Header doc comment (:10-20) also says: "The `use cache` directive (via `experimental.useCache`, deprecated but still read; see below)" (:16).

Wrappers and order:
- :103 `const withNextIntl = createNextIntlPlugin('./i18n/request.ts');`
- :107 offlinePageRevision = process.env['VERCEL_GIT_COMMIT_SHA'] ?? crypto.randomUUID()
- :109-115 `withSerwist = withSerwistInit({ swSrc 'app/sw.ts', swDest 'public/sw.js', disable: NODE_ENV === 'development', additionalPrecacheEntries: offlinePrecacheEntries(rev) })`
- :117 `export default withSentryConfig(withSerwist(withNextIntl(nextConfig)), {...})`: order inner to outer: next-intl, Serwist, Sentry. Sentry options (:123-138): silent true; authToken only if SENTRY_AUTH_TOKEN set; bundleSizeOptimizations.excludeDebugStatements true; sourcemaps.deleteSourcemapsAfterUpload true.
- Bundle analyzer: NOT present (grep "ANALYZE|bundle-analyzer" in next.config.ts and package.json: no match).
- Comment :17-18 states webpack production builds because @serwist/next injects the SW through a webpack plugin; Turbopack dev.

What this implies: the only cache-related key is experimental.useCache; the three wrappers all wrap the same object, so switching the key touches one line in nextConfig and the wrappers pass it through (verify each passes unknown keys: next-intl, Serwist, Sentry).
Section 1 count: 1 file, 8 top-level option rows, 2 experimental keys, 3 wrappers, 0 analyzers.

## 2. Routes under apps/web/app

Method: `find app -type f` for page, layout, route, loading, error, global-error, not-found, template, default, opengraph-image, sitemap, robots, manifest, then grep of each non-test file. "Top" = whether the file starts with 'use client' (first 3 lines). File-kind counts by find (non-test): page.tsx 48, layout.tsx 18, loading.tsx 10, error.tsx 1, not-found.tsx 1, route.ts 6, plus app/global-error.tsx, app/manifest.ts, app/robots.ts, app/sitemap.ts, app/[locale]/opengraph-image.tsx. Absent (0 hits): template.tsx, default.tsx, any error.tsx other than [locale]/error.tsx, any `@slot` or `(group)` folder, middleware.ts (proxy.ts instead, section 6). One dynamic top-level segment `[locale]` (8 locales: i18n/routing.ts:4-5). The root layout is app/layout.tsx, above `[locale]`.
"Dyn APIs" lists only real call sites found by grep (file:line), not words in comments. `getTranslations('ns')` without a locale argument reads the request locale from the next-intl request config (section 6); `getTranslations({locale,...})` takes it from params through localeFromParams (app/[locale]/locale-params.ts:10, which awaits params).

### 2a. Root level (app/)
| path | kind | top | async | Dyn APIs |
|---|---|---|---|---|
| app/layout.tsx:128 | root layout | server | async | `await cookies()` (:133), `await getLocale()` (:139), `await headers()` (:141, reads content-security-policy for the nonce); `generateViewport` (:98) is async and also `await cookies()` (:99) |
| app/global-error.tsx:252 | global-error | client (:1) | sync | none |
| app/manifest.ts:15 | metadata route | server | sync | none |
| app/robots.ts:14 | metadata route | server | sync | none |
| app/sitemap.ts:131 | metadata route | server | sync | none (header :20 says one file, no generateSitemaps) |
| app/api/auth/[...nextauth]/route.ts:12 | route handler GET, POST | server | n/a | `export { GET, POST } from '../../../../auth'` (apps/web/auth.ts NextAuth handlers) |
| app/api/graphql/route.ts:16,20 | route handler GET, POST | server | n/a | `createHandler({ auth })` (:14); auth runs inside the handler |
| app/api/graphql/stream/route.ts:148-149 | route handler GET, POST (`handle`) | server | async | `await auth()` (:46, :135); `prisma.user.findUnique` (:50) |
| app/api/health/route.ts:7 | route handler GET | server | async | none; response header `Cache-Control: no-store` (:20) |
| app/api/worksheets/route.ts:8 | route handler GET | server | async | `await auth()` (:9) |
| app/api/worksheets/[id]/route.ts:8 | route handler DELETE | server | async | `await params` (:9), `await auth()` (:11), `prisma.worksheet.findUnique` (:16), `prisma.worksheet.update` (:26) |

### 2b. app/[locale]/ (layout chain: app/layout.tsx > app/[locale]/layout.tsx > segment layout > page)
Only the root layout and [locale]/layout.tsx are async layouts; every other layout (16) is a sync server component whose only async export is `generateMetadata` (section 3).

| path | kind | top | async | Dyn APIs |
|---|---|---|---|---|
| [locale]/layout.tsx:54 | layout | server | async | `await params` (:61), `notFound()` (:65), `setRequestLocale(locale)` (:67), `getTranslations('accessibility')` (:68); renders NextIntlClientProvider, MotionProvider, ApolloWrapper, AuthSessionProvider (client SessionProvider), Navigation (:87-93) |
| [locale]/page.tsx:108 (Home) | page | server | async | `localeFromParams(params)` (:109), `setRequestLocale` (:110), `getTranslations()` and `getTranslations('home.feature')` (:111) |
| [locale]/loading.tsx:3 | loading | server | async | `getTranslations('common')` (:4) |
| [locale]/error.tsx:11 | error | client (:1) | sync | useTranslations |
| [locale]/not-found.tsx:20 | not-found | client (:1) | sync | useTranslations |
| [locale]/[...rest]/page.tsx:13 | page (catch-all) | server | sync | `notFound()` (:14) |
| [locale]/opengraph-image.tsx:48 | image metadata route | server | async | `await params` (:49); `generateImageMetadata({params})` (:43) takes a plain params object; uses createTranslator, not getTranslations (comment :13-15) |
| [locale]/~offline/page.tsx:27 | page | server | async | `getTranslations` x2 (:29-30), `getLocale()` (:31) |
| [locale]/algorithms/loading.tsx:4 | loading | server | async | `getTranslations('common')` (:5) |
| [locale]/algorithms/page.tsx:222 | page | client (:1) | sync | `useSearchParams()` (:234) |
| [locale]/algorithms/astar:30, dijkstra:30, graph-traversal:30, meta-learning:27, mst:30, pagerank:27, quantum:27, transformers:31, zero-knowledge:25 (page.tsx) | 9 pages | server | async | `getTranslations('ns')` with no locale argument (the default function bodies); generateMetadata takes params |
| [locale]/auth/signin/page.tsx:116 | page | client (:1) | sync | `useSearchParams()` (:133); `signIn` from next-auth/react (:24) |
| [locale]/complex/page.tsx:17 | page | server | async | localeFromParams(params) (:18), `setRequestLocale` (:19), `getTranslations('complex')` (:20) |
| [locale]/forum/loading.tsx:4 | loading | server | async | `getTranslations('common')` |
| [locale]/forum/page.tsx:85 | page | client (:1) | sync | `useSession` (lib/auth/hooks), Apollo `FORUM_POSTS_QUERY` (client hook) |
| [locale]/forum/new/page.tsx:30 | page | server | async | `await auth()` (:32), localeFromParams (:31) |
| [locale]/forum/[id]/page.tsx:62 | page | server | async | `await params` (:63), React `cache` getPost (:12) wrapping `prisma.forumPost.findUnique` (:13); `getTranslations('forum')` in generateMetadata (:35) |
| [locale]/forum/user/[id]/page.tsx:25 | page | server | async | `await params` (:26), `prisma.user.findUnique` (:27) |
| [locale]/gpu-lab/loading.tsx:1 | loading | server | sync | none |
| [locale]/gpu-lab/page.tsx:161 | page | server | async | localeFromParams (:162), `getFormatter` (:166), `query(GPU_LAB_WORKSHEETS_QUERY)` in getGalleryWorksheets (:52) through lib/graphql/rsc-client.ts, whose client factory does `await auth()` (rsc-client.ts:40); try/catch returns [] (:52-59 region) |
| [locale]/learn/page.tsx:61 | page | server | async | localeFromParams (:62), `setRequestLocale` (:63), calls the `'use cache'` helper getLearnPageData (:35-36) |
| [locale]/learn/[topic]/page.tsx:82 | page | server | async | `await params` (:87), `setRequestLocale` (:89), `getTranslations('learn')` (:90), `'use cache'` helper getTopicStaticContent (:65-66), `await auth()` (:101), `prisma.userProgress.findUnique` (:103), `prisma.favorite.findMany` (:108), `notFound()` (:94); `generateStaticParams` (:24) |
| [locale]/learn/[topic]/loading.tsx:1 | loading | server | sync | none |
| [locale]/matrix/page.tsx:30 | page | server | async | `getTranslations('matrix')` (:31) |
| [locale]/pde/page.tsx:56 | page | client (:1) | sync | none |
| [locale]/pde/3d/page.tsx:10 | page | server | sync | static `metadata` (:4); renders client PDE3DClient |
| [locale]/practice/page.tsx:688 | page | client (:1) | sync | `useSearchParams()` (:189, in a child component) |
| [locale]/problems/page.tsx:141 | page | server | async | `await searchParams` (:146); `fetchProblemsPage` -> `toManagerFilters` (`prisma.topic.findMany`, problems-filters.ts:102) and ProblemManager (lib/cms/problem-manager.ts:266 findMany, :287 count); `ProblemManager.getCatalogueStats()` (page :152; problem-manager.ts:306-308); `getTranslations('problems')`, `('common')` (:153-154) |
| [locale]/problems/[id]/page.tsx:65 | page | server | async | `await params` (:66); `resolveProblem` (React cache, resolve-problem.ts:120; ProblemManager.getProblemBySlug then getProblemById, problem-manager.ts:319 and :323); `getRelatedProblemCards` (resolve-problem.ts:134); `getTranslations('problems')` (:67) |
| [locale]/problems/[id]/loading.tsx:1 | loading | server | sync | none |
| [locale]/profile/page.tsx:10 | page | server | sync | static `metadata` (:4); renders client ProfileClient |
| [locale]/profile/loading.tsx:3 | loading | server | sync | none |
| [locale]/settings/page.tsx:215 | page | client (:1) | sync | none |
| [locale]/share/[code]/page.tsx:92 | page | server | async | `await params` (:93); React `cache` getSharedCalculation (:35) calling `query(SHARED_CALCULATION_QUERY)` (:36) via rsc-client |
| [locale]/share/[code]/loading.tsx:1 | loading | server | sync | none |
| [locale]/solver/page.tsx:17 | page | server | sync | generateMetadata (:6) async, takes params |
| [locale]/stats/page.tsx:27 | page | server | async | `getTranslations('stats')` (:28) |
| [locale]/symbolic/page.tsx:9 | page | server | sync | static `metadata` (:4) |
| [locale]/symbolic/taylor/page.tsx:11 | page | server | async | `getTranslations('symbolic')` (:12); static `metadata` (:5) |
| [locale]/units/page.tsx:184 | page | server | async | `getTranslations('units')` (:185) |
| [locale]/worksheet/page.tsx:17 | page | server | async | `await searchParams` (:23), `getTranslations('worksheet')` (:22), static `metadata` (:11) |
| [locale]/worksheet/loading.tsx:3 | loading | server | sync | none |
| [locale]/worksheets/page.tsx:19 | page | server | async | `await auth()` (:20), `listWorksheets(userId)` (lib/worksheets/list-worksheets.ts:32 `prisma.worksheet.findMany`), static `metadata` (:6) |
| [locale]/worksheets/loading.tsx:3 | loading | server | sync | none |

Client pages (top 'use client'; 16, found by head -3 over all page.tsx): algorithms, auth/signin, chaos, formulas, forum, fourier, game-theory, graphs-full, ml-algorithms, pde, plot, practice, problems/number-theory, settings, solver/ode, templates. Their segment layouts (sync server) carry the metadata. Server pages = 48 - 16 = 32.
Segment layouts (16, sync, metadata only): algorithms, auth/signin, chaos, formulas, forum, fourier, game-theory, graphs-full, ml-algorithms, pde, plot, practice, problems/number-theory, settings, solver/ode, templates (each `export default function XLayout({children})` plus generateMetadata; lines in section 3).

What this implies: the root layout reads cookies() and headers() on every request, so every route inherits request-time dependence at the root; pages that await auth(), searchParams, params or Prisma directly are the data-dependent sites; learn and learn/[topic] are the only pages that already use 'use cache'; three client pages use useSearchParams (Suspense check in section 7).

## 3. Route segment config exports, generateStaticParams, generateMetadata

Segment config exports (`export const dynamic|revalidate|fetchCache|runtime|dynamicParams|preferredRegion|maxDuration|experimental_ppr`) in apps/web and packages (grep over .ts .tsx .mjs, excluding node_modules, .next, dist): ZERO. The only `export const config` is in apps/web/proxy.ts (the proxy matcher, not a segment config; proxy.ts:136). This matches the next.config.ts comment (:54-56). Related cache signals that are not segment config: app/api/health/route.ts:20 `Cache-Control: no-store`; next.config.ts:88-91 `/api/auth/:path*` no-store and :92-98 `/wasm/:path*` immutable.

generateStaticParams (2 definitions):
- apps/web/app/[locale]/layout.tsx:39 returns `routing.locales.map((locale) => ({ locale }))` (sync); comment :35-38 "enables static rendering for each locale at build time".
- apps/web/app/[locale]/learn/[topic]/page.tsx:24 returns `TOPICS.map(({ slug }) => ({ topic: slug }))` (sync); comment :20-23: the locale segment is supplied by the parent layout.
- app/sitemap.ts:20 names generateSitemaps only in a comment.
Other generate* exports: `generateViewport` async at app/layout.tsx:98 (awaits cookies()); `generateImageMetadata` at app/[locale]/opengraph-image.tsx:43.

Metadata (grep of non-test .ts/.tsx under app: 41 `export async function generateMetadata`, 7 `export const metadata`, total 48):
- static `metadata` (7): app/layout.tsx:25, [locale]/pde/3d/page.tsx:4, [locale]/profile/page.tsx:4, [locale]/symbolic/page.tsx:4, [locale]/symbolic/taylor/page.tsx:5, [locale]/worksheet/page.tsx:11, [locale]/worksheets/page.tsx:6.
- generateMetadata (41), line numbers from grep: [locale]/layout.tsx:16; algorithms/layout.tsx:11; algorithms/{astar,dijkstra,graph-traversal,meta-learning,mst,pagerank,quantum,transformers}/page.tsx:11; algorithms/zero-knowledge/page.tsx:8; auth/signin/layout.tsx:11; chaos/layout.tsx:7; complex/page.tsx:7; formulas/layout.tsx:10; forum/layout.tsx:10; forum/new/page.tsx:8; forum/user/[id]/page.tsx:10 (no params argument); forum/[id]/page.tsx:29 (awaits params :34, DB read through React cache getPost); fourier/layout.tsx:7; game-theory/layout.tsx:10; gpu-lab/page.tsx:66; graphs-full/layout.tsx:7; learn/page.tsx:11; learn/[topic]/page.tsx:31; matrix/page.tsx:8; ml-algorithms/layout.tsx:7; page.tsx:93 (Home); pde/layout.tsx:12; plot/layout.tsx:7; practice/layout.tsx:7; problems/number-theory/layout.tsx:7; problems/[id]/page.tsx:31 (resolveProblem, DB); settings/layout.tsx:11; share/[code]/page.tsx:48 (GraphQL query through React cache); solver/ode/layout.tsx:7; solver/page.tsx:6; stats/page.tsx:7; templates/layout.tsx:7; units/page.tsx:7; ~offline/page.tsx:7 (no params, `getTranslations('offline')` reads the request locale).
- Pages with neither export: [locale]/problems/page.tsx, [locale]/[...rest]/page.tsx, [locale]/forum/page.tsx and the other client pages (they inherit from their layout).
Metadata functions that touch data: forum/[id] (Prisma), problems/[id] (ProblemManager), share/[code] (Apollo SchemaLink), gpu-lab does not (only translations).

What this implies: no segment config to migrate or delete; the two generateStaticParams are the existing prerender surface; metadata of three routes depends on request-scoped data via React cache().
Section 2 count: pages 48 (16 client, 32 server); layouts 18 (2 async: root and [locale]); loading 10 (3 async, 7 sync); error 1; not-found 1; global-error 1; route handlers 6 files (10 exported methods: auth GET+POST, graphql GET+POST, stream GET+POST, health GET, worksheets GET, worksheets/[id] DELETE); metadata routes 3 (manifest, robots, sitemap) + 1 opengraph-image; template 0; default 0.
Section 3 count: segment config exports 0; generateStaticParams 2; generateViewport 1; generateImageMetadata 1; generateMetadata 41; static metadata 7.

## 4. Request, dynamic and cache APIs and directives

Search: grep of apps/web (excluding node_modules, .next, tests for the call-site tables) and packages/* (contracts, database, graphql, math-engine, plot-engine, tsconfig, worker-kit) for `cookies(`, `headers(`, `draftMode`, `connection(`, `unstable_cache`, `unstable_noStore`, `noStore`, `revalidatePath`, `revalidateTag`, `updateTag`, `cacheLife`, `cacheTag`, `'use cache'`, `'use server'`, `next/cache`, `next/headers`, `unstable_`, `cache(` from react.

### 4a. Next request APIs
| API | call sites (file:line) | notes |
|---|---|---|
| `cookies()` | app/layout.tsx:99 (generateViewport), app/layout.tsx:133 (RootLayout) | the only imports of `next/headers` in apps/web and packages (app/layout.tsx:4 imports `cookies, headers`) |
| `headers()` | app/layout.tsx:141 (CSP nonce) | also read indirectly by next-intl (see 4e) and by next-auth (auth()) |
| `draftMode()` | none | |
| `connection()` | none | |
| `searchParams` as page prop | [locale]/problems/page.tsx:141-146 (`await searchParams`), [locale]/worksheet/page.tsx:17-23 | both async server pages |
| `params` as prop (awaited) | [locale]/layout.tsx:61; every generateMetadata via localeFromParams (locale-params.ts:10-11); pages complex:18, learn:62, learn/[topic]:87, forum/new:31, forum/[id]:63, forum/user/[id]:26, problems/[id]:66, share/[code]:93, gpu-lab:162, home:109; opengraph-image.tsx:49; api/worksheets/[id]/route.ts:9 | `generateImageMetadata` (opengraph-image.tsx:43) receives a non-Promise `{ params: { locale } }` |
| client `useSearchParams()` | algorithms/page.tsx:234, auth/signin/page.tsx:133, practice/page.tsx:189, components/calculator/calculator.tsx:43 | see section 7 |
| client `usePathname()` | components/layout/navigation.tsx:112,154 (next-intl `usePathname` from @/i18n/navigation), algorithms/page.tsx, lib/hooks/use-unauthenticated-redirect.ts | not request APIs for the server |

### 4b. Cache APIs
| API | result |
|---|---|
| `unstable_cache`, `unstable_noStore`, `noStore` | none in apps/web or packages |
| `revalidateTag`, `updateTag`, `refresh()`, `cacheLife`, `cacheTag` | none |
| `revalidatePath` | lib/actions/learn.ts:51 and :63 (`'/[locale]/learn'`, 'page'); lib/actions/problems.ts:217 (`'/[locale]/problems/[id]'`), :354 and :366 (`'/[locale]/problems'`); lib/actions/profile.ts:58 (`'/[locale]/profile'`); lib/actions/worksheet.ts:93 and :296 (`'/[locale]/worksheet'`), :342 (`'/[locale]/gpu-lab'`); all `'page'` type, all imported from `next/cache` (learn.ts:10, problems.ts:12, profile.ts:11, worksheet.ts:18) |
| React `cache()` (request memoisation) | [locale]/forum/[id]/page.tsx:12 (getPost); [locale]/problems/[id]/resolve-problem.ts:120 (resolveProblem); [locale]/share/[code]/page.tsx:35 (getSharedCalculation); lib/graphql/session-user.ts:12 (loadSessionUser, used by auth.ts jwt callback and rsc-client.ts:41) |
| GraphQL cache hints (Apollo Server, not Next) | packages/graphql/src/graphql/resolvers/forum.ts:146,200 (maxAge 30 PUBLIC); worksheet.ts:240,350 (maxAge 60 PUBLIC); schema.ts:34 `@cacheControl` directive |

### 4c. "use cache" directives (function level; no file-level directive)
- apps/web/app/[locale]/learn/page.tsx:36, inside `async function getLearnPageData()` (:35); body awaits getAllTopics() and getDefinitionCountByTopic() from math-engine (:38-39); no argument, returns topics and definitionCounts; comment :26-34 says the data is static. The page itself (:61-66) awaits params and calls setRequestLocale(locale) (:63) then this helper.
- apps/web/app/[locale]/learn/[topic]/page.tsx:66, inside `async function getTopicStaticContent(topic: MathTopic)` (:65); synchronous body calls getDefinitionsByTopic and getProblemsByTopic (:68-69), argument `topic` is a string-union value; comment :55-64. The page calls it at :97 and then does `await auth()` at :101.
- apps/web/app/[locale]/gpu-lab/page.tsx:9 states in a comment "no 'use cache' (cacheComponents intentionally not adopted)".
- No `'use cache: private'` or `'use cache: remote'` variant (grep of the string `use cache` over apps/web and packages: only the two directives above plus comments in learn/page.tsx:30, learn/[topic]/page.tsx:59, gpu-lab/page.tsx:9, next.config.ts:50).

### 4d. "use server" directives (all file level, first line)
| file | line | exported actions (line) |
|---|---|---|
| apps/web/auth-actions.ts | 1 | revokeAllSessions (:15) |
| apps/web/lib/actions/calculator.ts | 1 | evaluateExpression (:22), validateExpression (:77) |
| apps/web/lib/actions/learn.ts | 1 | toggleBookmark (:24) |
| apps/web/lib/actions/practice.ts | 1 | savePracticeAttempt (:36), completePracticeSession (:189), startPracticeSession (:338) |
| apps/web/lib/actions/problems.ts | 1 | submitAnswer (:82), requestHint (:255), toggleFavorite (:327) |
| apps/web/lib/actions/profile.ts | 1 | setAvatarIcon (:31) |
| apps/web/lib/actions/worksheet.ts | 1 | saveWorksheet (:50), loadWorksheet (:192), deleteWorksheet (:265), setWorksheetVisibility (:316) |
No `'use server'` in packages/*. Comments naming the rule: lib/actions/types.ts:6, lib/learning/user-progress.ts:9 (non-async exports live outside 'use server' modules).

### 4e. Indirect request reads in installed libraries (grounded in installed code)
- next-intl 4.15.3: `getRequestLocale` in apps/web/node_modules/next-intl/dist/esm/development/server/react-server/RequestLocale.js:32-33 returns `getCachedRequestLocale()` (the value setRequestLocale stored) or else `getLocaleFromHeader()`, which does `(await headers()).get(HEADER_LOCALE_NAME)` (:8, :17). The same file (:19-20) wraps a DYNAMIC_SERVER_USAGE error with the message "Usage of next-intl APIs in Server Components currently opts into dynamic rendering ... use the `setRequestLocale` API to enable static rendering". So a server component that calls getTranslations/getLocale without a locale argument and without a prior setRequestLocale reads headers().
- next-auth 5.0.0-beta.32: `await auth()` appears at 21 call sites (section 6); its internal reads of headers/cookies were not read in this census (not grounded here).

What this implies: dynamic APIs are concentrated: cookies+headers in the root layout, `await auth()` in 3 pages, 3 route handlers, 6 server-action modules and the RSC Apollo client factory, searchParams in 2 pages; 'use cache' exists in exactly 2 functions and neither reads a request API inside; the 9 revalidatePath calls were not checked against what cacheComponents would cache.
Section 4 count: cookies() 2 call sites; headers() 1; draftMode 0; connection 0; unstable_cache 0; unstable_noStore 0; revalidateTag 0; updateTag 0; cacheLife 0; cacheTag 0; revalidatePath 9 call sites in 4 files (learn 2, problems 3, profile 1, worksheet 3); 'use cache' 2 directives; 'use server' 7 files, 15 exported actions (1+2+1+3+3+1+4); React cache() 4 definitions; searchParams-as-prop pages 2; client useSearchParams 4.

## 5. Server-side data access: fetch, Apollo/GraphQL, Prisma

### 5a. fetch()
Grep of `fetch(` over apps/web/app, lib, components, auth.ts, auth.config.ts, auth-actions.ts, instrumentation.ts, proxy.ts (non-test): 5 call sites, ALL client-side code, none with `next:` options or `cache:` of the Next Data Cache kind:
- lib/export-client.ts:155 and :214 (`fetch(url, ...)` to the export Worker; NEXT_PUBLIC_EXPORT_SERVICE_URL, file header :4-9; browser caller)
- lib/hooks/use-worksheet-collab.ts:392 (`fetch('/api/graphql', ... cache: 'no-store' :396`), client hook
- lib/stores/calculator-store.ts:44 (`fetch('/api/graphql', ...)`), client store
- lib/graphql/client.ts:115 (`HttpLink ... fetchOptions: { cache: 'no-store' }`), only on the `typeof window !== 'undefined'` branch (:111-116)
Server-side `fetch()` with `next: { revalidate | tags }` or `cache:`: ZERO. (Third-party SDKs inside next-auth, @sentry/nextjs, @vercel/analytics fetch internally; not read.)

### 5b. Apollo / GraphQL on the server
| mechanism | file:line | callers |
|---|---|---|
| RSC client `registerApolloClient` -> `{ getClient, query, PreloadQuery }` | apps/web/lib/graphql/rsc-client.ts:37; factory does `await auth()` (:40) then `loadSessionUser` (:44) and builds an ApolloClient with `SchemaLink` + per-operation DataLoaders (:47-56 region); file starts with `import 'server-only'` (:24) | `query(...)` is called at [locale]/gpu-lab/page.tsx:54 (GPU_LAB_WORKSHEETS_QUERY, inside getGalleryWorksheets, try/catch -> []) and [locale]/share/[code]/page.tsx:36 (SHARED_CALCULATION_QUERY, inside React cache getSharedCalculation, shared by generateMetadata :48 and the page :92). `getClient()` and `PreloadQuery`: no call sites (grep) |
| SSR link for client components | apps/web/lib/graphql/client.ts:111-112 (`typeof window === 'undefined'`) -> createSsrSchemaLink() (lib/graphql/ssr-schema-link.server.ts, SchemaLink with ANONYMOUS context `user: null`, per-operation DataLoaders); `makeClient` is the `ApolloNextAppProvider makeClient` prop (components/providers/apollo-provider.tsx:30), mounted in [locale]/layout.tsx:88 for every route | client components that suspend during SSR: `useSuspenseQuery` at [locale]/forum/[id]/post-detail-client.tsx:132 (FORUM_POST_QUERY) and [locale]/forum/user/[id]/user-profile-client.tsx:63 (FORUM_USER_PROFILE_QUERY); `useQuery` in [locale]/forum/page.tsx:107 (FORUM_POSTS_QUERY, not Suspense) |
| GraphQL HTTP handler | packages/graphql/src/index.ts:15,149 `startServerAndCreateNextHandler` (@as-integrations/next 4.1.0); wired by apps/web/app/api/graphql/route.ts:14 `createHandler({ auth })` | /api/graphql GET and POST |
| in-process stream route | apps/web/app/api/graphql/stream/route.ts:46,135 (auth()), :50 prisma.user.findUnique | /api/graphql/stream GET and POST |
Cache hints on the GraphQL side only (not Next): packages/graphql/src/graphql/resolvers/worksheet.ts:240,350 maxAge 60 PUBLIC (publicWorksheets); forum.ts:146,200 maxAge 30 PUBLIC. gpu-lab/page.tsx:9-12 comment says the publicWorksheets resolver "sets a 60s PUBLIC cache hint" and setWorksheetVisibility revalidates the path (lib/actions/worksheet.ts:342).
Apollo packages and versions: @apollo/client-integration-nextjs is imported in rsc-client.ts:28-30 and client.ts:21 (apps/web/package.json:31 pins 0.14.5; @apollo/client 4.4.0-alpha.1 at :30).

### 5c. Prisma reachable from a server component, route handler, or the auth path (`prisma` from '@nextcalc/database'; nothing run)
| function (file:line of Prisma call) | reachable from |
|---|---|
| ProblemManager.getProblems (lib/cms/problem-manager.ts:266 findMany, :287 count) | [locale]/problems/page.tsx:126 via fetchProblemsPage (:120, called :151); resolve-problem.ts:152 getRelatedProblemCards (called from [locale]/problems/[id]/page.tsx:73) |
| ProblemManager.getCatalogueStats (problem-manager.ts:303; counts and groupBy :306-308) | [locale]/problems/page.tsx:152 |
| toManagerFilters -> prisma.topic.findMany (problems-filters.ts:102) | [locale]/problems/page.tsx (inside fetchProblemsPage) |
| ProblemManager.getProblemBySlug / getProblemById (problem-manager.ts:317 and :352 defs; findUnique inside, :319 and :323 and :354-355) | resolveProblem (resolve-problem.ts:120-122, React cache) called by [locale]/problems/[id]/page.tsx:67 and its generateMetadata (:36-37) |
| prisma.forumPost.findUnique (forum/[id]/page.tsx:13, inside React cache getPost) | forum/[id] generateMetadata (:29) and the page (:62) |
| prisma.user.findUnique (forum/user/[id]/page.tsx:27) | UserProfilePage (:25) |
| prisma.userProgress.findUnique (:103) and prisma.favorite.findMany (:108) | learn/[topic]/page.tsx TopicPage (:82), only when `await auth()` (:101) has a user id |
| listWorksheets -> prisma.worksheet.findMany (lib/worksheets/list-worksheets.ts:32) | [locale]/worksheets/page.tsx:26 and app/api/worksheets/route.ts:14 |
| prisma.worksheet.findUnique (:16) and update (:26) | app/api/worksheets/[id]/route.ts DELETE (:8) |
| prisma.user.findUnique (api/graphql/stream/route.ts:50) | stream route handler |
| loadSessionUser -> prisma.user.findUnique (lib/graphql/session-user.ts:13; React cache) | auth.ts jwt callback (auth.ts section "Every request re-reads the user row", ~:62-80), rsc-client.ts:44; so every `auth()` call that yields a token id reaches Prisma |
| PrismaAdapter(prisma) (auth.ts:35), auth events prisma.user.update (auth.ts:136), prisma.auditLog.create (:144, :167) | next-auth sign-in flow (route handlers app/api/auth/[...nextauth]) |
| GraphQL resolvers in packages/graphql (context.prisma, createDataLoaders) | through SchemaLink at gpu-lab and share pages and through /api/graphql |
| server actions (lib/actions/learn.ts:40-55, practice.ts:55-291, problems.ts:32-358, profile.ts:45-53, worksheet.ts:84-331; lib/learning/user-progress.ts:13; auth-actions.ts:22) | called from client components as 'use server' actions, not from server component render |
Also: lib/graphql/rsc-client.ts:32 and ssr-schema-link.server.ts:36 import `prisma` to build the SchemaLink context.
Pages that pass static data only (no Prisma, no fetch, no Apollo): home, algorithms/*, complex, matrix, stats, units, symbolic, symbolic/taylor, ~offline, learn (cached helper), settings, solver, pde, plot.

What this implies: the Data Cache (`fetch` next options) is unused on the server; data access is Prisma and in-process Apollo, so under cacheComponents these are request-time reads unless wrapped in 'use cache' (and then they cannot read cookies/headers inside); pages with Prisma/auth reads in the main render are forum/[id], forum/user/[id], learn/[topic], problems, problems/[id], worksheets, gpu-lab, share/[code].
Section 5 count: server-side fetch() 0 (5 client-side call sites in 4 files); RSC Apollo `query` call sites 2; SSR-link suspense queries 2 (+1 useQuery); Prisma-reaching server-render entry points 8 pages (problems, problems/[id], forum/[id], forum/user/[id], learn/[topic], worksheets, gpu-lab (via GraphQL), share/[code] (via GraphQL); the auth() path adds a Prisma read on any call that returns a token id); route handlers with Prisma 3 (graphql/stream, worksheets, worksheets/[id]) plus graphql and nextauth through their libraries.

## 1b. What the installed Next and next-intl say about the flag (supplement to section 1; grounded in node_modules, read today)

- next 16.5.0-canary.56 (apps/web/node_modules/next/package.json:3). next/dist/server/config-shared.d.ts:1818-1820 top-level `cacheComponents?: boolean` (doc :1811-1817: routes combine a prerendered shell with streamed dynamic content, `use cache` content joins the pre-render pass, also enables `cacheLife` and `cacheTag` and includes Partial Prerendering support); :1266-1269 `experimental.cacheComponents` tagged `@deprecated use top-level cacheComponents instead`; :1334-1338 `experimental.useCache?: boolean` tagged `@deprecated use top-level cacheComponents instead`; :1117-1120 `experimental.ppr?: boolean | 'incremental'` tagged `@deprecated This configuration option has been merged into cacheComponents`; :1349 `useCacheStaticRootParamTracking?: boolean` (doc :1344-1348: Turbopack production builds only; next/dist/server/config.js:460-461 throws if it is true and not Turbopack); :1333 `useCacheTimeout`.
- next/dist/server/config.js:1100-1121 (read): when `useCache` is defined and `cacheComponents` is false it logs once "`experimental.useCache` is deprecated. Please use the top-level `cacheComponents` option instead in <config file>." (:1118, this is the string in the build log, section 8); when both are set it logs "`experimental.useCache` is no longer needed, because `cacheComponents` already enables the `"use cache"` directive. You can remove it from <file>." (:1116); `useCache: false` together with `cacheComponents: true` throws (:1111-1112). :1100-1103 mirrors `cacheComponents` into `result.experimental.cacheComponents` for legacy builders.
- Installed guide named in the config comment: next/dist/docs/01-app/02-guides/migrating-to-cache-components.md (exists; also in the same folder: authentication-with-cache-components.md, caching-without-cache-components.md, incremental-static-regeneration-cache-components.md, instant-navigation.md, and a `migrating/` folder). `grep root-params` in migrating-to-cache-components.md: no match (command printed no lines).
- next/root-params exists as a module in the installed Next (apps/web/node_modules/next/root-params.d.ts, header: "The actual types are generated into .next/types/root-params.d.ts ... `declare module 'next/root-params'`").
- next-intl 4.15.3: dist/types/server/react-server/getRequestConfig.d.ts:15-29 marks `requestLocale` `@deprecated Please migrate to next/root-params` (:28); dist/types/server/react-server/RequestLocaleCache.d.ts:4 marks `setCachedRequestLocale` with the same deprecation; dist/esm/development/server.react-server.js:9 exports that function as `setRequestLocale` (so the `setRequestLocale` the app imports is the deprecated-tagged function); dist/esm/development/server/react-server/RequestLocaleCache.js:13-17 is that React `cache()`-backed store. i18n/request.ts:17-18 uses `requestLocale` (section 6).
- Repo docs already recording the state: docs/ROADMAP.md:11 (row "cacheComponents (Next.js 16 Partial Prerendering) with next-intl": says next-intl issue #1493 closed 2026-08-04, installed next-intl 4.15.3 marks requestLocale deprecated, "an earlier attempt was made and reverted", pending work is migrating request-locale access to `next/root-params` then enabling cacheComponents page by page); CHANGELOG.md:120 says "Reference-data API routes adopt `use cache` + `cacheLife`/`cacheTag` ... instead of `force-dynamic`" but there is no `cacheLife`/`cacheTag`/`force-dynamic` anywhere in apps/web or packages today (section 4 grep): that CHANGELOG line does not match the tree.
What this implies: the flag is a pure alias of what top-level cacheComponents turns on; setting both warns, setting only cacheComponents silences the warning and also changes rendering (the config comment :54-58 says so).

## 6. Auth and i18n request plumbing

### 6a. next-intl
- Plugin: next.config.ts:103 `createNextIntlPlugin('./i18n/request.ts')`, first (innermost) wrapper (section 1).
- Request config: apps/web/i18n/request.ts:17 `getRequestConfig(async ({ requestLocale }) => {` ; `await requestLocale` (:18); `hasLocale(routing.locales, requested) ? requested : routing.defaultLocale` (:20); loads English always (`messageImports.en()`), merges the requested locale over it (mergeMessages, i18n/merge-messages.ts); returns `locale`, `messages`, `timeZone: 'UTC'` (:33), `now: new Date()` (:39, per-request timestamp comment :34-38).
- Routing: i18n/routing.ts `defineRouting({ locales: ['en','ru','es','uk','de','fr','ja','zh'], defaultLocale: 'en' })` (no `localePrefix`, no `pathnames`, so defaults); i18n/navigation.ts exports `Link, redirect, usePathname, useRouter, getPathname` from `createNavigation(routing)`.
- `setRequestLocale` call sites (5, all in server components): app/[locale]/layout.tsx:67 (after `hasLocale` check), app/[locale]/page.tsx:110, app/[locale]/complex/page.tsx:19, app/[locale]/learn/page.tsx:63, app/[locale]/learn/[topic]/page.tsx:89. Not called in the other server pages; their `getTranslations('ns')` calls (section 2) resolve the locale from `getRequestLocale()` which reads the `x-next-intl-locale` header when no cached value exists (next-intl RequestLocale.js:32-33, :8, :17; section 4e). Because the cache is React `cache()`-scoped to the request, the layout's call at layout.tsx:67 also sets it for the page of the same request (RequestLocaleCache.js:13-17); that cross-component effect is next-intl behaviour, not verified at runtime here.
- Server components calling `getTranslations`/`getLocale`/`getFormatter` with no locale argument: app/layout.tsx:139 (`getLocale()`, root layout above [locale]); [locale]/layout.tsx:68; [locale]/loading.tsx:4, algorithms/loading.tsx:5, forum/loading.tsx:5; 9 algorithm pages; complex:20; forum/[id] metadata :35; forum/user/[id] metadata :11; home:111; learn/[topic]:90; matrix:31; problems:153-154; problems/[id]:40,67; quantum:28; stats:28; symbolic/taylor:12; units:185; worksheet:22; ~offline :8,29-31. Components using the explicit `{ locale }` form: every layout `generateMetadata` and the rest of the metadata functions (via localeFromParams).
- `NextIntlClientProvider` rendered with no props in [locale]/layout.tsx:74 (comment :71-72: v4 inherits messages/locale/formats from i18n/request.ts).
- opengraph-image.tsx avoids next-intl/server on purpose (comment :13-15).

### 6b. Proxy (middleware)
- File: apps/web/proxy.ts (no middleware.ts exists). Default export `auth((req) => {...})` from `NextAuth(authConfig)` built in the file (:89 `const { auth } = NextAuth(authConfig);`, config-only, no adapter; file header :1-16 says it runs on the Node.js runtime).
- Steps (file comments): 1 nosecone CSP with a per-request nonce via `nosecone(noseconeConfig)` (+ `permissions-policy`); 2 next-intl locale routing `createIntlMiddleware(routing)` called with a copy of the request carrying the CSP header (so Next reads the nonce, which app/layout.tsx:141 then reads from `headers()`); 3 protected-route check: `isProtectedPath(path) && !isLoggedIn` -> 307 to `/<locale>/auth/signin?callbackUrl=...`, signed-in user on `/auth/signin` -> 307 to `safeCallbackUrl`; 4 layers the security headers on the intl response. PROTECTED_ROUTES = ['/worksheets', '/settings', '/forum/new', '/profile'] (lib/auth/protected-routes.ts:10).
- Matcher: `export const config = { matcher: [...] }` at proxy.ts:136-165; one literal string at :163 `'/((?!(?:api|_next/static|_next/image|favicons|icons|wasm)(?:/|$)|(?:favicon[.]ico|sw[.]js(?:[.]map)?|swe-worker[^/]*|manifest[.]webmanifest|icon(?:-[^/]*)?[.](?:svg|png)|sitemap[.]xml|robots[.]txt|apple-touch-icon[.]png|favicon-(?:16|32)[.]png)$).*)'`. So pages run through the proxy; `/api/*` and `_next` assets do not.
- Test: apps/web/proxy.test.ts exists (not read in detail).
- Build log lists `ƒ Proxy (Middleware)` (section 8).

### 6c. Auth session reads
- NextAuth setup: apps/web/auth.ts exports `handlers: { GET, POST }`, `auth`, `signIn`, `signOut` from `NextAuth({ ...authConfig, adapter: PrismaAdapter(prisma) (:35), session: { strategy: 'jwt', maxAge: 30d }, callbacks ... })`; jwt callback reloads the user row through `loadSessionUser` (React cache) on every call (auth.ts:62-80 comment and code). auth.config.ts: providers GitHub/Google only if env credentials exist, `pages: { signIn: '/auth/signin' }` (:75-76), secret from AUTH_SECRET (:67).
- `await auth()` call sites (21; all from `@/auth`; the proxy builds its own `auth` at proxy.ts:89): server components: [locale]/forum/new/page.tsx:32, [locale]/learn/[topic]/page.tsx:101, [locale]/worksheets/page.tsx:20; route handlers: api/graphql/stream/route.ts:46 and :135, api/worksheets/route.ts:9, api/worksheets/[id]/route.ts:11, api/graphql/route.ts via `createHandler({ auth })` (:12-14, injected, not a direct call); RSC Apollo client factory lib/graphql/rsc-client.ts:40; server actions: auth-actions.ts:16, lib/actions/learn.ts:32, practice.ts:48,197,343, problems.ts:123,260,335, profile.ts:38, worksheet.ts:62,219,273,324. `getServerSession`: 0 hits.
- Client session: components/providers/session-provider.tsx:22 `SessionProvider` from next-auth/react, mounted in [locale]/layout.tsx:89; `useSession` wrapper in lib/auth/hooks.ts:77 (14 `useSession(` call sites in app/lib/components, grep).
- Protected pages enforce at the proxy; server components additionally read the session only in the three pages above (forum/new redirects a guest, worksheets renders a signed-out state, learn/[topic] loads bookmarks).

What this implies: every request enters the proxy (nonce, locale header, auth), the root layout then reads cookies and headers, and next-intl reads a header unless setRequestLocale ran; only the 5 server components listed in 6a pin the locale.
Section 1b count: 8 installed or repo facts cited (config-shared.d.ts, config.js, guide folder, root-params module, 2 next-intl deprecation tags, ROADMAP row, CHANGELOG mismatch).
Section 6 count: setRequestLocale 5 call sites; request-config files 1 (i18n/request.ts); proxy files 1 (proxy.ts) with 1 matcher string; `await auth()` call sites 21 = 3 server pages + 4 in route handlers (stream 2, worksheets 1, worksheets/[id] 1) + 1 RSC Apollo factory + 13 in server actions (auth-actions 1, learn 1, practice 3, problems 3, profile 1, worksheet 4); the graphql route handler receives `auth` by injection (0 direct call sites); getServerSession 0.

## 7. Suspense boundaries and loading.tsx

loading.tsx (10 files): app/[locale]/loading.tsx (async, translated spinner), algorithms/loading.tsx (async), forum/loading.tsx (async), gpu-lab/loading.tsx, learn/[topic]/loading.tsx, problems/[id]/loading.tsx, profile/loading.tsx, share/[code]/loading.tsx, worksheet/loading.tsx, worksheets/loading.tsx (the last seven are sync). Unit test for the root one: app/[locale]/loading.test.tsx. No loading.tsx for: home page itself (covered by [locale]/loading.tsx at the segment above), problems, stats, units, learn (list), settings, forum/new, forum/user/[id], etc.
`<Suspense` in app code (non-test; grep `Suspense`): 
| file:line | fallback | what it wraps |
|---|---|---|
| app/[locale]/algorithms/page.tsx:227 | `<AlgorithmsView searchParams={new URLSearchParams()} />` (prerenders the unfiltered list, comment :223-226) | AlgorithmsContent (useSearchParams :234) |
| app/[locale]/auth/signin/page.tsx:118 | spinner div | SignInContent (useSearchParams :133) |
| app/[locale]/practice/page.tsx:690 | `null` | PracticePageInner (useSearchParams :189; comment :684-687 "requires a Suspense boundary for static prerendering") |
| app/[locale]/forum/[id]/post-detail-client.tsx:114 | DetailSkeleton | PostDetailContent (useSuspenseQuery :132) |
| app/[locale]/forum/user/[id]/user-profile-client.tsx:229 | ProfileSkeleton | UserProfileContent (useSuspenseQuery :63) |
| app/[locale]/profile/profile-client.tsx:454 | ProfileSkeleton | ProfileDashboardContent |
| components/plots/PlotContainer.tsx:291 | PlotSkeleton | plot children (inside PlotErrorBoundary) |
No `<Suspense>` in app/layout.tsx, app/[locale]/layout.tsx, or app/[locale]/page.tsx (grep). components/calculator/calculator.tsx:40-42 says its `useSearchParams` (:43) "is always wrapped in <Suspense> by page.tsx", but app/[locale]/page.tsx has no Suspense (grep) and Calculator is rendered only through `dynamic(..., { ssr: false })` in app/[locale]/_components/home-calculator.tsx:23-26, so it never runs on the server; the comment text and the tree disagree (note, not a fix).
Other `dynamic(` / `ssr: false` uses: 40 lines in app, components, lib match `dynamic(`, `ssr: false` or the next/dynamic import (grep count, not enumerated).
Server components that `await` at the page top level under no page-local Suspense boundary (the segment `loading.tsx` is their implicit boundary where it exists): every async page in section 2.
Streaming-error markers: e2e/smoke.spec.ts:34-38 treats `<!--$!-->`/`$?`/`$~` comment nodes as failures (grep of the file head).
What this implies: Suspense is used where useSearchParams or Apollo suspense queries demand it; the three layouts and the home page have none, so under cacheComponents the request-time reads at the root layout (cookies, headers) and every `await params`, `auth()` or Prisma call outside a boundary are the places where a boundary question will arise; this census does not run the validation.
Section 7 count: loading.tsx 10; `<Suspense` boundaries 7 (in 7 files); useSearchParams call sites 4 (3 under a Suspense, 1 under ssr:false dynamic import); useSuspenseQuery sites 2 (both under a Suspense).

## 8. Last production build route table (verbatim)

Source: .claude/run/2026-11-16/e2e/deps-1119j/build.log (115 lines; the "Route (app)" block starts at line 43). Other lines of the same log: `$ next build --webpack` (:13), `Next.js 16.5.0-canary.56 (webpack)` (:14), the warning "experimental.useCache is deprecated. Please use the top-level `cacheComponents` option instead in next.config.ts." (:16), the experiments list with `useCache` ticked (:19-21), and "Generating static pages using 23 workers (457/457) in 6.2s" (:39). The log does not name the git commit it was built from; its Next version equals the installed 16.5.0-canary.56. Table copied with the `@nextcalc/web:build: ` prefix stripped, nothing else changed:

```
Route (app)
┌ ƒ /_not-found
├ ƒ /[locale]
├ ƒ /[locale]/[...rest]
├ ƒ /[locale]/~offline
├ ƒ /[locale]/algorithms
├ ƒ /[locale]/algorithms/astar
├ ƒ /[locale]/algorithms/dijkstra
├ ƒ /[locale]/algorithms/graph-traversal
├ ƒ /[locale]/algorithms/meta-learning
├ ƒ /[locale]/algorithms/mst
├ ƒ /[locale]/algorithms/pagerank
├ ƒ /[locale]/algorithms/quantum
├ ƒ /[locale]/algorithms/transformers
├ ƒ /[locale]/algorithms/zero-knowledge
├ ƒ /[locale]/auth/signin
├ ƒ /[locale]/chaos
├ ƒ /[locale]/complex
├ ƒ /[locale]/formulas
├ ƒ /[locale]/forum
├ ƒ /[locale]/forum/[id]
├ ƒ /[locale]/forum/new
├ ƒ /[locale]/forum/user/[id]
├ ƒ /[locale]/fourier
├ ƒ /[locale]/game-theory
├ ƒ /[locale]/gpu-lab
├ ƒ /[locale]/graphs-full
├ ƒ /[locale]/learn
├ ƒ /[locale]/learn/[topic]
├ ƒ /[locale]/matrix
├ ƒ /[locale]/ml-algorithms
├ ● /[locale]/opengraph-image/[__metadata_id__]
├ ƒ /[locale]/pde
├ ƒ /[locale]/pde/3d
├ ƒ /[locale]/plot
├ ƒ /[locale]/practice
├ ƒ /[locale]/problems
├ ƒ /[locale]/problems/[id]
├ ƒ /[locale]/problems/number-theory
├ ƒ /[locale]/profile
├ ƒ /[locale]/settings
├ ƒ /[locale]/share/[code]
├ ƒ /[locale]/solver
├ ƒ /[locale]/solver/ode
├ ƒ /[locale]/stats
├ ƒ /[locale]/symbolic
├ ƒ /[locale]/symbolic/taylor
├ ƒ /[locale]/templates
├ ƒ /[locale]/units
├ ƒ /[locale]/worksheet
├ ƒ /[locale]/worksheets
├ ƒ /api/auth/[...nextauth]
├ ƒ /api/graphql
├ ƒ /api/graphql/stream
├ ƒ /api/health
├ ƒ /api/worksheets
├ ƒ /api/worksheets/[id]
├ ○ /manifest.webmanifest
├ ○ /robots.txt
└ ○ /sitemap.xml


ƒ Proxy (Middleware)

○  (Static)   prerendered as static content
●  (SSG)      prerendered as static HTML (uses generateStaticParams)
ƒ  (Dynamic)  server-rendered on demand

```

Counts (grep of the table rows, the lines starting with a tree glyph): `ƒ` Dynamic 55 route rows (1 `/_not-found`, 48 `/[locale]/...` page routes, 6 `/api/*`); `○` Static 3 (`/manifest.webmanifest`, `/robots.txt`, `/sitemap.xml`); `●` SSG 1 (`/[locale]/opengraph-image/[__metadata_id__]`); partial 0 (the legend has three entries and no Partial Prerender marker). Plus 1 `ƒ Proxy (Middleware)` line. Total route rows 59.
No `[locale]` page appears as `●` or `○`, including `/[locale]` itself, although app/[locale]/layout.tsx:39 defines generateStaticParams for 8 locales and learn/[topic] defines its own (section 3). The log says 457 static pages were generated, while the table has 4 `●`/`○` rows; the 457 cannot be mapped to rows from this log alone (not determined here).
What this implies: at this head, with `experimental.useCache` only, every page route is server-rendered on demand, consistent with the root layout reading cookies() and headers() (section 2a); `use cache` is already enabled and the two cached functions compile.
Section 8 count: ƒ 55; ○ 3; ● 1; partial 0; proxy 1; route rows 59 (55+3+1).

## 9. Tests and CI that assert caching or rendering mode

Search: grep of apps/web/e2e, apps/web/test, `*.test.ts(x)` under apps/web, apps/web/playwright.config.ts and .github for `x-nextjs-*`, `prerender`, `cache-control`, `no-store`, `s-maxage`, `force-static`, `force-dynamic`, `useCache`, `cacheComponents`, `use cache`, `revalidatePath`, `generateStaticParams`, `static`.
- Zero hits for `x-nextjs-cache`, `x-nextjs-prerender`, `x-vercel-cache`, `s-maxage`, `force-static`, `force-dynamic`, `cacheComponents`, `useCache` and the literal `use cache` in any test, e2e spec, playwright config or workflow.
- Unit tests tied to cache or rendering APIs (Vitest, mocks; no real Next rendering):
  - lib/actions/learn.test.ts:14, practice.test.ts:24, problems.test.ts:43, profile.test.ts:15, worksheet.test.ts:12 mock `next/cache` as `{ revalidatePath: vi.fn() }`; problems.test.ts:405 and :414 assert `revalidatePath` was called exactly once with `('/[locale]/problems', 'page')`; the others only mock it.
  - app/layout.test.ts:12-18 mocks `next/headers` (`headers` returning a content-security-policy header, `cookies` returning the theme cookie) and `next-intl/server` `getLocale`; it tests generateViewport and RootLayout.
  - setRequestLocale assertions: app/[locale]/complex/page.test.tsx:4-17 (called with 'ja'), learn/page.test.tsx:3-17 ('fr'), learn/[topic]/page.test.tsx:4-49 ('de'), page.test.tsx:6-54 ('de'); layout.test.tsx:5 and learn/page.metadata.test.tsx:7 mock it as `vi.fn()`.
  - app/[locale]/learn/[topic]/page.test.tsx:19,25 imports generateStaticParams and checks the topic slugs.
  - app/sitemap.test.ts:17 and :84 ("lists the static pages and learn topics in every locale", "lists every static page or names it in PRIVATE_ROUTES"): sitemap contents, not render mode.
  - Route handler tests mock auth and prisma: app/api/graphql/stream/route.test.ts, app/api/worksheets/route.test.ts, app/api/worksheets/[id]/route.test.ts; also auth-actions.test.ts. apps/web/proxy.test.ts exists (not read in detail).
  - No test runs a `'use cache'` function under Next's cache runtime: learn/page.test.tsx and learn/[topic]/page.test.tsx import the pages as plain modules.
- Playwright e2e (apps/web/e2e, 38 top-level *.spec.ts plus fixtures/ and visual/): none asserts a rendering mode or a cache header. Cache-adjacent content: e2e/offline.spec.ts:19-39 (Cache Storage listing, precached offline page), e2e/line.spec.ts:353 (`Network.setCacheDisabled`), e2e/smoke.spec.ts:34-38 (fails a page when a streamed Suspense marker `$!`, `$?` or `$~` remains) and :22 DATABASE_ROUTES (`/problems` may show the error boundary without a database).
- playwright.config.ts:99-104: `webServer.command` is `pnpm start --port ${PORT}` under CI (production `next start`) and `pnpm dev` otherwise; `reuseExistingServer: !isCI`.
- CI (.github/workflows, 3 files: ci.yml, deploy-workers.yml, e2e-nightly.yml): ci.yml:124 `pnpm build $TURBO_AFFECTED` (build job, AUTH_SECRET placeholder); smoke job builds web (:159) and runs `e2e/smoke.spec.ts --project=chromium` (:185); line-e2e builds web (:225) and runs line.spec.ts (:247), a visual axe subset (:250) and line-performance.spec.ts (:253); e2e-nightly.yml:40 builds web and :53 runs `pnpm --filter @nextcalc/web run test:e2e`. deploy-workers.yml is not the web app. No workflow step reads the route table or greps for the `ƒ`, `○`, `●` markers.
- The production build is the only existing check of rendering mode: `next build --webpack` (apps/web/package.json:20) and `next start` (:21); a Cache Components validation error would fail the build, smoke and line-e2e jobs.
What this implies: nothing pins static, dynamic or partial rendering or cache headers today; tests that a migration would touch are those mocking `next/headers`, `next/cache` and `setRequestLocale`, the two learn pages, and the production-build smoke and line e2e jobs.
Section 9 count: tests asserting a cache or rendering-mode value 0; test files mocking `next/cache` 5; `revalidatePath` assertions 2; setRequestLocale assertion files 4 (plus 2 mock-only); `next/headers` mock files 1; generateStaticParams test files 1; e2e specs asserting cache or render mode 0 (3 cache-adjacent); workflows 3; jobs building the web app 3 (build, smoke, line-e2e) plus nightly 1.

## Count lines (all sections)
1: 1 file, 8 top-level option rows, 2 experimental keys, 3 wrappers, 0 analyzers. 1b: 8 facts.
2: pages 48 (16 client, 32 server), layouts 18, loading 10, error 1, not-found 1, global-error 1, route files 6 (10 methods), metadata routes 3, opengraph-image 1, template 0, default 0.
3: segment config exports 0, generateStaticParams 2, generateMetadata 41, static metadata 7, generateViewport 1, generateImageMetadata 1.
4: cookies() 2, headers() 1, draftMode 0, connection 0, unstable_cache 0, noStore 0, revalidateTag 0, cacheLife 0, cacheTag 0, revalidatePath 9, 'use cache' 2, 'use server' 7 files (15 actions), React cache() 4.
5: server fetch() 0 (5 client call sites), RSC Apollo query sites 2, SSR suspense queries 2, Prisma-reaching page entry points 8 plus the auth() path, route handlers with Prisma 3.
6: setRequestLocale 5, request config 1, proxy 1 (1 matcher), await auth() 21, getServerSession 0.
7: loading.tsx 10, Suspense boundaries 7, useSearchParams 4, useSuspenseQuery 2.
8: ƒ 55, ○ 3, ● 1, partial 0, proxy 1.
9: cache or render-mode assertions 0, next/cache mock files 5, next/headers mock files 1.

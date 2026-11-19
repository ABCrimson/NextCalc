# NextCalc Pro - Roadmap

The push-to-newest modernization and idiom-adoption work tracked here previously (branch `modernization/foundation`, PR #50) has shipped -- see [CHANGELOG.md](../CHANGELOG.md) for the full per-package version delta and idiom rewrites under **[1.3.0]** and **[1.4.0]**. This document now tracks what's genuinely still open.

## Upstream-Blocked Items

Parked pending changes outside this repo's control. Each has a concrete resume condition.

| Item | Blocked on | Resume condition |
|:-----|:-----------|:------------------|
| **`cacheComponents` (Next.js 16 Partial Prerendering)** ⟂ **next-intl** | The upstream blocker is lifted: [next-intl issue #1493](https://github.com/amannn/next-intl/issues/1493) ("Support for cacheComponents") closed as completed on 2026-08-04, and installed next-intl 4.15.3 marks `requestLocale` in `getRequestConfig` as `@deprecated` in favour of `next/root-params`. The app has **not** migrated: `cacheComponents` isn't a config flip here, it's a real per-page migration (an earlier attempt was made and reverted) | Pending work, not an upstream wait: migrate the request-locale access to `next/root-params` per next-intl's guide, then enable `cacheComponents` page by page |
| **graphql 17 peer support** | Mostly resolved upstream: `graphql-sse` 2.6.4 accepts `>=0.11 <=17` and `graphql-subscriptions` 3.1.0 accepts `^17.0.0`. Still excluding 17: `@apollo/server` 5.5.2 (peer `^16.11.0`). This repo forces `graphql@17` via the `overrides.graphql` entry in `pnpm-workspace.yaml`, not a fork; the API suite (718 passed, 1 expected fail) and the build are green on it | `@apollo/server` ships a `graphql@17` peer range (the `graphql-ws` PR [#672](https://github.com/enisdenjo/graphql-ws/pull/672) and `graphql-subscriptions` parts are done) |

> **Resolved 2026-08-27:** the former **TypeScript 7 unification** blocker (for `@nextcalc/web` and `@nextcalc/plot-engine`) cleared upstream — TS 7.1-dev shipped its JS API and the TSL type-expansion hang was fixed — and both packages migrated. The native compiler now gates all 10 packages; see [DEVELOPMENT.md](../DEVELOPMENT.md#typescript).

## WASM Native Build (math-engine arbitrary precision)

`packages/math-engine/src/wasm/` is fully scaffolded (`getWASMManager()`, `getHighPrecision()`), but there is no compiled native module yet -- it **throws in production** if the WASM isn't built (no silent f64 fallback; the mock is test/dev-only). Building the real module needs an Emscripten/MPFR toolchain, which hasn't been set up. This is the last piece of the arbitrary-precision story and remains the single biggest scaffolded-but-unbuilt gap in the codebase.

## Other Open Items

- [ ] Verify Cloudflare R2 bucket provisioning + S3 secrets for export-service (`apps/workers/export-service/wrangler.jsonc` still carries a create-buckets TODO)
- [x] i18n key parity -- all 8 locales carry the same 3,706 keys as `en` (see [docs/reference/i18n.md](./reference/i18n.md) for current counts)
- [ ] Upstream: `modern-xlsx` ships without its wasm-bindgen JS glue and fails to import/bundle — XLSX export stays deferred until a working release lands
- [ ] Upstream: `modern-pdf-lib` ships no `.wasm` binaries in its published dist (`initWasm` always falls back to pure-JS, which still produces valid PDFs) — expose `.wasm` so consumers can pass `pngWasm`/`deflateWasm`
- [ ] serwist PWA offline-nav fallback — service-worker registration and precaching are verified, but the offline-navigation fallback still needs a smoke test against the deployed site (local `next start` + `git restore public/sw.js` desyncs the precache manifest, so this isn't verifiable headlessly)

## Competitive Feature Roadmap

Filled in 2026-07-11 from the competitive analysis vs Desmos, Wolfram Alpha (incl. Pro), GeoGebra Suite, and Symbolab (accuracy half lives on as `packages/math-engine/test/competitive-accuracy.test.ts`).

**Where we stand:** NextCalc is already the deepest free *compute* platform in the field (WebGPU PDE/chaos/direction fields, free step-by-step CAS, collaborative worksheets — no competitor has any of these), but loses the first-impression battle on grapher table stakes: implicit curves, inequality shading, and data tables/regression are what students expect by default from the Desmos era. Step-by-step is the paywall at Symbolab (~$7/mo) and Wolfram Pro ($60+/yr) — every topic we add to *free* steps attacks their core revenue. Deliberately NOT chasing: photo OCR, dynamic geometry, Wolfram-style knowledge base (poor fit for this platform).

**Moats to defend:** the WebGPU compute stack (nobody else runs GPU simulation in a browser), free step-by-step, realtime collaborative worksheets, the CS/ML visualization wedge, full-stack free breadth (offline PWA, free export, 8 locales).

> **Wave 1 shipped 2026-07-11** (PRs #77–#81): items **1, 2, 3, 4 (equations + limits; ODEs deferred), 5, 6, 8** plus the slider play-button animation. Remaining: **7, 9, 10** and the unranked items. See `docs/HANDOFF.md` for the full continuation guide (deferred sub-items, review state, process notes).

**Ranked backlog:**

| # | Feature | Value | Effort | Sketch |
|:--|:--------|:------|:-------|:-------|
| 1 | **Implicit 2D curves** (`F(x,y)=0`) | Critical | Medium | lhs−rhs AST → scalar field on the adaptive grid → existing `marchingSquares()` → existing line pipelines |
| 2 | **Data tables + arbitrary-model regression** (Desmos tilde-class) | Critical | Medium | Table cell + paste import; parse `y1 ~ a*exp(b*x1)`, symbolic partials from the CAS → Levenberg–Marquardt in `stats/fit`; R², residuals |
| 3 | **Inequality/region shading** (incl. systems, polar) | High | Medium | Relational parser nodes; per-pixel `sign(F)` WebGPU fragment pass + mask multiply; marching-squares fill fallback |
| 4 | **Step-by-step for solving/limits/ODEs — kept 100% free** | Critical | Large | `StepTrace` emitter on existing rewrite rules (steps fall out of the solver, no parallel impl); phase: equations → limits → ODEs |
| 5 | **Unlimited randomized practice generator** | High | Small | Seeded parameterization of existing problem templates; CAS-generated exact answers; seed-in-URL shareable problems |
| 6 | **GPU Lab** (differentiator): WebGPU sims as slider-driven, shareable worksheet cells | High | Medium | Simulation cell type mounting existing PDE/chaos/field renderers; state in worksheet autosave/share codes; public gallery; GIF export via export-service |
| 7 | **Distribution explorer** (PDF/CDF, interval shading, t/χ² tests) | High | Medium | `stats` pdf/cdf/quantile through the 2D pipeline + the #3 fill pass; StepTrace-style inference output |
| 8 | **Verify Solution** (check the student's own work) | Medium | Small | CAS equivalence: `simplify(student − canonical) == 0` + prover numeric probing fallback; wire into solver UI + graded practice |
| 9 | **Public embed API** (`@nextcalc/embed` + `/embed/[type]`) | High | Medium | Chrome-less embed routes + postMessage protocol + npm loader; free non-commercial; future commercial keys via rate-limiter |
| 10 | **Classroom-lite** (class codes, live teacher dashboard) | High | Large | Teacher role + Class/Assignment models; dashboard subscribes to the existing per-worksheet collab channels (the plumbing already works cross-instance) |

Also noted (unranked): slider play-button animation (small; prerequisite polish for #6), accessibility sonification/Braille (Desmos-class a11y — revisit after #1–3), exact/arbitrary precision (waits on the WASM build), implicit/parametric 3D surfaces.

---

## Completed Features (verified in codebase)

### Core Calculator (`apps/web/app/[locale]/page.tsx`)
- [x] Basic and scientific operations
- [x] Calculation history with Zustand persistence
- [x] Keyboard shortcuts
- [x] LaTeX rendering via KaTeX
- [x] Share button component
- [x] Dark mode toggle -- cookie-based server-side theme persistence, no flash of wrong theme

### Math Engine (`packages/math-engine/`)
- [x] Expression parser with tokenizer and AST (`src/parser/`)
- [x] Symbolic differentiation and integration (`src/symbolic/`)
- [x] Matrix operations and linear algebra (`src/matrix/`)
- [x] Equation solver -- algebraic and ODE (`src/solver/`)
- [x] Statistics functions (`src/stats/`)
- [x] Unit conversion engine (`src/units/`)
- [x] Complex number arithmetic (`src/complex/`)
- [x] Fourier analysis -- FFT, IFFT, spectral analysis, Fourier series (`src/fourier/`)
- [x] Graph theory -- MST, topological sort, SCC, coloring, max flow, TSP, cycle detection (`src/graph-theory/`)
- [x] Algorithm implementations -- ML, crypto, quantum, graph, optimization (`src/algorithms/`)
- [x] Calculus operations (`src/calculus/`)
- [x] CAS core (`src/cas/`)
- [x] Differential equations (`src/differential/`)
- [x] Knowledge base (`src/knowledge/`)
- [x] Problem generation (`src/problems/`)
- [x] Mathematical prover (`src/prover/`)
- [x] Educational content (`src/content/`)
- [x] WASM scaffolding with mock fallback (`src/wasm/`)

### Visualization (`packages/plot-engine/`)
- [x] WebGL 2D renderer with adaptive sampling
- [x] Three.js 3D surface/parametric renderer (lazy-loaded)
- [x] HDR procedural cubemap with starfield (5 themes)
- [x] SSAO post-processing (GTAONode)
- [x] Interactive controls (pan, zoom, rotate)
- [x] Export (PNG, SVG, CSV)
- [x] 9 colormaps (viridis, inferno, magma, plasma, cividis, coolwarm, spectral, turbo, rainbow)

### Web App Pages (all in `apps/web/app/[locale]/`)
- [x] Calculator home page (`/`)
- [x] 2D/3D function plotter (`/plot`)
- [x] Symbolic math -- differentiation and integration (`/symbolic`)
- [x] Matrix operations (`/matrix`)
- [x] Equation solver -- algebraic (`/solver`)
- [x] ODE solver with GPU direction field (`/solver/ode`)
- [x] Unit converter (`/units`)
- [x] Statistics calculator (`/stats`)
- [x] Complex numbers (`/complex`)
- [x] Fourier analysis (`/fourier`)
- [x] PDE solver -- heat, wave, Laplace with WebGPU compute (`/pde`)
- [x] Game theory (`/game-theory`)
- [x] Chaos theory -- Lorenz attractor, bifurcation diagrams (`/chaos`)
- [x] Graph algorithms (`/graphs-full`)
- [x] Algorithm visualizations -- Transformer, ZKP, Quantum, PageRank, MAML (`/algorithms`)
- [x] ML algorithm demos (`/ml-algorithms`)
- [x] Worksheet (Jupyter-like) (`/worksheet`)
- [x] Forum (basic) (`/forum`)
- [x] Learning platform (`/learn`)
- [x] Practice problems (`/practice`)
- [x] Problem browser with number theory (`/problems`)
- [x] Settings page (`/settings`)
- [x] Sign-in page (`/auth/signin`)

### Backend Infrastructure
- [x] GraphQL API with Apollo Server 5.5 (`packages/graphql/`); sessions are encrypted Auth.js JWTs decoded by `auth()` in the web app
- [x] Prisma shared database package (`packages/database/`, now on the Prisma 8 dev line)
- [x] NextAuth v5 with Google + GitHub OAuth
- [x] Upstash Redis integration (caching + rate limiting)
- [x] Apollo Client integration in web app
- [x] DataLoaders for N+1 query prevention
- [x] Full resolver set (user, worksheet, folder, calculation, forum, comment, upvote)
- [x] Cursor pagination (Relay-style connections)
- [x] Custom error classes (AuthenticationError, ForbiddenError, NotFoundError, ValidationError)
- [x] IDOR protection on profile and worksheet resolvers
- [x] Zod input validation on all mutations
- [x] Atomic view counters (forum posts, worksheets)
- [x] Configurable rate limiting (RATE_LIMIT_AUTH / RATE_LIMIT_ANON env vars)

### Cloudflare Workers (`apps/workers/`)
- [x] CAS Service -- symbolic math on the edge (Hono + mathjs)
- [x] Export Service -- LaTeX to PDF/PNG/SVG (Hono + KaTeX + resvg + modern-pdf-lib)
- [x] Rate Limiter -- sliding window via a SQLite-backed Durable Object (KV used only as an identifier index)

### WebGPU Features
- [x] GPU compute PDE solver (heat/wave/Laplace FTCS stencils, ping-pong buffers)
- [x] GPU direction field for ODE solver (compute + instanced arrows)
- [x] GPU sieve compute for number theory (compute shader, instanced cells)
- [x] Lorenz GPU particle field following attractor trajectory
- [x] Bifurcation diagram with cubic, Gauss, circle maps
- [x] Procedural space cubemap themes (5 variants)

### Infrastructure
- [x] CI/CD pipeline (GitHub Actions) -- multi-job CI + worker deploy workflow
- [x] Structured JSON logging across API and web app
- [x] Apollo Server request/error logging plugin
- [x] Next.js instrumentation hooks (register + onRequestError)
- [x] Real Sentry capture (`@sentry/nextjs`) — manual error capture, breadcrumbs, error boundaries, and `onRequestError` wired via `instrumentation.ts` / `instrumentation-client.ts` (the old client/server stub configs were folded in; activate by setting a DSN)
- [x] Content Security Policy (CSP) headers -- Nosecone with nonces, HSTS, permissions policy
- [x] Rate limiter wired to GraphQL SSE stream endpoint
- [x] `next-intl` configured with 3,706 translation keys (en) in 50 namespaces across 48 page routes -- 8 locales (en, ru, es, uk, de, fr, ja, zh), all at full key parity
- [x] Vercel Analytics + Speed Insights
- [x] Renovate for dependency updates and vulnerability alerts (it replaced Dependabot; see `renovate.json`)
- [x] Bookmarks store (Zustand + localStorage persistence)
- [x] Comprehensive security audit with IDOR, JWT, and XSS fixes (March 2026)
- [x] Performance audit: BigInt math, iterative DFS, lazy loading, stack overflow prevention

---

## Recently Completed

### Math Engine Completeness (all done)
- [x] General variable exponent differentiation (f^g) -- logarithmic differentiation
- [x] Unary minus parser fix
- [x] Partial fraction decomposition -- real/complex pole handling
- [x] Series expansion for limits -- ratio/root/comparison tests
- [x] Bernoulli numbers for exact Taylor coefficients
- [x] LaTeX AST serialization
- [x] Logic formula parser (AND, OR, NOT, IMPLIES)
- [x] CAS pattern matching with recursive simplifyChildren
- [x] Proof search (BFS, DFS, iterative deepening)

### v1.1.3 -- Codebase Audit (March 2026)
- [x] Comprehensive codebase audit -- performance (DataLoaders, lazy KaTeX, typed arrays), security (timing-safe comparison, CORS hardening, query complexity), and code quality (50+ type fixes, exactOptionalPropertyTypes compliance)

### Feature Integration (all done)
- [x] Calculation sharing backend -- short code generation + /share/[code] pages
- [x] Export to PDF/LaTeX -- export menu wired to export-service Worker
- [x] Thousands separator formatting -- Zustand store + Intl.NumberFormat
- [x] Sentry observability -- client/server configs, instrumentation, global error handler
- [x] CAS solver rewrite -- polynomial root finding with Durand-Kerner method
- [x] AI-generated translations for ru, es, uk, de, fr, ja, zh (1200+ keys each)
- [x] User profile dashboard -- edit dialog, stats grid, activity feed, quick actions
- [x] Variable sliders (Desmos-style) -- interactive parameter sliders on plots
- [x] Formula library -- 70+ formulas across 7 categories, search/filter, KaTeX rendering
- [x] Calculation templates -- 20 interactive templates across 5 categories
- [x] Learning bookmarks -- topic cards with bookmark toggle

---

## Remaining Work

### Phase 1: Data Persistence & Grading (all done)

- [x] Worksheet DB persistence -- save/load/delete server actions with autosave + version conflict detection
- [x] Problem submission & grading -- test case validation, hint deduction, attempt recording, topic progress
- [x] Practice metrics persistence -- session tracking, per-attempt saving, completion finalization

### Phase 2: Visualization & UX Polish

- [x] Graph annotations -- text labels + arrow annotations with placement toolbar
- [x] Polar plot drag-to-pan -- center offset added to Plot2DPolarConfig
- [x] Tree/graph visualization renderers -- SVG-based binary tree + circular graph layouts
- [x] Step-by-step solutions expansion -- SymbolicPanel with Show Steps toggle, category badges, collapsible cards
- [x] KaTeX rendering -- MathRenderer component with MathML accessibility, display/inline modes
- [x] My Worksheets listing page -- grid/list view with search, sort, and delete

### Phase 3: Testing & Quality

- [x] Playwright E2E tests -- 39 spec files covering calculator, navigation, plots, accessibility, forum, solver, stats, units, matrix, symbolic, mobile, settings
- [x] Expand math-engine tests for untested modules -- 296 new tests across 5 modules

### Phase 4: Deployment

- [x] Set up Neon production database -- schema pushed to the production Neon project (see the owner's infra notes)
- [x] Configure production environment variables on Vercel -- DATABASE_URL, OAuth, Redis, AUTH_SECRET, NEXTAUTH_URL
- [x] Deploy web app to Vercel -- live at https://nextcalc.io
- [x] Create Cloudflare R2 buckets -- 4 buckets (public/private + dev) in ENAM region _(verify provisioning — `apps/workers/export-service/wrangler.jsonc` still carries a create-buckets TODO; see Other Open Items above)_
- [x] Register the workers.dev subdomain
- [x] Set ADMIN_KEY secret via `wrangler secret put ADMIN_KEY`
- [x] Deploy 3 Cloudflare Workers to production -- cas.nextcalc.io, ratelimit.nextcalc.io, export.nextcalc.io
- [x] Configure custom domain + SSL -- nextcalc.io (Vercel), worker subdomains (Cloudflare)
- [x] Configure Google + GitHub OAuth for production (redirect URIs on nextcalc.io)

---

## Technical Debt (All Resolved)

All technical debt items have been addressed as of v1.0.0:

- Export SVG: Dual rendering (foreignObject for browsers, Unicode text for rasterization)
- Canvas 2D fallback: `Canvas2DRenderer` added; factory selects WebGPU > WebGL2 > Canvas2D
- Test mocks: Updated to React 19 ref-as-prop pattern
- API type safety: `as any` replaced with typed assertions (4 `biome-ignore` for adapter type mismatch)
- PubSub: Hybrid Upstash Redis Streams + in-memory; graceful degradation

### Security & Performance Audit (March 2026)

- JWT WebSocket auth: replaced base64 decode with `jose.jwtVerify()` signature verification
- IDOR fixes: worksheet queries enforce ownership, unshareWorksheet validates worksheetId
- Profile resolver: fixed `authorId` → `userId` field reference
- Forum post views: atomic `update({ data: { views: { increment: 1 } } })` replaces read-then-write
- Worksheet views: existence check before increment
- Worker error responses: internal `err.message` no longer leaked to clients
- Rate limiter: unlimited tiers skip KV entirely (no unbounded arrays)
- Math engine: `modPow`/`lucasLehmer` rewritten with BigInt (overflow-safe for all inputs)
- RSA: `randomBigIntBelow()` helper replaces unsafe `Number(bigint)` conversion
- Limits: fixed copy-paste bug (`v1` → `v2`), infinite recursion guard via `_skipAlgebraic`
- Graph theory: `tarjanSCC` converted to iterative DFS (no stack overflow on large graphs)
- Graph theory: `topologicalSortKahn` uses index pointer instead of `Array.shift()` (O(V+E) vs O(V²))
- Web: `Lorenz3DRenderer` lazy-loaded with `next/dynamic` + `ssr: false`
- Web: `Math.min/max(...largeArray)` replaced with `.reduce()` (no stack overflow)
- Web: `dangerouslySetInnerHTML` removed for plain-text problem statements
- Web: PDE `toggleAnimation` stale closure fixed with functional state update
- Bifurcation renderer: stale `gpuParams` closure fixed
- `isFinite()`/`isNaN()` → `Number.isFinite()`/`Number.isNaN()` across 12 files
- Node.js builtins: `node:` import protocol added to 4 files
- Prisma schema: removed redundant `@@index([shortCode])` (already `@unique`)
- Database: `FavoriteType` enum exported from `@nextcalc/database`
- Turbo: Sentry env vars added to build cache keys, `test` depends on `^build`

### v1.2.1 -- Performance, CI/CD Pipeline Fixes & Comprehensive Audit (March 2026)

- [x] Dynamic-import SymbolicPanel (~300KB deferred) via `next/dynamic` + `ssr: false`
- [x] Replace Framer Motion orb/entry animations with CSS `@keyframes` on `/symbolic`
- [x] IntersectionObserver-gated `requestAnimationFrame` loop on TransformerVisualizer
- [x] Replace Framer Motion pulsing overlays with CSS `@keyframes` on `/algorithms/transformers`
- [x] Remove staggered entry delay from 64 heatmap cells (eliminates 64 animation timers)
- [x] Cache KaTeX dynamic import at module level in MathRenderer
- [x] Fix 54 test failures across all packages (API, web, export-service, rate-limiter)
- [x] Fix Biome formatting across 170+ files
- [x] Upgrade CI actions: `actions/checkout@v4` → `@v6`, `actions/setup-node@v4` → `@v6`
- [x] Add `AUTH_SECRET` env var to CI build step (NextAuth build-time requirement)
- [x] Add `@graphql-codegen/cli` and `@graphql-typed-document-node/core` devDependencies for typecheck
- [x] Update deploy-workers workflow: v6 actions, `pnpm-lock.yaml` trigger, `workflow_dispatch`
- [x] New DataLoaders: `hasUpvoted`, `commentCountByPostId` — eliminates N+1 queries
- [x] Redis `invalidateByPrefix` cache method using SCAN
- [x] Path traversal guard in `getTopicPath`, GraphQL redirect sanitization
- [x] 78 audit issues fixed across entire monorepo (25 HIGH, 47 MEDIUM, 6 LOW)

### v1.2.0 -- Auth, Forum, Level System & Icons (March 2026)

- [x] Fix signIn redirect from `/dashboard` (404) to `/`
- [x] Fix signOut to use CSRF token (NextAuth v5 requirement)
- [x] Add `onError` fallback to navbar avatar (broken image → initials/level icon)
- [x] Sync OAuth provider name/image on every sign-in
- [x] Add `commentCount` field to GraphQL ForumPost type + resolver
- [x] Fix forum post listing and detail pages showing 0 comments
- [x] Remove hardcoded fake top contributors, show empty state
- [x] Extract HeroAvatar component with `onError` image fallback
- [x] RS3-style XP formula: `sum(floor(i + 300 * 2^(i/7)) / 4)` — exponential curve, 100 levels
- [x] 10 named tiers (Novice → Transcendent) + admin-only Architect (L101)
- [x] OKLCH color progression per level, XP formatting helpers
- [x] Programmatic crystal SVG component (`LevelIcon`) with 10 visual tiers
- [x] Pre-generated 103 SVG files via `scripts/generate-level-icons.ts` (runtime DB data — `User.image` avatar URLs; restored after the 2026-07 sweep deleted them). Since 2026-08 the art lives in `lib/level-icons/`; since 2026-11 its shared scene model lives in `lib/svg-scene/` and is shared by the script and the live `LevelIcon` component (one source of truth); ~~`LevelIconStatic`~~ removed
- [x] 3 L101 special variants: Prismatic Crown, Cosmic Nexus, Phoenix Crystal
- [x] Level icon as default avatar in navigation and profile
- [x] XP bar with tier name display in profile HeroCard

---

## Future Ideas

- [ ] WASM arbitrary precision (Emscripten build for native performance)
- [ ] Collaborative worksheets (real-time multiplayer via WebSocket)
- [ ] Plugin system for custom math modules
- [ ] Mobile app (React Native or PWA enhancements)
- [ ] AI-powered step-by-step explanations
- [ ] LaTeX document editor with live preview
- [ ] API key system for third-party integrations

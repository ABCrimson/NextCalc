# NextCalc Pro - Architecture

## High-Level Architecture

```mermaid
graph TB
    subgraph Client["Browser Client"]
        A["Next.js 16 + React 19.3"]
    end
    subgraph Vercel["Vercel Edge Network"]
        B["App Router + SSR"]
        C["GraphQL API (Apollo Server 6)"]
    end
    subgraph CF["Cloudflare Workers"]
        D["CAS Service"]
        E["Export Service"]
        F["Rate Limiter"]
    end
    subgraph Storage
        G[("Neon PostgreSQL")]
        H[("Upstash Redis")]
        I[("R2 Bucket")]
        J[("Durable Object")]
    end
    A --> B
    A --> D
    A --> E
    B --> C
    C --> G
    C --> H
    D --> F
    E --> I
    F --> J
```

## Package Dependency Graph

```
@nextcalc/web
  ├── @nextcalc/math-engine
  ├── @nextcalc/plot-engine
  ├── @nextcalc/database
  │     └── @nextcalc/contracts   (dev: seed scripts)
  ├── @nextcalc/graphql
  │     ├── @nextcalc/database
  │     └── @nextcalc/contracts
  └── @nextcalc/contracts

@nextcalc/cas-service     (uses mathjs directly)
  └── @nextcalc/worker-kit
@nextcalc/export-service  (uses KaTeX + resvg + modern-pdf-lib)
  └── @nextcalc/worker-kit
@nextcalc/rate-limiter    (uses a SQLite-backed Durable Object)
  └── @nextcalc/worker-kit
```

Internal packages ship source (just-in-time packages) and have no build step: every tool resolves
`@nextcalc/*` through each package's `exports` to its `src`. Only `@nextcalc/web` builds. Turborepo's
`transit` task keeps the `typecheck` and `test` caches keyed on the sources of a package's
dependencies while those tasks run in parallel. Each package's `turbo.json` tags it `app` (web and the
three workers) or `lib`, and `turbo boundaries` (a CI step) fails when a `lib` package depends on an `app`
package or imports something it does not declare:

- `@nextcalc/contracts` (depends on zod)
- `@nextcalc/tsconfig` (shared tsconfig presets; a devDependency of every workspace, so a preset change invalidates every `typecheck` cache)
- `@nextcalc/math-engine` (depends on mathjs)
- `@nextcalc/database` (depends on Prisma + Neon adapter; its seed scripts use contracts as a devDependency)
- `@nextcalc/plot-engine` (depends on Three.js)
- `@nextcalc/graphql` (depends on database and contracts)
- `@nextcalc/worker-kit` (depends on hono, @hono/zod-validator and zod; consumed by the three workers, never by web)
- `@nextcalc/web` (depends on the web-facing packages above; the only package with a build)

## Package Descriptions

### @nextcalc/math-engine

Core mathematical computation library with subpath exports.

| Module | Description | Key Exports |
|--------|-------------|-------------|
| `parser/` | Expression tokenizer and AST builder | `tokenize()`, `parse()`, AST node types |
| `symbolic/` | Symbolic differentiation and integration | `differentiate()`, `integrate()` |
| `matrix/` | Linear algebra operations | `multiply()`, `inverse()`, `eigenvalues()` |
| `solver/` | Equation solving (algebraic + ODE) | `solve()`, `solveODE()` |
| `stats/` | Statistical functions | `mean()`, `stdev()`, `regression()` |
| `units/` | Unit conversion engine | `convert()`, unit definitions |
| `complex/` | Complex number arithmetic | `Complex` class, operations |
| `algorithms/` | Algorithm implementations | sorting, searching, crypto, ML, quantum |
| `graph-theory/` | Graph algorithms | MST, SCC, max-flow, coloring, TSP |
| `game-theory/` | Game theory | Nash equilibrium, dominant strategies |
| `chaos/` | Chaos theory | Lorenz, bifurcation maps |
| `fourier/` | FFT, spectral analysis, Fourier series | `fft()`, `ifft()`, `fourierSeries()` |
| `calculus/` | Calculus operations | Taylor series, limits |
| `cas/` | Computer algebra system core | expression simplification |
| `differential/` | Differential equations | ODE/PDE support |
| `knowledge/` | Mathematical knowledge base | formulas, theorems |
| `problems/` | Problem generation | practice problem sets |
| `prover/` | Mathematical proof engine | proof steps, verification |
| `content/` | Educational content | lessons, explanations |
| `equivalence/` | CAS answer-equivalence grading | `checkEquivalence()`, `checkGradedAnswer()` |
| `trace/` | StepTrace step-by-step emitter | `DISPLAY_RULES`, `limitWithSteps()` |
| `verify/` | Independent checks of engine results, with receipts (Witness) | `verifyRoots()`, `verifyEvaluation()`, `verifyGraphSamples()`, `verifyRelationSamples()`, `verifyDerivative()`, `combineVerdict()` |
| `intent/` | The Line's intent module (spec 3.9) | `normalizeLineInput()`, `classifyInput()`, `compileFunction1D()`, `viewsFor()` |
| `wasm/` | WASM arbitrary precision (scaffolded) | `getWASMManager()`, `getHighPrecision()` (throws in production if unbuilt; mock is tests/dev only) |

**Tech:** Math.js 15.3, TypeScript 7 native, Vitest 5

### @nextcalc/plot-engine

GPU-accelerated mathematical visualization engine.

| Module | Description |
|--------|-------------|
| `renderers/` | WebGL 2D renderer (<15KB), Three.js 3D renderer (lazy-loaded) |
| `sampling/` | Adaptive function sampling with recursive subdivision |
| `controls/` | Interactive pan, zoom, rotate (mouse, touch, keyboard) |
| `export/` | PNG, SVG, CSV export |
| `types/` | Plot configuration types |

**Tech:** Three.js 0.187-line, WebGL 2, WebGPU (progressive enhancement); TypeScript 7.2-dev native (the former TS 6.0.x holdout migrated 2026-08-27 -- see [DEVELOPMENT.md](../DEVELOPMENT.md#typescript))

### @nextcalc/database

Shared Prisma database package (Prisma 8 dev line).

- **Schema:** `packages/database/prisma/schema.prisma` (single source of truth)
- **Config:** `packages/database/prisma.config.ts` (loads env through `scripts/env.ts`: `parseEnv` on `apps/web/.env.local`, then the root `.env`, then `packages/database/.env`; the first value wins)
- **Client:** `packages/database/src/client.ts` (Neon serverless adapter singleton)
- **Generated:** `packages/database/src/generated/prisma/` (gitignored, regenerated on postinstall)

**Tables:** 31 models in total. Core tables include users, accounts, sessions, worksheets, folders, forum_posts, comments, upvotes, audit_logs; the remainder cover the learning/content domain (problems, hints, test cases, topics, theorems, algorithms, user progress, attempts, achievements, etc.).

**Tech:** Prisma 8.1 dev, @neondatabase/serverless 1.2, @prisma/adapter-neon 8.1 dev (exact pins in `packages/database/package.json`)

### @nextcalc/graphql

GraphQL library mounted in-process by the Next.js app (`apps/web`) through route handlers at `/api/graphql`.

| Directory | Description |
|-----------|-------------|
| `src/graphql/` | Schema definition, resolvers |
| `src/lib/` | Context, DataLoaders, error handling, validation, subscriptions |

**Key features:**
- Auth is injected per handler: `createHandler({ auth })` takes the web app's NextAuth `auth()`; the library keeps no shared auth state
- DataLoaders for N+1 prevention (see the canonical table in [reference/graphql.md](./reference/graphql.md#dataloaders) for the current list)
- Resolvers (`src/graphql/resolvers/`): user, worksheet, folder, calculation, shared-calculation, forum, comment, upvote, profile
- Upstash Redis in `src/lib/cache.ts`: sliding-window rate limiting (`rateLimit`), health check (`redisHealthCheck`) and view de-duplication (`markFirstView`)
- Exports source `.ts` files, like every internal package (no build step)

**Tech:** Apollo Server 6 (6.0.0-alpha.0), GraphQL 17, DataLoader 2.2, Zod, TypeScript 7 native

### @nextcalc/contracts

Zod schemas and the types inferred from them for the worksheet cell contract shared by web, graphql and the database seed.

**Exports:** `worksheetCellSchema`, `worksheetCellsSchema`, the per-kind cell schemas, `SIMULATION_KINDS`, `MAX_WORKSHEET_CELLS`, `worksheetJsonReplacer` / `worksheetJsonReviver`, `parseStoredWorksheetCells` and the inferred `WorksheetCell` types (all from `src/worksheet.ts`, re-exported via `src/index.ts`). The calculator-only types live in `apps/web/types/calculator.ts`.

### @nextcalc/worker-kit

The request-validation code the three Cloudflare Workers share, so they answer a rejected JSON body identically.

**Exports:** `validateJson(schema, toBody?)` (`@nextcalc/worker-kit/validate`), a `zValidator('json', ...)` middleware that answers 400 with `toBody(issues)` and leaves `c.req.valid('json')` typed as the schema's output; and `validationErrorBody(issues)` (`@nextcalc/worker-kit/envelope`), the default `{ success: false, error: { message: 'Validation error', code: 'VALIDATION_ERROR', details } }` body. cas-service passes its own `toBody` to keep its `metadata.timestamp` and `details.errors` shape.

### Cloudflare Workers

Three edge microservices deployed to Cloudflare's global network:

| Worker | Purpose | Port (`dev.port`) | Bindings |
|--------|---------|-----------|----------|
| cas-service | Symbolic math (solve, differentiate, integrate) | 8788 | -- |
| export-service | LaTeX to PDF/PNG/SVG conversion | 8787 | R2 bucket |
| rate-limiter | API quota enforcement (sliding window) | 8789 | Durable Object (+ KV id index) |

**Tech:** Hono 5.0 RC, Wrangler 4.x, Zod, TypeScript 7 native

## Data Flow

### Client-Side Calculation

```mermaid
flowchart LR
    A[User Input] --> B[Calculator Component]
    B --> C[Math Engine]
    C --> D[Display Result]
    D --> E[Zustand History]
    E -->|if authenticated| F[GraphQL Mutation]
    F --> G[Prisma]
    G --> H[(Neon PostgreSQL)]
```

### Server-Side (GraphQL)

```mermaid
flowchart TD
    A[Apollo Client] --> B["API Route (/api/graphql)"]
    B --> C[Apollo Server]
    C --> D[Auth Check]
    D --> E[DataLoaders]
    E --> F[Prisma Client]
    F --> G[(Neon PostgreSQL)]
```

### Edge Worker Flow

```mermaid
flowchart TD
    A[Client] --> B[Cloudflare Worker]
    B --> C{Rate Limit Check}
    C -->|Allowed| D[Process Request]
    D -->|CAS| E[Return Result]
    D -->|Export| F[Store to R2]
    F --> G[Return URL]
    C -->|Denied| H[429 Too Many Requests]
```

## Authentication Flow

```
1. User clicks "Sign in with Google/GitHub"
2. NextAuth redirects to OAuth provider
3. Provider redirects back to /api/auth/callback/[provider]
4. NextAuth creates/updates User + Account in database
5. JWT session token set as HTTP-only cookie
6. Subsequent requests include session automatically
7. API resolvers check session via auth() function
```

**Providers:** Google OAuth 2.0, GitHub OAuth
**Strategy:** JWT (stateless, 30-day expiry)
**Adapter:** @auth/prisma-adapter for database persistence
**Important:** Only providers with configured credentials are registered (conditional push in `auth.config.ts`)

## Security Considerations

### IDOR Protection

Mutations that modify user-owned resources check ownership before proceeding: the resolver compares the authenticated user's id with the row's `userId` (`requireOwnership` in `packages/graphql/src/lib/context.ts`, or `isOwnerOrAdmin` in the worksheet resolvers). For example, `updateWorksheet` and `deleteWorksheet` reject a user who does not own the worksheet. Admin users bypass the check for moderation.

**Affected resolvers**: worksheet, folder, forum post, comment, profile.

### Subscription Authentication

Subscriptions travel over Server-Sent Events (graphql-sse) at `/api/graphql/stream` (`apps/web/app/api/graphql/stream/route.ts`). Its context factory resolves the NextAuth session with `auth()` for each operation and loads the user, or sets `user: null` when signed out; resolver-level subscription checks (e.g. `userWorksheetsChanged`) reject unauthenticated or cross-user subscriptions.

### Rate Limiter Security

The Cloudflare rate-limiter Worker compares SHA-256 digests of the presented and the expected API key (a custom `timingSafeEqual` helper in `apps/workers/rate-limiter/src/index.ts`, since the Web Crypto API has no native timing-safe compare), which prevents timing-based side-channel attacks on the shared secret.

## Styling System

### OKLCH Color Architecture

Colors are defined in `apps/web/styles/tokens.css` as `light-dark()` OKLCH pairs (perceptually uniform); the shadcn roles are remapped to ink and paper:

```css
--color-paper: light-dark(oklch(0.985 0.004 95), oklch(0.17 0.012 260));
--color-ink: light-dark(oklch(0.22 0.015 260), oklch(0.93 0.008 95));
--color-background: var(--color-paper);
```

Fonts come from `apps/web/styles/fonts.ts` (IBM Plex Sans, IBM Plex Mono, Source Serif 4, STIX Two Math, IBM Plex Sans JP and Noto Sans SC for `ja` and `zh`). Colour is evidence: raw palette utilities are frozen per file by `apps/web/test/design/raw-colour-ratchet.json`.

### Design System Layers

1. **CSS Custom Properties** -- OKLCH color tokens in `styles/tokens.css`, imported by `globals.css` (which keeps the topic tokens, `pop`, `page-gutter` and the density rows)
2. **Tailwind 4** -- CSS-first config via `@theme` directive (no `tailwind.config.ts` for colors)
3. **Semantic Tokens** -- `bg-background`, `text-foreground`, `border-border` etc.
4. **Overlays** -- `@utility overlay` (raised paper with a backdrop blur) on the sticky nav and the command palette only, `shadow-overlay`, entry through `pop`
5. **Modern CSS** -- nesting, `@property`, `color-mix()`, `@starting-style`, `interpolate-size`

### Component Library

- **shadcn/ui** -- CLI-installed components (not npm package), stored in `apps/web/components/ui/`
- **Radix UI** -- Unified `radix-ui` package (the pin lives in `apps/web/package.json`) (replaces individual `@radix-ui/*` packages)
- **Motion** (`motion/react`) -- Layout animations, `prefers-reduced-motion` support

### Favicon & PWA Icons

Custom geometric crystal favicon using the OKLCH glass-morphism design language. Faceted hexagonal gem with blue/purple/teal gradient glass panels on a dark navy squircle background.

| File | Size | Purpose |
|------|------|---------|
| `icon.svg` | 512x512 | Primary SVG favicon (all modern browsers) |
| `favicon.ico` | 16+32px | Legacy ICO for older browsers |
| `apple-touch-icon.png` | 180x180 | Apple devices home screen |
| `icon-192.png` / `icon-512.png` | 192 / 512 | PWA standard icons |
| `icon-*-maskable.png` | 192 / 512 | Android adaptive icons (maskable) |

Theme colors: `#3B47FF` (primary), `#0F1629` (background) -- derived from `oklch(0.55 0.27 264)`.

### Level System

- **XP formula:** RS3-style `XP(L) = floor(sum_{i=1}^{L-1} floor(i + 300 * 2^(i/7)) / 4)` (`xpForLevel` in `apps/web/components/profile/level-utils.ts`), an exponential curve over 100 levels
- **10 tiers:** Novice (1-10), Apprentice (11-20), Journeyman (21-30), Adept (31-40), Expert (41-50), Master (51-60), Grandmaster (61-70), Legend (71-80), Mythic (81-90), Transcendent (91-100)
- **Admin tier:** Architect (level 101), admin-only, with 3 special icon variants
- **Level icons:** the `LevelIcon` component (`apps/web/components/profile/level-icon.tsx`) renders programmatic crystal SVGs live from `apps/web/lib/level-icons/`, whose scene model, serializer, gem and effect builders live in `apps/web/lib/svg-scene/` (also used by `apps/web/lib/brand/`). The generator script (`pnpm icons:levels` in `apps/web`) writes the same art to `apps/web/public/icons/levels/`. Those 103 pre-generated SVGs are **runtime data**: production `User.image` avatar rows reference them by URL, so deleting them as "dead code" breaks every avatar (v1.5.0 did and v1.5.1 restored them)
- **OKLCH colors:** per-level hue progression through the full spectrum, per-tier CSS classes

## State Management

- **Zustand 5.1** -- Global state with immer middleware for calculator, worksheets, collaboration
- **React `cache`** -- per-request deduplication of server reads (one scope per request, nothing shared between requests): `generateMetadata` and the page share one read in `forum/[id]`, `share/[code]` and `problems/[id]` (`resolve-problem.ts`), and `lib/graphql/session-user.ts` loads the signed-in user once per request
- **`'use cache'` + `cacheLife('max')`** -- the only cross-request cache: the knowledge-base loaders of `app/[locale]/learn/page.tsx` and `learn/[topic]/page.tsx` (Cache Components; every route still renders per request, because the root layout `app/[locale]/layout.tsx` awaits `cookies()` and `headers()`; its `export const instant = false` turns off static-shell validation for the whole app, which lets the build accept that, and opts the layout out of the development-only instant-navigation validation; it does not itself make a route dynamic (see `node_modules/next/dist/docs/app/api-reference/file-conventions/route-segment-config/instant.md`, "Disabling static shell validation" and "Disabling instant"))
- **Apollo Client** -- GraphQL cache for server data

```typescript
// Store pattern
export const useStore = create<State>()(
  immer((set) => ({
    value: 0,
    setValue: (v) => set((s) => { s.value = v; }),
  }))
);
```

### Client work and transitions

With Cache Components on, a client navigation hides the page it leaves under React Activity, and Next sets the navigation's router state inside `startTransition` (`next/dist/client/components/app-router-instance.js:129-133`). An async function passed to `startTransition` makes an async action, and the React that Next bundles for the browser (`next/dist/compiled/react-dom`, 19.3.0-canary-a1612768-20261130 under next 16.6.0-canary.4; `next/dist/build/create-compiler-aliases.js` aliases `react-dom` to it in the app browser layer) keeps one entangled transition lane until every pending action settles: `entangleAsyncAction` and its ping (`next/dist/compiled/react-dom/cjs/react-dom-client.production.js:3371-3400`) hold the lane, and `requestTransitionLane` (`:13663-13674`) hands it to every transition started meanwhile. Measured in the browser on next 16.6.0-canary.3, whose bundled React the page runs (the `react` and `react-dom` pins of `apps/web/package.json` and the `pnpm-workspace.yaml` catalog act in Vitest only): while the solver's engine chunk was held, a header link committed neither the URL nor the new page for the whole hold, and did within 29 ms of its release. The rule for new code: no client work of unbounded length (a dynamic import, an engine or worker computation, a fetch that is not a Server Action) is awaited inside a transition. It runs outside one with its own busy flag, `usePendingTask` (`apps/web/lib/hooks/use-pending-mutation.ts`), as the solver, eigen, matrix and check-work panels do. The forum upvote button runs its Apollo mutation outside a transition too: its clicked state lives in its own `useState` until the latest mutation settles, in place of `useOptimistic`, which shows its value only while a transition is pending. A Server Action dispatched through `useActionState` or a form action stays in its transition: that is the React and Next form idiom, and the wait is the action's own latency. `apps/web/e2e/activity.spec.ts`, block "a solve in flight holds neither the way out nor the way back", guards the solver: while a solve is held, the destination's URL and heading appear, and going back shows the solver's heading and panel again with no answer; only then is the solve released, and its answer appears once. The case asserts this order of events, not a time budget; the milliseconds are a test annotation.

## Prisma Migration Notes

Key differences (introduced in Prisma 7, still current on the Prisma 8 dev line) from Prisma 6 that affect this codebase:

- **Adapter configuration**: `PrismaNeon` takes a `{ connectionString }` config object, **not** a `Pool` instance. The adapter creates its own Pool internally. Passing a Pool directly causes "No database host or connection string" errors.
- **Generated client output**: The `output` path in `schema.prisma` must be explicit (`packages/database/src/generated/prisma/`). The generated directory is gitignored and regenerated on `postinstall`.
- **Config file location**: `prisma.config.ts` lives at the package root (`packages/database/prisma.config.ts`), not inside the `prisma/` subfolder. It loads environment variables through `scripts/env.ts` (`parseEnv` on `apps/web/.env.local`, then the root `.env`, then `packages/database/.env`; the first value wins).
- **Generator name**: Use `prisma-client` (not `prisma-client-js`).
- **Re-exports**: When re-exporting from the generated client, you must also `export * from './generated/prisma/models'` to allow TypeScript declaration emit in consuming packages.

Generator settings in `packages/database/prisma/schema.prisma`:

| Setting | Description |
|---------|-------------|
| `compilerBuild = "fast"` | Speed-optimized query compiler (larger footprint, suited to Node.js) |
| `previewFeatures = ["partialIndexes"]` | Filtered indexes with `where:` conditions, used for the non-deleted-row indexes on worksheets, forum posts, comments and problems (plus one partial unique index for root folder names) |
| Query plan cache (runtime, no setting) | On by default: LRU caches of up to 1000 single-query and 1000 batch plans; PrismaClient's queryPlanCacheMaxSize resizes it, 0 disables it |

## DataLoader Architecture

The API batches N+1 queries per GraphQL request lifecycle using DataLoader instances defined in `packages/graphql/src/lib/dataloaders.ts`, created fresh per request (via the Apollo Server context factory) to ensure proper request-scoped batching and no cross-request data leakage.

The canonical, up-to-date list of DataLoaders and what each batches lives in [reference/graphql.md](./reference/graphql.md#dataloaders) -- refer there rather than duplicating the table.

When a list of forum posts resolves, instead of one `SELECT * FROM users WHERE id = ?` per post, DataLoader collects every user ID requested within the same event-loop tick and issues one `SELECT * FROM users WHERE id IN (?, ?, ...)` query.

## Key Design Decisions

| Decision | Rationale |
|----------|-----------|
| Monorepo (pnpm + Turborepo) | Shared contracts, coordinated builds, single version control |
| Next.js App Router | Server Components, streaming, nested layouts |
| OKLCH colors | Perceptually uniform, P3 gamut, better than HSL for design |
| Prisma in shared package | Single schema, reusable across web and API |
| Apollo over tRPC | Schema-first API, subscriptions, DataLoader integration |
| Edge Workers for CAS | Sub-50ms global latency for symbolic math |
| WebGL/WebGPU rendering | GPU acceleration for real-time mathematical visualization |
| Zustand over Redux | Simpler API, TypeScript-first, no boilerplate |
| Biome over ESLint+Prettier | Faster linting, single tool for format+lint |

## File Conventions

| Pattern | Purpose |
|---------|---------|
| `app/[locale]/**/page.tsx` | Route pages (i18n) |
| `app/[locale]/**/layout.tsx` | Layouts |
| `app/[locale]/**/loading.tsx` | Loading UI (Suspense) |
| `app/[locale]/**/error.tsx` | Error boundary |
| `app/[locale]/**/not-found.tsx` | 404 page |
| `components/ui/*.tsx` | shadcn/ui components |
| `components/calculator/*.tsx` | Calculator feature components |
| `components/plots/*.tsx` | Plot visualization components |
| `lib/stores/*.ts` | Zustand stores |
| `lib/hooks/*.ts` | Custom React hooks |
| `lib/workers/*.ts` | Web Worker scripts |

## Internationalization (i18n)

- **Library:** `next-intl` with App Router integration
- **Locales:** en, ru, es, uk, de, fr, ja, zh (8 languages)
- **Translation files:** `apps/web/messages/{locale}.json` (3,700+ keys per locale, 3,706 in `en`, and in every other locale)
- **Routing:** `[locale]` dynamic segment (e.g., `/en/plot`, `/ru/matrix`)
- **Proxy:** Locale detection + redirect in `apps/web/proxy.ts` (Next.js 16 renamed `middleware.ts` → `proxy.ts`)

### Adding a Language

1. Create `apps/web/messages/{code}.json` (copy from `en.json`)
2. Add the locale to `apps/web/i18n/routing.ts` (`defineRouting({ locales: [...] })`)
3. Register the locale in the `messageImports` map in `apps/web/i18n/request.ts` (e.g. `{code}: () => import('../messages/{code}.json')`), otherwise its messages do not load
4. Translate all keys

## Performance Targets

| Metric | Target |
|--------|--------|
| Dev hot reload | <500ms |
| Production build (cached) | <1s |
| Initial page load | <1.5s |
| Animation FPS | 60 |
| 2D plot render (10k pts) | 60fps |
| 3D plot render | 45fps |
| API latency (p95) | <200ms |
| Database query (p95) | <50ms |

## Accessibility

- WCAG 2.2 AA/AAA compliance target
- Keyboard navigation throughout
- Screen reader support with ARIA labels
- `prefers-reduced-motion` support
- High contrast mode support
- Focus-visible outlines (not focus outlines)

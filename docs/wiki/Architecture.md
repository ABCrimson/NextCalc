# Architecture

## High-Level Overview

```
Browser Client (Next.js 16 + React 19.3)
    |
    +-- Vercel Edge Network
    |     +-- App Router + SSR
    |     +-- GraphQL API (Apollo Server 5.5)
    |           +-- Neon PostgreSQL (Prisma 8)
    |           +-- Upstash Redis (cache + PubSub)
    |
    +-- Cloudflare Workers
          +-- CAS Service (symbolic math)
          +-- Export Service (LaTeX to PDF/PNG/SVG) --> R2 Bucket
          +-- Rate Limiter --> Durable Object (SQLite) + KV id index
```

## Package Dependency Graph

```
@nextcalc/web
  +-- @nextcalc/math-engine
  +-- @nextcalc/plot-engine
  +-- @nextcalc/database
  |     +-- @nextcalc/contracts   (dev: seed scripts)
  +-- @nextcalc/graphql
  |     +-- @nextcalc/database
  |     +-- @nextcalc/contracts
  +-- @nextcalc/contracts

@nextcalc/cas-service     (uses mathjs)
  +-- @nextcalc/worker-kit
@nextcalc/export-service  (uses KaTeX + @cf-wasm/resvg + modern-pdf-lib)
  +-- @nextcalc/worker-kit
@nextcalc/rate-limiter    (uses a Cloudflare Durable Object)
  +-- @nextcalc/worker-kit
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

## Data Flow

### Client-Side Calculation

```
User Input --> Calculator Component --> Math Engine (client-side)
    --> Display Result --> Save to History (Zustand)
    --> (if authenticated) GraphQL Mutation --> Prisma --> Neon PostgreSQL
```

### Server-Side (GraphQL)

```
Apollo Client --> /api/graphql route --> Apollo Server
    --> Auth Check (NextAuth session)
    --> DataLoaders (batch + cache)
    --> Prisma Client --> Neon PostgreSQL
```

### Edge Worker Flow

```
Client --> Cloudflare Worker --> Rate Limit Check (Durable Object)
    --> Process Request (CAS / Export)
    --> (if export) Store to R2 --> Return URL
```

## Key Design Decisions

| Decision | Rationale |
|:---------|:----------|
| Monorepo (pnpm + Turborepo) | Shared contracts, coordinated builds |
| Next.js App Router | Server Components, streaming, nested layouts |
| OKLCH colors | Perceptually uniform, P3 gamut |
| Prisma in shared package | Single schema, reusable across web and API |
| Apollo over tRPC | Schema-first, subscriptions, DataLoader integration |
| Edge Workers for CAS | Sub-50ms global latency |
| WebGL/WebGPU rendering | GPU acceleration for real-time visualization |
| Zustand over Redux | Simpler API, TypeScript-first |
| Biome over ESLint+Prettier | Faster, single tool |

## DataLoader Pattern

All GraphQL resolvers use [DataLoader](https://github.com/graphql/dataloader) to prevent N+1 query problems. DataLoader instances are created per-request in the Apollo Server context and batch database calls within a single event loop tick.

**Location**: `packages/graphql/src/lib/dataloaders.ts`. The canonical, up-to-date list of loaders (what each batches and which resolvers use them) lives in [[GraphQL API]] -- see the [DataLoaders section](GraphQL-API#dataloaders) rather than a duplicated table here.

**How it works**: When resolving a list of forum posts, instead of issuing one `SELECT * FROM users WHERE id = ?` per post, DataLoader collects all user IDs and issues a single `SELECT * FROM users WHERE id IN (?, ?, ...)` query.

## Security Considerations

### IDOR Protection

All mutations that modify user-owned resources validate ownership before proceeding. For example, `updateWorksheet` and `deleteWorksheet` verify that the authenticated user's `userId` matches the worksheet's `userId`. Admin users can bypass this check for moderation.

**Affected resolvers**: worksheet, folder, forum post, comment, profile.

### Subscription Authentication

Subscriptions travel over Server-Sent Events (graphql-sse) at `/api/graphql/stream` (`apps/web/app/api/graphql/stream/route.ts`). Its context factory resolves the NextAuth session with `auth()` for each operation and loads the user, or sets `user: null` when signed out; resolver-level subscription checks (e.g. `userWorksheetsChanged`) reject unauthenticated or cross-user subscriptions.

### Rate Limiter Security

The Cloudflare rate-limiter Worker uses a constant-time comparison of SHA-256 digests (a custom `timingSafeEqual` helper, since the Web Crypto API has no native timing-safe compare) for API key validation, preventing timing-based side-channel attacks on the shared secret.

## Prisma Adapter Pattern

The database package uses Prisma's Neon serverless adapter (Prisma 8 dev line; the pattern is unchanged since Prisma 7). The adapter constructor takes a **config object**, not a Pool instance:

```typescript
// Correct
const adapter = new PrismaNeon({ connectionString: process.env.DATABASE_URL });

// Wrong -- causes "No database host or connection string" errors
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const adapter = new PrismaNeon(pool);
```

Prisma creates its own connection pool internally via the adapter's `connect()` method.

### Schema Features (introduced in 7.3+)

| Feature | Since | Description |
|:--------|:------|:------------|
| `compilerBuild = "fast"` | 7.3 | Speed-optimized query compiler (larger footprint, ideal for Node.js) |
| `partialIndexes` preview | 7.4 | Filtered indexes with `WHERE` conditions for smaller, faster lookups |
| Query plan caching | 7.4 | LRU cache for compiled query plans (~100% hit rate for repeated shapes) |
| BigInt precision in JSON | 7.3 | BigInt values cast to text inside JSON aggregation with `relationJoins` |

## Styling System

- **OKLCH** color tokens in `apps/web/app/globals.css`
- **Tailwind 4** CSS-first config via `@theme` directive
- **Semantic tokens**: `bg-background`, `text-foreground`, `border-border`
- **Glass morphism**: `oklch()` + `backdrop-filter` + SVG noise texture
- **Modern CSS**: nesting, `@property`, `color-mix()`, `@starting-style`

## Favicon & PWA Icons

Custom geometric crystal favicon using the OKLCH glass-morphism design language. Faceted hexagonal gem with blue/purple/teal gradient glass panels on a dark navy background.

| File | Size | Purpose |
|:-----|:-----|:--------|
| `icon.svg` | 512x512 | Primary SVG favicon (all modern browsers) |
| `favicon.ico` | 16x16 + 32x32 | Legacy ICO for older browsers |
| `apple-touch-icon.png` | 180x180 | Apple devices home screen |
| `icon-192.png` | 192x192 | PWA standard icon |
| `icon-512.png` | 512x512 | PWA splash screen |
| `icon-192-maskable.png` | 192x192 | Android adaptive icon (maskable) |
| `icon-512-maskable.png` | 512x512 | Android adaptive icon (maskable) |

**Theme colors**: `#3B47FF` (primary blue), `#0F1629` (dark background) — derived from `oklch(0.55 0.27 264)`.

## Level System (v1.2.0)

- **XP Formula**: RS3-style `sum(floor(i + 300 * 2^(i/7)) / 4)` — exponential curve, 100 levels
- **10 Tiers**: Novice (1-10), Apprentice (11-20), Journeyman (21-30), Adept (31-40), Expert (41-50), Master (51-60), Grandmaster (61-70), Legend (71-80), Mythic (81-90), Transcendent (91-100)
- **Admin Tier**: Architect (L101) — admin-only, 3 special icon variants
- **Level Icons**: Programmatic crystal SVGs rendered live by the `LevelIcon` component. The 103 pre-generated SVGs in `public/icons/levels/` are **runtime data** — production `User.image` avatar rows reference them by URL (v1.5.0 deleted them as "dead code" and broke every avatar; they were restored in v1.5.1). Since 2026-08 the art lives in `lib/level-icons/`; since 2026-11 its shared scene model lives in `lib/svg-scene/` (scene model, serializer, gem and effect builders, also used by `lib/brand/`), shared by the generator script (`pnpm icons:levels`) and the live component — one source of truth
- **OKLCH Colors**: Per-level hue progression through full spectrum, per-tier CSS classes
- **Files**: `apps/web/components/profile/level-utils.ts`, `level-icon.tsx`

## Internationalization

- **Library**: `next-intl` with App Router
- **Locales**: en, ru, es, uk, de, fr, ja, zh (8 languages)
- **Translation files**: `apps/web/messages/{locale}.json` (1,500+ keys per locale, 1,609 in `en`; see [[Internationalization]] for per-locale counts)
- **Routing**: `[locale]` dynamic segment (e.g., `/en/plot`, `/ru/matrix`)

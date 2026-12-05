# NextCalc Pro Web

The main product surface: a Next.js 16 App Router frontend serving the scientific calculator, 2D/3D plotting, symbolic math, algorithm visualizations, forum, and learning platform -- 48 page routes across 8 locales.

## Tech Stack

- **Framework:** Next.js 16.6 canary (App Router, Turbopack dev / Webpack build -- `@serwist/next` 10.0.0-preview.14 does not support Turbopack, so `next build --webpack`), React 19.3 canary
- **Language:** TypeScript 7.2-dev native (the Go-based compiler) -- this package was one of two former TS 6.0.x holdouts, unblocked and migrated 2026-08-27 once the TS 7.1 JS API shipped for Next.js's build-time type checker and `graphql-codegen` (see [DEVELOPMENT.md](../../DEVELOPMENT.md#typescript))
- **Styling:** Tailwind CSS 4 with `light-dark()` OKLCH tokens in `styles/tokens.css`
- **Components:** Radix UI (unified `radix-ui` package) + shadcn/ui (CLI-installed, lives in `components/ui/`)
- **Animation:** Motion (`motion/react`)
- **State:** Zustand
- **Data:** Apollo Client (GraphQL) + `@nextcalc/math-engine` + `@nextcalc/plot-engine` (client-side compute/render) + Server Components/Actions for persistence
- **i18n:** `next-intl`
- **PWA:** `@serwist/next` (service worker, offline fallback, precaching)

> Exact pinned versions: dependencies shared with other workspaces are `catalog:` pins in the [`pnpm-workspace.yaml`](../../pnpm-workspace.yaml) catalog; the rest are pinned in [`package.json`](package.json).

## Project Structure

```
apps/web/
├── app/
│   ├── [locale]/            # All page routes, under the locale segment
│   │   ├── algorithms/      #   Algorithm hub + 9 sub-pages (A*, Dijkstra, ZKP, quantum, ...)
│   │   ├── auth/signin/     #   OAuth sign-in
│   │   ├── chaos/           #   Lorenz attractor + bifurcation (WebGPU)
│   │   ├── complex/         #   Complex number operations
│   │   ├── forum/           #   Community forum (GraphQL)
│   │   ├── fourier/         #   Fourier analysis
│   │   ├── game-theory/     #   Nash equilibrium solver
│   │   ├── gpu-lab/         #   WebGPU simulation gallery (fork-on-open)
│   │   ├── graphs-full/     #   Full graph algorithm suite
│   │   ├── learn/           #   Interactive learning platform
│   │   ├── matrix/          #   Matrix operations
│   │   ├── ml-algorithms/   #   ML algorithm demos
│   │   ├── pde/             #   PDE solver (heat, wave, Laplace)
│   │   ├── plot/            #   2D/3D function plotter
│   │   ├── practice/        #   Practice problems
│   │   ├── problems/        #   Problem browser + number theory
│   │   ├── profile/         #   User profile
│   │   ├── settings/        #   User settings
│   │   ├── solver/          #   Equation + ODE solver
│   │   ├── stats/           #   Statistics calculator
│   │   ├── symbolic/        #   Symbolic differentiation/integration, Taylor series
│   │   ├── units/           #   Unit converter
│   │   ├── worksheet(s)/    #   Jupyter-like worksheets
│   │   ├── layout.tsx       #   Locale-scoped root layout
│   │   ├── page.tsx         #   Calculator home page (/)
│   │   ├── error.tsx / not-found.tsx / loading.tsx
│   │   └── ~offline/        #   Serwist offline fallback route
│   ├── api/graphql/         # Apollo Server route handler (injects real NextAuth via createHandler)
│   ├── global-error.tsx     # Root error boundary, outside the locale segment
│   └── globals.css          # imports styles/tokens.css; utilities and base layer
├── styles/                  # tokens.css (light-dark() OKLCH tokens), fonts.ts (next/font families)
├── components/
│   ├── ui/                  # shadcn/ui primitives
│   ├── calculator/          # Calculator feature components
│   ├── plots/ plot/         # Plot visualization components
│   ├── algorithms/          # Algorithm visualization demos
│   ├── forum/ profile/ worksheet/ chaos/ fourier/ math/ practice/ problems/ layout/ providers/
│   └── install-pwa.tsx
├── lib/
│   ├── auth/                # NextAuth session hooks/adapters
│   ├── graphql/              # Apollo Client setup + generated codegen output
│   ├── hooks/                # Custom React hooks
│   ├── stores/               # Zustand stores (calculator, worksheet, bookmarks, settings)
│   ├── solvers/               # Client-side solver glue over @nextcalc/math-engine
│   ├── workers/                # Web Worker scripts
│   ├── cms/ monitoring/ validations/
│   └── latex.ts, share.ts, export-client.ts, utils.ts
├── i18n/                    # next-intl routing, request config, navigation helpers
├── messages/                 # {locale}.json translation files (8 locales)
├── public/                   # Static assets and PWA icons (the web manifest is app/manifest.ts, served at /manifest.webmanifest)
├── e2e/                       # Playwright end-to-end specs
├── test/                      # Cross-cutting Vitest suites (a11y, contracts, design, i18n, integration) and helpers (setup.ts, renderWithIntl.tsx, mocks/); unit tests sit beside their source as name.test.ts(x)
├── codegen.ts                 # GraphQL Code Generator config
├── next.config.ts             # Next.js config (wraps withSerwist + withNextIntl + withSentryConfig from `@sentry/nextjs/config`)
├── auth.ts / auth.config.ts   # NextAuth v5 setup
└── proxy.ts                   # Locale detection + redirect (Next.js 16 renamed middleware.ts -> proxy.ts)
```

## Commands

```bash
pnpm dev                 # Turbopack dev server on port 3005
pnpm build                # Production build (`next build --webpack`: @serwist/next does not support Turbopack)
pnpm start                 # Serve the production build
pnpm test                  # Vitest unit tests (single run)
pnpm exec vitest --root ../.. --project @nextcalc/web   # Vitest in watch mode (or `pnpm test:watch` at the repo root for every project)
pnpm test:e2e               # Playwright end-to-end tests
pnpm test:e2e:ui             # Playwright UI mode
pnpm typecheck                # next typegen, then tsc --noEmit against tsconfig.json
# Lint and format run from the repo root: pnpm check, pnpm format
pnpm --filter @nextcalc/database db:seed   # Seed the database (a script of @nextcalc/database)
```

See [DEVELOPMENT.md](../../DEVELOPMENT.md) at the repo root for the full monorepo command set, environment setup, and code conventions.

## Supported Browsers

Chrome 123+, Edge 123+, Firefox 129+ and Safari 17.5+, declared as the `browserslist` field in `package.json` (Next.js compiles for it instead of its default Chrome 111 / Safari 16.4 targets). The floor is set by the CSS the visual system requires: `@starting-style` (Chrome 117, Safari 17.5, Firefox 129) and `light-dark()` (Chrome 123, Safari 17.5, Firefox 120). The JavaScript it allows, such as `Map.groupBy` in the math engine's knowledge and problem modules, is used directly, without shims.

## Internationalization

8 locales via `next-intl`: `en` (source of truth), `ru`, `es`, `uk`, `de`, `fr`, `ja`, `zh`. Routing lives in `i18n/routing.ts` (`defineRouting`), request-scoped message loading in `i18n/request.ts`, and locale detection/redirect in `proxy.ts`. All 8 locales carry the same 3,706 keys as `en` -- see [docs/reference/i18n.md](../../docs/reference/i18n.md) for the per-locale key counts.

## GraphQL Codegen

Typed GraphQL documents are generated by `graphql-codegen` using the config at `codegen.ts`, reading the schema from `packages/graphql/src/graphql/schema.ts` (the `gql` template of `@nextcalc/graphql`) and the operations under `lib/graphql/`. Output lands in `lib/graphql/generated/` (`graphql.ts`, `gql.ts`, `fragment-masking.ts`, `index.ts`) and is what components import via the typed `graphql()` document helper -- see [GraphQL Codegen](../../DEVELOPMENT.md#graphql-codegen) in DEVELOPMENT.md. Run `pnpm turbo run codegen` from the repository root or `pnpm --filter @nextcalc/web codegen` when the schema or operations change, and commit the regenerated output.

## PWA

The app is an installable PWA via `@serwist/next`: `next.config.ts` wraps the Next config with `withSerwistInit`, which generates the service worker (precaching, `~offline/` fallback route) at build time. `components/install-pwa.tsx` handles the install prompt. See [docs/ROADMAP.md](../../docs/ROADMAP.md) for known gaps in offline-fallback verification.

## Further Reading

- [ARCHITECTURE.md](../../docs/ARCHITECTURE.md) -- system-wide architecture and design decisions
- [DEVELOPMENT.md](../../DEVELOPMENT.md) -- monorepo developer guide
- [docs/SETUP.md](../../docs/SETUP.md) -- database and OAuth setup
- [docs/README.md](../../docs/README.md) -- documentation index and reference pages

# NextCalc Pro - Development Guide

## Prerequisites

- **Node.js** >= 26 (root `engines.node` `>=26.0.0`; Vercel builds on its latest 26.x; `.nvmrc`, CI and the Workers' `engines.node` pin 26.14.0, the newest build that runs this repository; on this machine `C:\Program Files\nodejs\node.exe` is v26.14.0, the pinned build — the old `C:\nvm4w` install no longer exists)
  - Every newer build was run through the gate on 2026-11-17 and breaks this repository (evidence in `.peak-modern-holds.json`): 28.0.0-nightly20261117bc6dd4081f, 27.0.0-alpha.0.1.1, 27.0.0-alpha.0.1.0 and 27.0.0-alpha.0.0.0 make `next start` (Next 16.5.0-canary.53) throw `TypeError: headers.hasOwnProperty is not a function` in `checkIsOnDemandRevalidate`, so `/en` answers 500; on those builds the `it.fails` me-core-17 test in `packages/math-engine` passes and vitest reports `Expect test to fail`; on 28.0.0-nightly20261117bc6dd4081f a global `Worker` also makes the three tests in `apps/web/app/[locale]/pde/page.test.tsx` fail with `NotSupportedError: Worker scripts must be file:, data: or blob: URLs`. The 2026-12-01 re-test on Next 16.5.0-rc.1 failed the same way on 27.0.0-alpha.0.2.0 and on 28.0.0-nightly20261201d4318d93f3 (`/en` answers 500 on both; `me-core-17` reports `Expect test to fail` on both; the three `pde` page tests fail on the 28 nightly). Re-check a newer build with `pnpm.exe --filter @nextcalc/web exec next start --port 3005` and `pnpm.exe exec turbo run test build --force`.
- **pnpm** 12 (the `packageManager` field in the root `package.json` pins the exact version -- do not restate it here)

> [!NOTE]
> **Windows:** If pnpm is not in PATH, invoke it via npx (Node 26 no longer bundles Corepack). Inside the repository pnpm downloads and runs the version the `packageManager` field pins (the `pmOnFail` default is `download`), so the npx-fetched copy only has to start:
> ```bash
> powershell.exe -ExecutionPolicy Bypass -Command "& 'C:\Program Files\nodejs\npx.cmd' --yes pnpm <command>"
> ```

## Environment Setup

### 1. Install Dependencies

```bash
pnpm install
```

Every install, CI's frozen one included, runs pnpm's trust check (`trustPolicy: no-downgrade` in `pnpm-workspace.yaml`): a locked version or an exact pin with less trust evidence (provenance attestation, trusted publisher, staged-publish approver) than an earlier version of the same package fails with `ERR_PNPM_TRUST_DOWNGRADE`, and a range resolves to its newest version that is not such a downgrade [pnpm 12.26.0 shipped docs, 2026-12-04]. An exemption is one exact `name@version` under `trustPolicyExclude` with its registry evidence in the comment above it, added only by the owner's or the orchestrator's decision, never by a dependency lane; `next-auth@5.0.0-beta.32` and `prisma@8.1.0-dev.12` are the two today.

### 2. Configure Environment Variables

```bash
cp apps/web/.env.example apps/web/.env.local
```

Edit `apps/web/.env.local` with your credentials:

```env
# Database (Neon PostgreSQL)
DATABASE_URL="postgresql://user:password@host.neon.tech:5432/database?sslmode=require"
DIRECT_DATABASE_URL="postgresql://user:password@host.neon.tech:5432/database?sslmode=require"

# Auth.js
AUTH_URL="http://localhost:3005"
AUTH_SECRET="generate-with-openssl-rand-base64-32"

# OAuth (optional -- only include providers whose credentials you have)
GOOGLE_CLIENT_ID="..."
GOOGLE_CLIENT_SECRET="..."
GITHUB_CLIENT_ID="..."        # GITHUB_ID is accepted as a fallback
GITHUB_CLIENT_SECRET="..."    # GITHUB_SECRET is accepted as a fallback

# Redis (optional)
UPSTASH_REDIS_REST_URL="..."
UPSTASH_REDIS_REST_TOKEN="..."
```

See [docs/SETUP.md](./docs/SETUP.md) for step-by-step database and OAuth configuration.

### 3. Initialize Database

```bash
pnpm --filter @nextcalc/database db:generate
pnpm --filter @nextcalc/database db:migrate:deploy   # a new, empty database; see below for an existing one
```

A database that already has the schema (created with `db:push`) is baselined once with `prisma migrate resolve --applied 0_init`; see [Migrations](./packages/database/README.md#migrations).

## Commands

### Development

```bash
pnpm dev                           # Start all packages (web on port 3005)
pnpm dev --filter @nextcalc/web    # Start web only
```

`@nextcalc/graphql` has no dev script of its own: the GraphQL endpoint is served by the web dev server.

The GraphQL API has no standalone server: `@nextcalc/graphql` exports Next.js route handlers that the
web app mounts at `/api/graphql` (`apps/web/app/api/graphql/route.ts`), so `pnpm dev --filter @nextcalc/web`
serves it at `http://localhost:3005/api/graphql`.

### Building

```bash
pnpm build                         # Build the web app (workspace packages are source-only, so nothing else builds)
pnpm build --filter @nextcalc/web  # Build web only
```

### Testing

```bash
pnpm test                          # Run all tests (Vitest)
pnpm test --filter @nextcalc/web   # Test web only
pnpm test:watch                    # Vitest watch mode over every project (root vitest.config.ts)
pnpm coverage                      # Every project with v8 coverage, merged report in coverage/, per-package thresholds enforced
pnpm bench                         # Vitest benchmarks (packages/math-engine/benchmarks)
pnpm --filter @nextcalc/web test:e2e  # E2E tests (Playwright)
```

### Browser Smoke Check (what CI runs on every pull request)

The `Browser smoke` job in `.github/workflows/ci.yml` builds the web app and loads it in Chromium
with `apps/web/e2e/smoke.spec.ts`, `csp.spec.ts` and `request-time.spec.ts`, then fails on any `Next.js encountered` or `unstable value` line in the server log. To run the same check locally (Git Bash or any POSIX shell):

```bash
export CI=1 \
  DATABASE_URL=postgresql://e2e:e2e@127.0.0.1:1/e2e \
  DIRECT_DATABASE_URL=postgresql://e2e:e2e@127.0.0.1:1/e2e \
  AUTH_SECRET=local-smoke-placeholder \
  AUTH_URL=http://localhost:3005 \
  AUTH_TRUST_HOST=true \
  NEXT_PUBLIC_APP_URL=http://localhost:3005
pnpm turbo run build --filter="@nextcalc/web..."
pnpm --filter @nextcalc/web exec playwright install chromium
set -o pipefail
pnpm --filter @nextcalc/web exec playwright test e2e/smoke.spec.ts e2e/csp.spec.ts e2e/request-time.spec.ts --project=chromium 2>&1 | tee e2e-output.log
! grep -nE 'Next.js encountered|unstable value' e2e-output.log
```

With `CI` set, `playwright.config.ts` serves the production build with `next start` on port 3005
instead of reusing a dev server, so the build step must run first. When `apps/web/.env.local` exists,
keep the database variables overridden as above: Next.js reads `process.env` before `.env.local`, so
the exported values win and the smoke run never reaches the database configured there.
`NEXT_PUBLIC_APP_URL` is inlined at build time, so it must be set for the build as well as the run.

### Linting and Formatting

```bash
pnpm lint                          # Biome lint (warnings fail)
pnpm check                         # biome ci: lint + format check, exactly what CI runs
pnpm format                        # Write Biome formatting
pnpm typecheck                     # turbo run typecheck
```

apps/web layering is a Biome rule (`style.noRestrictedImports` overrides in `biome.json`): `components/`, `test/` and `lib/` never import `app/` (`@/app`, `@/app/**`, `../**/app`, `../**/app/**`), and `lib/` never imports `components/`. The rule reads `import` and `export ... from` specifiers, so a `require()` call goes unseen (the codebase is ESM), and root config files such as `apps/web/next.config.ts` (which imports `./app/sw-offline`, Serwist's convention) are outside it.

### Database

```bash
pnpm --filter @nextcalc/database db:generate   # Generate Prisma client
pnpm --filter @nextcalc/database db:push                # Push schema to a throwaway local database (prototyping)
pnpm --filter @nextcalc/database db:migrate             # Create + apply a migration (dev)
pnpm --filter @nextcalc/database db:migrate:deploy      # Apply the committed migrations
pnpm --filter @nextcalc/database db:studio              # Open Prisma Studio (port 5555)
pnpm --filter @nextcalc/database db:setup               # Interactive database setup
pnpm --filter @nextcalc/database db:check               # Test the database connection
pnpm --filter @nextcalc/database db:seed                # Seed the learning content
pnpm --filter @nextcalc/database db:seed:samples        # Seed sample users and worksheets (local host)
pnpm --filter @nextcalc/database db:promote-admin <email>   # Promote a user to ADMIN
```

### GraphQL Codegen

GraphQL TypeScript types are generated by `graphql-codegen` using the config at
`apps/web/codegen.ts`, which reads the one hand-maintained schema, the `gql` template in
`packages/graphql/src/graphql/schema.ts`. Run `pnpm turbo run codegen` (or
`pnpm --filter @nextcalc/web codegen`) when the schema or operations change, and commit the
regenerated `apps/web/lib/graphql/generated/`. The turbo `codegen` task hashes `schema.ts`, so
it re-runs whenever the schema changes; `typecheck`, `test` and `build` do not depend on it.

### Cloudflare Workers

```bash
# Each worker has its own dev/deploy scripts. `dev` runs `wrangler dev` on the
# port set by `dev.port` in that worker's wrangler.jsonc, so all three can run
# at the same time:
pnpm --filter @nextcalc/export-service dev   # http://localhost:8787
pnpm --filter @nextcalc/cas-service dev      # http://localhost:8788
pnpm --filter @nextcalc/rate-limiter dev     # http://localhost:8789
```

### Math Engine

```bash
pnpm --filter @nextcalc/math-engine test     # Run math engine tests
pnpm --filter @nextcalc/math-engine typecheck  # tsc -b over tsconfig.src.json and tsconfig.test.json (packages ship source; there is no build step)
```

## Monorepo Package Map

```
apps/
  web/         -> @nextcalc/web          (Next.js frontend)
  workers/
    cas-service/    -> @nextcalc/cas-service
    export-service/ -> @nextcalc/export-service
    rate-limiter/   -> @nextcalc/rate-limiter
packages/
  math-engine/ -> @nextcalc/math-engine  (core math library)
  plot-engine/ -> @nextcalc/plot-engine  (visualization engine)
  database/    -> @nextcalc/database     (Prisma schema + client)
  graphql/     -> @nextcalc/graphql      (GraphQL library, mounted by web at /api/graphql)
  contracts/   -> @nextcalc/contracts    (Zod schemas shared by web, graphql and the database seed)
  worker-kit/  -> @nextcalc/worker-kit   (Hono JSON-validation hook and error envelope shared by the workers)
  tsconfig/    -> @nextcalc/tsconfig     (shared tsconfig presets)
```

### Importing Workspace Packages

```typescript
import { evaluateExpression } from '@nextcalc/math-engine';
import { WebGL2DRenderer } from '@nextcalc/plot-engine';
import type { WorksheetCell } from '@nextcalc/contracts';
import { prisma } from '@nextcalc/database';
```

## Code Conventions

### React 19.3 Patterns

- No `forwardRef` -- use `ref` as a regular prop
- No `displayName` assignments
- Named imports only: `import { useState } from 'react'`
- Server Components by default; add `'use client'` only when needed

### TypeScript

TypeScript 7 (the native Go-based compiler, `tsc` built from the `typescript-go` codebase) is the `typecheck` gate for **all 10 packages with code** in the monorepo (11 workspace packages; `@nextcalc/tsconfig` holds only JSON presets). The two former TS 6.0.x holdouts were unblocked and migrated (2026-08-27, on the `typescript@7.1.0-dev` line):

| Package | Was pinned to TS 6.0.x because... | Verified unblocked by... |
|:--------|:-----------------------------------|:--------------------------|
| `@nextcalc/web` | Next.js's build-time type checker and `graphql-codegen` both needed the TypeScript **JS API**, which didn't ship until TS 7.1 | `next build` (with `ignoreBuildErrors: false`) and `graphql-codegen` both green on `7.1.0-dev` (codegen output byte-identical) |
| `@nextcalc/plot-engine` | three.js's TSL (`node-material`) union types hung the native Go checker | `tsc --noEmit` completes in seconds on `7.1.0-dev`; the upstream type-expansion issue is fixed |

There is no advisory/non-blocking "tsgo" job anymore -- the old dual-track (`typecheck` blocking on TS 6 + `typecheck:fast` advisory on TS7 `tsgo`) was removed once TS7 became the real gate. `pnpm typecheck` runs the same native compiler in every package (each package's `devDependencies.typescript` is `catalog:`, so all of them resolve to the one exact pin in the `catalog:` of `pnpm-workspace.yaml`).

Regardless of which compiler gates a given package:

- `exactOptionalPropertyTypes` is enabled -- cannot assign `undefined` to optional properties typed as `string`. Use the conditional spread pattern:
  ```typescript
  const obj = {
    ...(value ? { key: value } : {}),
  };
  ```
- Zero `as any` in production code (enforced across the entire monorepo)
- Use `NodeType` enum values for math-engine AST types, not string literals

### Styling (OKLCH + Tailwind 4)

- Colour tokens are defined in `apps/web/styles/tokens.css` as `light-dark()` OKLCH pairs (perceptually uniform), with the shadcn roles remapped to ink and paper; `apps/web/app/globals.css` imports it and keeps the topic tokens, `pop`, `overlay`, `page-gutter` and the density rows
- Fonts come from `apps/web/styles/fonts.ts`: IBM Plex Sans, IBM Plex Mono, Source Serif 4, STIX Two Math, and IBM Plex Sans JP and Noto Sans SC for `ja` and `zh`
- Semantic color tokens: `text-foreground`, `bg-background`, `border-border`, `text-muted-foreground` -- never use `gray-*` or `slate-*` directly
- CSS variables hold `light-dark()` pairs of full `oklch()` values (the shadcn roles are `var()` aliases of them), referenced with `var(--color-*)` (not wrapped in `hsl()`)
- Shadows only on overlays (`shadow-overlay`); overlays enter through `pop`
- Colour is evidence: raw palette utilities are frozen per file by `apps/web/test/design/raw-colour-ratchet.json`
- Focus rings: `focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring`
- Canvas renderers use dynamic HSL for programmatic color -- this is acceptable

### Radix UI (Unified Package)

- Import from `radix-ui` (not `@radix-ui/*`): `import { Slot } from 'radix-ui'`
- `Slot` is a namespace -- use `Slot.Root` as the component
- When using `asChild` with Button, Radix `Slot.Root` expects a single child

### Prisma

- Always import from `@nextcalc/database`, never from `@prisma/client`
- Schema lives at `packages/database/prisma/schema.prisma`
- Config at `packages/database/prisma.config.ts` (loads env from `apps/web/.env.local`)
- Generated client at `packages/database/src/generated/prisma/` (gitignored)

## Testing

### Where tests live

Unit tests sit beside their source as `name.test.ts` (`.test.tsx` for components); a second suite for the same module takes a topic suffix (`name.topic.test.ts`). Suites that test no single module (accessibility, i18n, contracts, integration, Vitest end-to-end, attack surface) live in the workspace's `test/` folder, and so do test helpers (`setup.ts`, `renderWithIntl.tsx`, `test/mocks/`, `test/stubs/`). Playwright specs stay in `apps/web/e2e/`. No workspace uses `__tests__`, `__mocks__` or `__integration__` folders.

### Unit Tests (Vitest)

```typescript
import { render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { MyComponent } from './component';

test('renders correctly', () => {
  render(<MyComponent />);
  expect(screen.getByText('...')).toBeInTheDocument();
});
```

### E2E Tests (Playwright)

```typescript
import { test, expect } from '@playwright/test';

test('calculator works', async ({ page }) => {
  await page.goto('/');
  await page.click('[data-key="1"]');
  await expect(page.locator('.display')).toContainText('1');
});
```

### Accessibility Tests

```typescript
import { axe } from 'jest-axe';

test('no a11y violations', async () => {
  const { container } = render(<MyComponent />);
  expect(await axe(container)).toHaveNoViolations();
});
```

## Common Issues and Solutions

| Issue | Solution |
|-------|----------|
| Port in use | `npx kill-port 3005` |
| Prisma client missing | `pnpm --filter @nextcalc/database db:generate` |
| Type errors after package update | `pnpm install && pnpm typecheck` |
| Radix Slot expects single child | Don't wrap extra elements inside `Slot.Root` when using `asChild` |
| Zod 4: `.errors` not found | Renamed to `.issues` on `ZodError` |
| `@types/three` Line.material type | Use `!Array.isArray()` guard + `as THREE.LineBasicMaterial` |
| NextAuth `Configuration` error | Ensure OAuth provider credentials are set; conditionally push providers |
| PrismaNeon adapter error | Pass `{ connectionString }` config object, NOT a Pool instance |

## Debugging

- **React DevTools** -- standard browser extension
- **Zustand DevTools** -- built-in (enable in store config)
- **Prisma Studio** -- `pnpm --filter @nextcalc/database db:studio` (port 5555)
- **Apollo Sandbox** (development only) -- `http://localhost:3005/api/graphql`

## Workflow

### Adding a Feature

1. Create branch: `git checkout -b feature/name`
2. Implement with tests
3. Run what CI runs ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)): `pnpm check`, `pnpm exec turbo boundaries`, `pnpm turbo run typecheck typecheck:root`, `pnpm test`, `pnpm turbo run //#coverage`, `pnpm build`, and the smoke job's specs (`apps/web/e2e/smoke.spec.ts`, `csp.spec.ts`, `request-time.spec.ts`, see above), and the `line-e2e` job's specs (`apps/web/e2e/line.spec.ts`, the foundation axe cases, `apps/web/e2e/line-performance.spec.ts`); both jobs also fail on a `Next.js encountered` or `unstable value` line in the server log
4. Commit and push

### Adding a shadcn/ui Component

```bash
cd apps/web
npx shadcn@latest add button
npx shadcn@latest add dialog
```

### Adding a Route

Create `apps/web/app/[locale]/[route]/page.tsx`:

```tsx
import { useTranslations } from 'next-intl';

export default function Page() {
  const t = useTranslations('myRoute');
  return <div>{t('title')}</div>;
}
```

### Adding Translations

1. Add keys to `apps/web/messages/en.json`
2. Add the same keys to all other locale files (`ru.json`, `es.json`, etc.)
3. Use `useTranslations('namespace')` in components

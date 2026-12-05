# NextCalc Pro - Deployment Guide

This guide covers deploying NextCalc Pro to production ([nextcalc.io](https://nextcalc.io)): the web app on Vercel and the three Cloudflare Workers.

## Table of Contents

- [Prerequisites](#prerequisites)
- [Web App Deployment (Vercel)](#web-app-deployment-vercel)
- [Cloudflare Workers Deployment](#cloudflare-workers-deployment)
- [Database Setup (Neon PostgreSQL)](#database-setup-neon-postgresql)
- [Redis Setup (Upstash)](#redis-setup-upstash)
- [Environment Variables Reference](#environment-variables-reference)
- [CI/CD Considerations](#cicd-considerations)
- [Post-Deployment Verification](#post-deployment-verification)
- [Custom Domain Setup](#custom-domain-setup)
- [Troubleshooting](#troubleshooting)

---

## Prerequisites

1. Code pushed to a Git repository (GitHub, GitLab, or Bitbucket)
2. Production Neon PostgreSQL database with `DATABASE_URL` configured
3. Production OAuth apps (Google + GitHub) with correct redirect URIs
4. Upstash Redis database (optional but recommended for caching/rate limiting)
5. Cloudflare account (for Workers deployment)
6. Local build verified: `pnpm build`

---

## Web App Deployment (Vercel)

### Method 1: Vercel Dashboard

1. Sign up at [vercel.com](https://vercel.com) with GitHub
2. Click "Add New..." then "Project"
3. Import your Git repository
4. Configure project settings (a committed `vercel.json` at the repo root already provides the build/install commands, framework, and output directory, so these are applied automatically):

| Setting | Value |
|---------|-------|
| Framework Preset | Next.js |
| Root Directory | `apps/web` |
| Build Command | `cd ../.. && npx --yes pnpm@12.27.0 --filter @nextcalc/database db:generate && npx --yes pnpm@12.27.0 build --filter=@nextcalc/web` (pnpm is bootstrapped through `npx`, pinned to the `packageManager` version) |
| Install Command | `cd ../.. && npx --yes pnpm@12.27.0 install --frozen-lockfile` |
| Output Directory | `.next` |
| Node.js Version | `>=26.0.0`, from the root `engines.node` (Vercel maps it to its latest 26.x; `.nvmrc` and CI pin 26.14.0; the dashboard project setting reads 24.x) |

5. Add environment variables (see [reference below](#environment-variables-reference))
6. Click "Deploy"

### Method 2: Vercel CLI

```bash
npm install -g vercel
vercel login

# From project root
cd apps/web
vercel          # Preview deployment
vercel --prod   # Production deployment
```

Add environment variables:

```bash
vercel env add DATABASE_URL production
vercel env add AUTH_SECRET production
vercel env add NEXTAUTH_SECRET production
vercel env add NEXTAUTH_URL production
# ... repeat for all variables
```

### Continuous Deployment

Once connected, Vercel deploys automatically:

- **Push to `main`** -- Production deployment
- **Push to other branches** -- Preview deployment
- **Pull requests** -- Automatic preview with unique URL

---

## Cloudflare Workers Deployment

Three workers need individual deployment:

### Prerequisites

```bash
npm install -g wrangler
wrangler login
```

### Create Required Resources

```bash
# For rate-limiter: create KV namespace
wrangler kv namespace create "RATE_LIMITS"
# Copy the namespace ID to apps/workers/rate-limiter/wrangler.jsonc

# For export-service: create R2 bucket
wrangler r2 bucket create nextcalc-exports-public
# Update bucket name in apps/workers/export-service/wrangler.jsonc
```

### Deploy Each Worker

```bash
# CAS Service (symbolic math)
cd apps/workers/cas-service
pnpm run deploy

# Export Service (LaTeX conversion)
cd apps/workers/export-service
pnpm run deploy

# Rate Limiter (API quotas)
cd apps/workers/rate-limiter
pnpm run deploy
```

### Worker Configuration

Each worker's `wrangler.jsonc` needs:

- Correct KV namespace IDs (rate-limiter)
- Correct R2 bucket names (export-service)
- `ALLOWED_ORIGINS` set to your production domain
- Environment variables for any secrets

### Health Checks

After deployment, verify each worker:

Each worker is served on the custom domain in its `wrangler.jsonc` (the cas and
rate-limiter workers set `workers_dev: false`, so they have no `workers.dev` URL):

```bash
curl https://cas.nextcalc.io/health
curl https://export.nextcalc.io/health
curl https://ratelimit.nextcalc.io/health
```

---

## Database Setup (Neon PostgreSQL)

Full step-by-step account creation, connection-string configuration, and OAuth setup live in [docs/SETUP.md](./SETUP.md) -- follow that guide first. The production-specific differences are:

- Use the **pooled connection string** (`?sslmode=require&pgbouncer=true`) for `DATABASE_URL` in Vercel, and a non-pooled `DIRECT_DATABASE_URL` for migrations.
- Apply schema changes with `pnpm --filter @nextcalc/database db:migrate:deploy` (not `db:push`, which is for throwaway local databases) once the project is live. A database that already has the schema is baselined once by the owner with `pnpm --filter @nextcalc/database exec prisma migrate resolve --applied 0_init` before its first `db:migrate:deploy`; see [Migrations](../packages/database/README.md#migrations).
- Verify with `pnpm --filter @nextcalc/database db:studio` against the production `DATABASE_URL`.

---

## Redis Setup (Upstash)

### 1. Create Upstash Database

1. Sign up at [upstash.com](https://upstash.com)
2. Create a Redis database
3. Choose the region closest to your Vercel deployment
4. Copy the REST URL and token

### 2. Configure

```env
UPSTASH_REDIS_REST_URL="https://your-db.upstash.io"
UPSTASH_REDIS_REST_TOKEN="your-token"
```

### Usage

Redis is used for:

- API rate limiting (Upstash Ratelimit in `packages/graphql`)
- Application caching (hot data, user sessions)

---

## Environment Variables Reference

### Required (Web App)

| Variable | Description | Example |
|----------|-------------|---------|
| `DATABASE_URL` | Neon PostgreSQL connection string | `postgresql://user:pass@host.neon.tech/db?sslmode=require` |
| `AUTH_SECRET` | Auth encryption secret (32+ chars); the build-time secret (NextAuth v5). `NEXTAUTH_SECRET` is accepted as a v4-compat alias | Generate with `openssl rand -base64 32` |

> **Note:** Under NextAuth v5 the app's host is auto-detected (from `AUTH_URL`/`VERCEL_URL` and request headers), so an explicit URL var is **optional**. `NEXTAUTH_URL` is accepted as a v4-compat alias; for a custom domain, prefer setting `AUTH_URL` (e.g. `https://nextcalc.io`).

### OAuth (Required for Authentication)

| Variable | Description |
|----------|-------------|
| `GOOGLE_CLIENT_ID` | Google OAuth client ID |
| `GOOGLE_CLIENT_SECRET` | Google OAuth secret |
| `GITHUB_CLIENT_ID` | GitHub OAuth client ID (`GITHUB_ID` accepted as fallback) |
| `GITHUB_CLIENT_SECRET` | GitHub OAuth secret (`GITHUB_SECRET` accepted as fallback) |

> **Important:** Only include OAuth providers whose credentials you have configured. Empty credentials cause NextAuth `Configuration` errors.

### Optional

| Variable | Description | When Needed |
|----------|-------------|-------------|
| `DIRECT_DATABASE_URL` | Non-pooled Neon connection | Prisma migrations |
| `UPSTASH_REDIS_REST_URL` | Redis REST endpoint | Rate limiting, caching |
| `UPSTASH_REDIS_REST_TOKEN` | Redis auth token | With Redis |
| `NEXT_PUBLIC_ENABLE_PLOT_ENGINE` | Reserved/non-functional — listed in `apps/web/.env.example` but not read by any code; the plot engine is always enabled | n/a |

### Production OAuth Redirect URIs

Create **separate** OAuth apps for production:

- **Google:** `https://nextcalc.io/api/auth/callback/google`
- **GitHub:** `https://nextcalc.io/api/auth/callback/github`

---

## CI/CD Considerations

### GitHub Actions CI Pipeline

The CI pipeline (`.github/workflows/ci.yml`) runs 6 jobs on every push to `main` and on pull requests. Each job installs through `.github/actions/setup` (`pnpm install --frozen-lockfile`, which generates the Prisma client). On pull requests the typecheck, test and build jobs pass `--affected`, so turbo runs only the tasks the change touches (`futureFlags.affectedUsingTaskInputs` matches the changed files against each task's `inputs`, and `typecheck`, `test` and `build` exclude `**/*.md`, so a Markdown-only change selects none of them; math-engine's `test` override keeps every Markdown file of that package as an input, examples and `src/wasm/README.md` included, because its docs test reads `README.md` and `docs/reference/math-engine.md`); a change to a `globalDependencies` file (`.nvmrc`, `turbo.json`, the lockfile) selects every package.

| Job | What It Does | Timeout |
|-----|-------------|---------|
| **Lint** | `pnpm exec biome ci --error-on-warnings --reporter=github .` -- one Biome run that lints and format-checks every file in the repository; any warning fails it; then `pnpm exec turbo boundaries` (a `lib` package must not depend on an `app` package) | 10 min |
| **Typecheck** | `pnpm turbo run typecheck typecheck:root` -- TypeScript 7 native (the Go-based compiler; the `7.2.0-dev` line today) has gated **all 10 code packages** since 2026-08-27 (see [DEVELOPMENT.md](../DEVELOPMENT.md#typescript)). There is no separate advisory/`tsgo` job -- this single job is the real gate for every package. | 15 min |
| **Build** | `pnpm turbo run build` (requires `AUTH_SECRET` env var) | 20 min |
| **Test** | `pnpm turbo run test` (Vitest), then `pnpm turbo run //#coverage`, which runs every Vitest project from the root and enforces the per-package coverage thresholds in the root `vitest.config.ts` | 15 min |
| **Browser smoke** | Builds the web app and runs `e2e/smoke.spec.ts`, `e2e/csp.spec.ts` and `e2e/request-time.spec.ts` in Chromium against it, with dummy service variables (nothing reaches a real service); a last step fails the job on any `Next.js encountered` or `unstable value` line in the server log | 30 min |
| **Line e2e and axe** | Builds the web app and runs `e2e/line.spec.ts`, the `axe` cases of `e2e/visual/foundation.spec.ts` on `/` (settled, and again with the Roots receipt and the Graph values open) and `/solver` in both schemes, and the Line performance gate `e2e/line-performance.spec.ts` (p75 keystroke to first view at most 150 ms) in Chromium; then the same server-log check as Browser smoke, with dummy service variables | 30 min |

**Key details:**
- Actions: `actions/checkout@v7.0.1`, `actions/setup-node@v7.2.0` (with its pnpm store cache), `pnpm/action-setup@v6.1.1`
- Node 26.14.0 (from `.nvmrc`; the root `engines.node` is `>=26.0.0`, which Vercel builds on its latest 26.x), pnpm 12.27.0 (resolved from the `packageManager` field) with `--frozen-lockfile`
- `AUTH_SECRET: ci-build-placeholder` must be set in the Build step (NextAuth requires it at build time)
- Turbo remote caching via `TURBO_TOKEN` / `TURBO_TEAM` secrets
- A hanging test suite runs into the job's `timeout-minutes` and fails the job; no exit code is exempted

### Workers Deploy Workflow

The worker deploy pipeline (`.github/workflows/deploy-workers.yml`) triggers on:
- Push to `main` with changes in `apps/workers/**`, `packages/tsconfig/**`, `packages/worker-kit/**`, `vitest.config.ts`, `pnpm-lock.yaml` or `pnpm-workspace.yaml`
- Manual `workflow_dispatch`

The three workers run as a matrix (`fail-fast: false`). On a push each worker deploys only if `turbo query affected` reports it affected by the pushed commits (the others are skipped); a manual `workflow_dispatch` (the workflow has no inputs) deploys all three.

### Vercel Integration

Vercel handles CI/CD automatically when connected to your Git repository. Configure in Vercel Dashboard under Settings > Git:

- **Production Branch:** `main`
- **Preview Branches:** All branches or specific pattern

---

## Post-Deployment Verification

After deploying, verify:

- [ ] Homepage loads correctly
- [ ] Calculator performs operations
- [ ] Sign in with Google works (correct redirect URI)
- [ ] Sign in with GitHub works (correct redirect URI)
- [ ] User session persists across page reloads
- [ ] Plot engine renders 2D/3D plots
- [ ] GraphQL endpoint responds at `/api/graphql`
- [ ] No console errors in browser
- [ ] Cloudflare Workers respond to health checks

---

## Custom Domain Setup

### Vercel

1. Go to Project > Settings > Domains
2. Add your domain (e.g., `nextcalc.io`)
3. Configure DNS:
   - **A Record:** `76.76.21.21`
   - **CNAME (www):** `cname.vercel-dns.com`
4. Update `NEXTAUTH_URL` to `https://nextcalc.io`
5. Update OAuth redirect URIs to use the new domain
6. SSL is provisioned automatically by Vercel

### Cloudflare Workers

Configure custom domains via Cloudflare Dashboard or `wrangler.jsonc`:

```jsonc
"routes": [
  { "pattern": "cas.nextcalc.io", "custom_domain": true }
]
```

---

## Troubleshooting

### Build Failures

| Error | Solution |
|-------|----------|
| "Module not found" | `vercel --force` or clear cache in dashboard |
| Turborepo cache issues | Set `TURBO_FORCE=true` in Vercel env |
| Prisma client missing | Ensure `postinstall` runs `prisma generate` |

### Runtime Errors

| Error | Solution |
|-------|----------|
| Database connection fails | Check `DATABASE_URL`, ensure `?sslmode=require`, wake Neon project |
| OAuth redirect mismatch | Verify `NEXTAUTH_URL` matches deployment URL exactly |
| 404 on API routes | Check root directory setting in Vercel |
| KV namespace not found | Create with `wrangler kv namespace create` and update IDs |
| R2 bucket not found | Create with `wrangler r2 bucket create` |

### Security Checklist

- [ ] `NEXTAUTH_SECRET` is strong and unique (not reused from dev)
- [ ] Database uses SSL (`sslmode=require`)
- [ ] OAuth apps use HTTPS redirect URIs
- [ ] Environment variables are not committed to code
- [ ] CORS origins configured in Workers
- [ ] Rate limiting enabled

---

## Deployment Methods Summary

| # | Method | Trigger | Speed | Use Case |
|---|--------|---------|-------|----------|
| 1 | `git push origin main` | Automatic (Vercel Git integration) | ~2-3 min | Standard workflow |
| 2 | Open Pull Request | Automatic (Vercel preview deploy) | ~2-3 min | Review before production |
| 3 | `vercel --prod` | Manual CLI | ~2-3 min | Emergency / manual deploy |
| 4 | `gh workflow run deploy-workers.yml` | Manual GitHub Action trigger (`workflow_dispatch`) | ~5-8 min | Manually deploy the Cloudflare Workers |

### Method 1: Git Push (Recommended)

With Vercel connected to the `ABCrimson/NextCalc` GitHub repository:

```bash
git add -A && git commit -m "feat: your changes"
git push origin main
# Vercel automatically deploys to nextcalc.io
```

### Method 2: Pull Request Preview

```bash
git checkout -b feat/my-feature
# ... make changes ...
git push origin feat/my-feature
# Open PR on GitHub -- Vercel creates a preview URL automatically
# Merge to main -- Vercel deploys to production
```

### Method 3: Vercel CLI

```bash
npm install -g vercel
vercel login
cd apps/web
vercel --prod    # Direct production deploy
```

### Method 4: GitHub Actions

The CI workflow (`.github/workflows/ci.yml`) runs lint, typecheck, test, and build on every push to `main` and on pull requests — it has no `workflow_dispatch` trigger and does **not** deploy anything. Workers are deployed via `.github/workflows/deploy-workers.yml`, which runs automatically on changes to `apps/workers/**`, the worker-facing packages and the lockfile or workspace file (the exact list is the `paths` filter in that workflow) and can also be triggered manually:

```bash
gh workflow run deploy-workers.yml
```

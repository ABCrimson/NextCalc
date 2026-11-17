# Deployment

NextCalc Pro is deployed on Vercel (web app) + Cloudflare Workers (edge services).

**Production URL**: [nextcalc.io](https://nextcalc.io)

---

## Deployment Methods

| # | Method | Trigger | Speed | Use Case |
|:--|:-------|:--------|:------|:---------|
| 1 | `git push origin main` | Automatic | ~2-3 min | Standard workflow |
| 2 | Open Pull Request | Automatic | ~2-3 min | Preview + review |
| 3 | `vercel --prod` | Manual CLI | ~2-3 min | Emergency deploy |
| 4 | `gh workflow run deploy-workers.yml` | Manual Action | ~5-8 min | Deploy Cloudflare Workers |

---

## Web App (Vercel)

The GitHub repository is connected to Vercel. Push to `main` triggers a production deployment automatically.

### Vercel Settings

| Setting | Value |
|:--------|:------|
| Framework | Next.js |
| Root Directory | `apps/web` |
| Build Command | `cd ../.. && npx --yes pnpm@12.21.0 --filter @nextcalc/database db:generate && npx --yes pnpm@12.21.0 build --filter=@nextcalc/web` (from the committed `vercel.json`) |
| Install Command | `cd ../.. && npx --yes pnpm@12.21.0 install --frozen-lockfile` |
| Node.js Version | `>=26.0.0`, from the root `engines.node` (Vercel builds on its latest 26.x; the dashboard project setting reads 24.x) |

### Environment Variables

Set in Vercel Dashboard > Project > Settings > Environment Variables:

- `DATABASE_URL` -- Neon PostgreSQL connection string
- `NEXTAUTH_URL` = `https://nextcalc.io`
- `NEXTAUTH_SECRET` / `AUTH_SECRET`
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`
- `GITHUB_ID`, `GITHUB_SECRET`
- `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`

---

## Cloudflare Workers

Deploy individually:

```bash
cd apps/workers/cas-service && pnpm run deploy
cd apps/workers/export-service && pnpm run deploy
cd apps/workers/rate-limiter && pnpm run deploy
```

Or via GitHub Actions: `.github/workflows/deploy-workers.yml` triggers on changes to `apps/workers/` and `pnpm-lock.yaml`, and supports `workflow_dispatch` for manual runs. Requires `CLOUDFLARE_API_TOKEN` GitHub secret. Each worker deploys independently (`fail-fast: false`). Uses `actions/checkout@v7.0.1` and `actions/setup-node@v7.1.0`.

### Worker URLs

| Worker | Production URL |
|:-------|:---------------|
| CAS Service | `cas.nextcalc.io` |
| Export Service | `export.nextcalc.io` |
| Rate Limiter | `ratelimit.nextcalc.io` |

---

## CI/CD Pipeline

`.github/workflows/ci.yml` runs on pushes to and pull requests against `main`, in 5 jobs; each job installs through `.github/actions/setup` (pnpm, Node from `.nvmrc`, `pnpm install --frozen-lockfile`):

1. **Lint** -- `pnpm check` (`biome ci --error-on-warnings .`, the whole repository), then `pnpm exec turbo boundaries` (a `lib` package must not depend on an `app` package)
2. **Typecheck** -- `pnpm turbo run typecheck typecheck:root` (TypeScript 7 native, see `DEVELOPMENT.md`)
3. **Test** -- `pnpm test`, then the coverage thresholds (`turbo run //#coverage`)
4. **Build** -- `pnpm build` (Turborepo; only the web app has a build, the internal packages ship source). Sets a placeholder `AUTH_SECRET` for NextAuth.
5. **Browser smoke** -- builds the web app and runs `e2e/smoke.spec.ts` in Chromium against it with dummy service variables.

Pull requests run typecheck, test and build only for the tasks their changes affect (`turbo --affected`; a Markdown-only change selects none of them, except math-engine's `test`, whose docs test reads that package's Markdown and `docs/wiki/Math-Engine.md`); pushes to `main` run the full graph.

**CI tooling**: `actions/checkout@v7.0.1`, `actions/setup-node@v7.1.0`, and `pnpm/action-setup@v6.1.1` (pnpm 12.21.0, resolved from the `packageManager` field). CI runs on Node 27.0.0-alpha.0.1.1, while Vercel builds on its latest 26.x (the root `engines.node` is `>=26.0.0`).

---

## Database

```bash
# Apply the committed migrations (never db:push against production)
pnpm --filter @nextcalc/database db:migrate:deploy
```

A database that already has the schema is baselined once by the owner with `pnpm --filter @nextcalc/database exec prisma migrate resolve --applied 0_init` before its first `db:migrate:deploy`; see [Migrations](../../packages/database/README.md#migrations).

---

## Post-Deployment Checklist

- [ ] Homepage loads at nextcalc.io
- [ ] Calculator performs operations
- [ ] OAuth sign-in works (Google, GitHub)
- [ ] Plot engine renders 2D/3D
- [ ] GraphQL endpoint responds at `/api/graphql`
- [ ] Workers respond to health checks
- [ ] No console errors in browser

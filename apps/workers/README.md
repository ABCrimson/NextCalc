# NextCalc Pro - Cloudflare Workers Microservices

This directory contains three production-ready Cloudflare Workers providing edge computing capabilities for NextCalc Pro.

## Architecture Overview

NextCalc Pro uses a microservices architecture deployed to Cloudflare's global edge network:

```
┌─────────────────────────────────────────────────────────────┐
│                     NextCalc Pro Frontend                    │
│                   (Next.js on Vercel)                        │
└───────────┬─────────────────┬─────────────────┬─────────────┘
            │                 │                 │
            ▼                 ▼                 ▼
    ┌───────────────┐ ┌───────────────┐ ┌───────────────┐
    │  CAS Service  │ │Export Service │ │ Rate Limiter  │
    │               │ │               │ │               │
    │  - Solve      │ │  - PDF Export │ │  - IP Limits  │
    │  - Diff       │ │  - PNG Export │ │  - User Limits│
    │  - Integrate  │ │  - SVG Export │ │  - Quotas     │
    └───────────────┘ └───────┬───────┘ └───────┬───────┘
                              │                 │
                              ▼                 ▼
                        ┌──────────┐    ┌──────────────────┐
                        │ R2 Bucket│    │ Durable Object   │
                        │ (Files)  │    │ (SQLite counters)│
                        └──────────┘    │  + KV id index   │
                                        └──────────────────┘
```

## Services

### 1. CAS Service (Computer Algebra System)

**Location:** `apps/workers/cas-service/`

**Purpose:** Performs symbolic mathematics operations on the edge.

**Endpoints:**
- `POST /solve` - Solve algebraic equations
- `POST /differentiate` - Compute derivatives
- `POST /integrate` - Compute integrals
- `POST /arc-length` - Calculate curve arc length
- `GET /health` - Health check

Every POST route is limited per client IP (60 requests per 60 seconds through the `CAS_RATE_LIMITER` binding); over the limit the service answers 429.

**Technology Stack:**
- Hono web framework
- mathjs for symbolic computation
- Zod for validation
- TypeScript strict mode

**Example Usage:**
```bash
curl -X POST https://cas.nextcalc.io/solve \
  -H "Content-Type: application/json" \
  -d '{
    "expression": "2x + 5 = 13",
    "variable": "x",
    "precision": 10
  }'
```

**Response:**
```json
{
  "success": true,
  "data": {
    "solutions": [4],
    "expression": "2x + 5 = 13",
    "variable": "x",
    "solutionType": "numeric"
  },
  "metadata": {
    "executionTime": 12.5,
    "timestamp": "2025-10-16T10:00:00.000Z"
  }
}
```

### 2. Export Service

**Location:** `apps/workers/export-service/`

**Purpose:** Converts LaTeX expressions to downloadable formats.

**Endpoints:**
- `POST /export/pdf` - Export to PDF
- `POST /export/png` - Export to PNG
- `POST /export/svg` - Export to SVG
- `GET /export/dpi/:useCase` - Get recommended DPI
- `GET /health` - Health check

**Access:**
- Export tokens are HS256 JWTs sent as `Authorization: Bearer <token>` and verified with `EXPORT_JWT_SECRET`. The user's UUID is in `sub` and an `exp` claim is required; an invalid token gets 401. A request with a valid token exports privately under that user. While `EXPORT_JWT_SECRET` is unset, a request that carries a token gets 503.
- Anonymous requests (no `Authorization` header) export publicly.
- `POST /export/*` is limited per client IP (`EXPORT_RATE_LIMITER`, 20 requests per 60 seconds); over the limit the service answers 429 before any rendering or R2 write.

**Technology Stack:**
- Hono web framework
- Cloudflare R2 for file storage (with aws4fetch for S3-compatible presigning)
- KaTeX (server-side `renderToString`) for LaTeX → SVG
- @cf-wasm/resvg for SVG → PNG rasterization
- modern-pdf-lib for PDF generation (see `package.json` for the pinned version)
- Zod for validation

**Example Usage:**
```bash
curl -X POST https://export.nextcalc.io/export/svg \
  -H "Content-Type: application/json" \
  -d '{
    "latex": "E = mc^2",
    "options": {
      "fontSize": 24,
      "color": "#2563eb",
      "inline": false
    }
  }'
```

**Response:**
```json
{
  "success": true,
  "data": {
    "key": "public/2025-10-16/abc123.svg",
    "url": "https://exports.nextcalc.pro/public/2025-10-16/abc123.svg",
    "size": 2048,
    "contentType": "image/svg+xml",
    "expiresAt": "2025-10-16T11:00:00.000Z",
    "format": "svg",
    "dimensions": {
      "width": 200,
      "height": 50
    }
  }
}
```

**Configuration:**
- `R2_PUBLIC_BASE_URL` (secret): public base URL of exported files. It is read only when all four private-export secrets below are also set (`r2ConfigFromEnv` in `src/utils/r2.ts`); otherwise public URLs use `https://exports.nextcalc.pro`.
- `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_PRIVATE_BUCKET` (secrets): S3-compatible credentials for private exports.
- `EXPORT_JWT_SECRET` (secret): verifies export tokens.

**R2 lifecycle rules** (bucket settings, set once per bucket; copied from `export-service/wrangler.jsonc`):
```bash
npx wrangler r2 bucket lifecycle add nextcalc-exports-public expire-public public/ --expire-days 7 --abort-multipart-days 1
npx wrangler r2 bucket lifecycle add nextcalc-exports-private expire-users users/ --expire-days 30 --abort-multipart-days 1
npx wrangler r2 bucket lifecycle list <bucket>   # verify
```

### 3. Rate Limiter Service

**Location:** `apps/workers/rate-limiter/`

**Purpose:** Enforces API quotas using sliding window algorithm.

**Endpoints:**
- `POST /check` - Check and consume rate limit (`Authorization: Bearer <SERVICE_KEY>`)
- `GET /status/:identifier` - Get current status (`Authorization: Bearer <SERVICE_KEY>`)
- `DELETE /admin/reset/:identifier` - Reset limits (header `X-Admin-Key: <ADMIN_KEY>`)
- `GET /configs` - Get tier configurations
- `GET /recommend/:requestsPerHour` - Get tier recommendation
- `GET /admin/keys` - List registered identifier keys, one page per call (header `X-Admin-Key: <ADMIN_KEY>`). Pass the returned `cursor` as `?cursor=` until `list_complete` is `true`.
- `GET /health` - Health check

**Secrets:** `SERVICE_KEY` (bearer token for `/check` and `/status`) and `ADMIN_KEY` (for `/admin/*`). `wrangler.jsonc` lists both under `secrets.required`, so `wrangler deploy` refuses to deploy until both are set:
```bash
wrangler secret put SERVICE_KEY
wrangler secret put ADMIN_KEY
```
Under `wrangler dev` without a `.dev.vars` file, a route group whose secret is unset answers 503.

**Technology Stack:**
- Hono web framework
- Durable Object (SQLite-backed `RateLimiterDurableObject`) as the primary state store for counters
- Cloudflare KV (`RATE_LIMITS`) used only as an identifier index, not for counting
- Sliding window algorithm
- Multi-tier support

**Rate Limits by Tier:**
- **Free:** 100 requests/hour, burst 20
- **Pro:** 1000 requests/hour, burst 50
- **Enterprise:** Unlimited, burst 1000

Burst is the number of requests admitted per 60-second sliding window and is enforced on every tier, including Enterprise.

**Example Usage:**
```bash
curl -X POST https://ratelimit.nextcalc.io/check \
  -H "Authorization: Bearer $SERVICE_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "identifier": "user-123",
    "tier": "pro"
  }'
```

**Response:**
```json
{
  "success": true,
  "data": {
    "allowed": true,
    "remaining": 999,
    "resetAt": 1729072800000,
    "limit": 1000,
    "tier": "pro"
  }
}
```

**Headers:**
```
X-RateLimit-Limit: 1000
X-RateLimit-Remaining: 999
X-RateLimit-Reset: 2025-10-16T11:00:00.000Z
X-RateLimit-Tier: pro
```

## Installation

### Prerequisites

- Node.js 27.0.0-alpha.0.1.1 (the Workers' `engines.node`; matches `.nvmrc` and CI)
- pnpm 12.21.0
- Cloudflare account
- Wrangler CLI 4.x (`catalog:` in each worker's `package.json`; the exact pin is in the root `pnpm-workspace.yaml` catalog)

### Setup

1. **Install dependencies for all workers:**

```bash
cd apps/workers/cas-service
pnpm install

cd ../export-service
pnpm install

cd ../rate-limiter
pnpm install
```

2. **Configure Cloudflare resources:**

See each worker's `wrangler.jsonc` for resource configuration. You will need to create:
- R2 buckets
- KV namespaces
- D1 databases (future)
- Hyperdrive connections (future)

3. **Update wrangler.jsonc files:**

Replace placeholder IDs with your actual resource IDs:
- KV namespace IDs
- R2 bucket names
- Environment variables

## Development

### Local Development

Each worker can be run locally using Wrangler:

```bash
# Export Service
cd apps/workers/export-service
pnpm dev
# Runs on http://localhost:8787

# CAS Service
cd apps/workers/cas-service
pnpm dev
# Runs on http://localhost:8788

# Rate Limiter
cd apps/workers/rate-limiter
pnpm dev
# Runs on http://localhost:8789
```

> Each `wrangler.jsonc` fixes its own dev port (`dev.port`), so all three
> workers can run at the same time. The `dev` script injects
> `ALLOWED_ORIGINS=http://localhost:3005` (`wrangler dev --var`) so the web
> app's origin passes CORS locally. The CAS service limits POST routes per
> IP (60 per 60 seconds) in dev as well.

### Testing

Run tests for each worker:

```bash
# CAS Service
cd apps/workers/cas-service
pnpm test

# Export Service
cd apps/workers/export-service
pnpm test

# Rate Limiter
cd apps/workers/rate-limiter
pnpm test
```

### Type Checking

Verify TypeScript compilation:

```bash
# All workers
pnpm typecheck
```

## Deployment

### Production Deployment

Deploy each worker to Cloudflare:

```bash
# CAS Service
cd apps/workers/cas-service
pnpm run deploy

# Export Service
cd apps/workers/export-service
pnpm run deploy

# Rate Limiter
cd apps/workers/rate-limiter
pnpm run deploy
```

### CI/CD Workflow

The GitHub Actions deploy workflow (`deploy-workers.yml`) supports:
- **CI actions**: actions/checkout@v7.0.1, actions/setup-node@v7.1.0, and pnpm/action-setup@v6.1.1
- **Lockfile trigger**: Deployments automatically trigger on `pnpm-lock.yaml` changes affecting workers
- **Manual dispatch**: Supports `workflow_dispatch` for on-demand deployments

### Deployment Checklist

Before deploying to production:

- [ ] All tests passing (`pnpm test`)
- [ ] TypeScript compiles without errors (`pnpm typecheck`)
- [ ] Environment variables configured
- [ ] Cloudflare resources created (R2, KV, etc.)
- [ ] wrangler.jsonc updated with correct IDs
- [ ] CORS origins configured
- [ ] Rate limits tested
- [ ] Observability enabled
- [ ] Error handling tested
- [ ] Documentation updated

## Monitoring

### Health Checks

Each worker exposes a `/health` endpoint:

```bash
curl https://cas.nextcalc.io/health
curl https://export.nextcalc.io/health
curl https://ratelimit.nextcalc.io/health
```

### Cloudflare Dashboard

Monitor workers in the Cloudflare dashboard:
1. Go to Workers & Pages
2. Select your worker
3. View metrics:
   - Requests per second
   - Execution time
   - Error rate
   - CPU usage

### OpenTelemetry

All workers have observability enabled in `wrangler.jsonc`:

```jsonc
"observability": {
  "enabled": true
}
```

This provides:
- Distributed tracing
- Structured logging
- Performance metrics
- Error tracking

## Troubleshooting

### Common Issues

**1. KV Namespace Not Found**
```
Error: KV namespace binding RATE_LIMITS not found
```

Solution: Create KV namespace and update `wrangler.jsonc`:
```bash
wrangler kv namespace create "RATE_LIMITS"
# Copy the ID to wrangler.jsonc
```

**2. R2 Bucket Not Found**
```
Error: R2 bucket EXPORTS_PUBLIC not found
```

Solution: Create R2 bucket:
```bash
wrangler r2 bucket create nextcalc-exports-public
```

**3. CORS Errors**

Solution: Verify `ALLOWED_ORIGINS` in `wrangler.jsonc` (the production allow-list):
```jsonc
"vars": {
  "ALLOWED_ORIGINS": "https://nextcalc.io,https://nextcalc.pro"
}
```
Locally the `dev` script replaces it with `http://localhost:3005`
(`wrangler dev --var ALLOWED_ORIGINS:http://localhost:3005`).

**4. Rate Limit Always 429**

Solution: Reset rate limit:
```bash
curl -X DELETE https://ratelimit.nextcalc.io/admin/reset/your-identifier \
  -H "X-Admin-Key: $ADMIN_KEY"
```

### Debug Mode

Enable debug logging:

```bash
wrangler dev --log-level debug
```

## Performance

### Benchmarks

Typical performance metrics:

**CAS Service:**
- Equation solving: 10-50ms
- Differentiation: 5-20ms
- Integration: 15-100ms

**Export Service:**
- SVG generation: 20-50ms
- PNG generation: 100-500ms
- PDF generation: 200-1000ms

**Rate Limiter:**
- Check operation: 1-5ms (Durable Object SQLite read/write)
- Status check: 1-3ms (Durable Object SQLite read only)

### Optimization Tips

1. **Use edge caching:** Add `Cache-Control` headers for cacheable responses
2. **Minimize KV operations:** Batch reads/writes when possible
3. **Use R2 effectively:** Set appropriate TTLs and cache policies
4. **Monitor cold starts:** Keep workers warm with periodic health checks
5. **Optimize bundle size:** Use tree shaking and code splitting

## Security

### Best Practices

1. **API Authentication:**
   - Use API keys in `Authorization` header
   - Validate tokens on every request
   - Rotate keys periodically

2. **Rate Limiting:**
   - Apply to all public endpoints
   - Use tiered limits based on user type
   - Monitor for abuse patterns

3. **Input Validation:**
   - All inputs validated with Zod
   - Sanitize LaTeX expressions
   - Limit expression complexity

4. **CORS Configuration:**
   - Whitelist only trusted origins
   - Leave credentials off: no worker reads cookies; authenticated requests carry headers (`Authorization`, and `X-Admin-Key` on the rate limiter's admin routes)
   - Expose only necessary headers

5. **Error Handling:**
   - Never expose internal errors
   - Log errors securely
   - Return generic error messages

## Contributing

### Code Style

- TypeScript strict mode required (TypeScript 7 native gate)
- Biome 2.x for linting and formatting
- Single quotes, 2-space indent, trailing commas
- JSDoc comments for all public functions

### Adding New Endpoints

1. Define Zod schema for request validation
2. Implement handler function with types
3. Add route to main `index.ts`
4. Write unit tests
5. Update documentation
6. Add integration tests

### Testing Requirements

- Unit tests for all handlers
- Integration tests for endpoints
- Error case coverage
- Type safety verification

## License

MIT License - see LICENSE file

## Support

- Wiki: [github.com/ABCrimson/NextCalc/wiki](https://github.com/ABCrimson/NextCalc/wiki)
- Issues: [github.com/ABCrimson/NextCalc/issues](https://github.com/ABCrimson/NextCalc/issues)

---

Powered by Cloudflare Workers, delivering sub-50ms response times globally.

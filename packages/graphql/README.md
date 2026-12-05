# @nextcalc/graphql

GraphQL library for NextCalc Pro (schema, resolvers, DataLoaders, subscriptions), built with Apollo Server and Prisma. It is a library, not an app: `apps/web` mounts it in-process at `/api/graphql`.

## Tech Stack

- **Database:** Neon PostgreSQL with Prisma 8 (dev line, via the shared `@nextcalc/database` package)
- **API:** GraphQL (graphql 17) with Apollo Server 6 (6.0.0-alpha.0)
- **Authentication:** Auth.js v5 (NextAuth 5.0 beta) with OAuth; the web app resolves the session and injects it through `createHandler({ auth })`
- **Redis (Upstash):** rate limiting, view de-duplication, cross-instance subscription fan-out
- **Rate Limiting:** Upstash Rate Limit
- **Connection Pooling:** Neon Serverless Driver
- **Language:** TypeScript 7 native (all 10 code packages are gated by the native `tsc` Go compiler -- see [DEVELOPMENT.md](../../DEVELOPMENT.md#typescript))
- **Linting/Formatting:** Biome 2.x

> Exact pinned versions: dependencies shared with other workspaces are `catalog:` pins in the [`pnpm-workspace.yaml`](../../pnpm-workspace.yaml) catalog; the rest are pinned in [`packages/graphql/package.json`](package.json).

## Prerequisites

- Node.js >= 26 (root `engines.node` `>=26.0.0`; Vercel builds on its latest 26.x; `.nvmrc`, CI and the Workers pin 26.14.0, the newest build that runs this repository)
- pnpm 12.26.0
- PostgreSQL database (Neon recommended)
- Upstash Redis account (free tier)

## Setup

### 1. Install Dependencies

```bash
pnpm install
```

### 2. Configure Environment Variables

This package has no `.env` of its own: it runs inside the web app's Node route handlers and reads the web app's environment. Copy `apps/web/.env.example` to `apps/web/.env.local` and fill in your credentials:

```bash
cp apps/web/.env.example apps/web/.env.local
```

**Required:**

- `DATABASE_URL` - Neon PostgreSQL connection string (without it the API starts against a mock database client)
- `UPSTASH_REDIS_REST_URL` & `UPSTASH_REDIS_REST_TOKEN` - Redis credentials (without them rate limiting, cross-instance PubSub and view de-duplication are disabled)

**Optional:**

- `DIRECT_DATABASE_URL` - unpooled connection string for Prisma CLI commands (falls back to `DATABASE_URL`)
- `RATE_LIMIT_ANON`, `RATE_LIMIT_AUTH`, `RATE_LIMIT_CALC_ANON`, `RATE_LIMIT_CALC_AUTH` - request limits per minute (see Rate Limiting)
- `LOG_LEVEL`, `SERVICE_NAME`, `APOLLO_GRAPH_REF` - logging and Apollo Studio landing page settings

Authentication is not configured here: the web app decodes the Auth.js session and passes it to the API handler.

### 3. Set Up Database

```bash
# Generate Prisma Client
pnpm --filter @nextcalc/database db:generate

# Apply the migrations (a new, empty database; see packages/database/README.md#migrations for an existing one)
pnpm --filter @nextcalc/database db:migrate:deploy

# Seed database with sample data (optional)
pnpm --filter @nextcalc/database db:seed
```

### 4. Start Development Server

```bash
pnpm --filter @nextcalc/web dev
```

The GraphQL endpoint is reached through the **web** dev server at http://localhost:3005/api/graphql (served by `apps/web/app/api/graphql/route.ts`, which injects the real NextAuth `auth()` via `createHandler`). This `packages/graphql` package has no HTTP listener, dev server or dev script; the web dev server compiles its route handlers from source. Type-check it in watch mode with `pnpm --filter @nextcalc/graphql exec tsc --noEmit --watch`. In development the endpoint serves the **Apollo Sandbox / landing page** (the Apollo Server default).

## Project Structure

```
packages/graphql/
├── src/
│   ├── graphql/
│   │   ├── schema.ts          # The one hand-maintained SDL (`typeDefs`, a `gql` template): the server executes it in-process and apps/web codegen reads it
│   │   ├── test-queries.graphql  # Sample operations for manual testing (exercised by test-queries.test.ts)
│   │   └── resolvers/
│   │       ├── index.ts       # Combined resolvers
│   │       ├── user.ts        # User queries/mutations
│   │       ├── worksheet.ts   # Worksheet CRUD
│   │       ├── folder.ts      # Folder organization
│   │       ├── calculation.ts # Calculation history
│   │       ├── forum.ts       # Forum posts
│   │       ├── comment.ts     # Post comments
│   │       ├── upvote.ts      # Post/comment voting
│   │       ├── profile.ts     # User profile + analytics
│   │       ├── page-bounds.ts # limit/offset clamping for comment and forum lists
│   │       └── shared-calculation.ts  # Shared calculations
│   ├── lib/
│   │   ├── context.ts         # GraphQLContext type + auth helpers (requireAuth/requireOwnership)
│   │   ├── dataloaders.ts     # DataLoader instances (N+1 prevention) -- see docs/reference/graphql.md for the current list
│   │   ├── auth-stub.ts       # Session type of the auth function that createHandler({ auth }) receives
│   │   ├── cache-control.ts   # Typed access to Apollo's info.cacheControl (setCacheHint without any-casts)
│   │   ├── cache.ts           # Upstash Redis client, rate limiting, view de-duplication (markFirstView)
│   │   ├── errors.ts          # Custom error classes
│   │   ├── validation.ts      # Zod input schemas
│   │   ├── subscription.ts    # Hybrid Redis + in-memory PubSub
│   │   ├── cursor-pagination.ts # Relay-style connections
│   │   ├── monitoring.ts      # Request logging
│   │   └── logger.ts          # Structured JSON logger
│   ├── plugins/
│   │   ├── index.ts           # Plugin barrel export
│   │   └── performance-monitoring.ts  # Apollo plugins (performance monitoring, query cost and depth guard, error tracking, usage reporting)
│   ├── server.ts              # Apollo Server setup (GraphQLContext type lives in lib/context.ts)
│   └── index.ts               # Next.js route handler exports (createHandler factory)
├── test/                      # Suites that test no single module (attack-surface.test.ts); unit tests sit beside their source as name.test.ts
├── package.json
├── tsconfig.json
└── README.md
```

## Database Schema

### Core Tables

- **users** - User accounts and profiles
- **accounts** - OAuth provider accounts (NextAuth)
- **sessions** - User sessions (NextAuth)
- **worksheets** - Calculator worksheets
- **folders** - Worksheet organization
- **forum_posts** - Community forum posts
- **comments** - Post comments
- **upvotes** - Post/comment voting
- **audit_logs** - Activity tracking

### Relationships

```
User
├── worksheets (1:N)
├── folders (1:N)
├── forum_posts (1:N)
├── comments (1:N)
└── upvotes (1:N)

Worksheet
├── user (N:1)
├── folder (N:1)
└── shares (1:N)

ForumPost
├── user (N:1)
├── comments (1:N)
└── upvotes (1:N)

Comment
├── user (N:1)
├── post (N:1)
├── parent (N:1, self-referential)
└── replies (1:N, self-referential)
```

## GraphQL API

### Queries

```graphql
# Get current user
query Me {
  me {
    id
    name
    email
    worksheets {
      id
      title
    }
  }
}

# List worksheets (offset-based pagination -> WorksheetConnection)
query Worksheets($limit: Int, $offset: Int) {
  worksheets(limit: $limit, offset: $offset) {
    nodes {
      id
      title
      description
      updatedAt
    }
    pageInfo {
      totalCount
      currentPage
      totalPages
      hasNextPage
    }
  }
}

# List forum posts (offset-based pagination -> ForumPostConnection)
query ForumPosts($limit: Int, $offset: Int) {
  forumPosts(limit: $limit, offset: $offset) {
    nodes {
      id
      title
      content
      user {
        name
      }
      upvoteCount
    }
    pageInfo {
      totalCount
      hasNextPage
    }
  }
}
```

### Mutations

```graphql
# Create worksheet
mutation CreateWorksheet($input: CreateWorksheetInput!) {
  createWorksheet(input: $input) {
    id
    title
  }
}

# Create forum post
mutation CreatePost($input: CreateForumPostInput!) {
  createForumPost(input: $input) {
    id
    title
  }
}

# Toggle upvote on a post or comment
mutation ToggleUpvote($targetId: ID!, $targetType: UpvoteTargetType!) {
  toggleUpvote(targetId: $targetId, targetType: $targetType) {
    upvoted
    upvoteCount
  }
}
```

## Authentication

### OAuth Providers

1. **Google OAuth**
   - Create project at: https://console.cloud.google.com
   - Enable Google+ API
   - Create OAuth 2.0 credentials
   - Set authorized redirect URI: `http://localhost:3005/api/auth/callback/google`

2. **GitHub OAuth**
   - Register app at: https://github.com/settings/developers
   - Set authorization callback URL: `http://localhost:3005/api/auth/callback/github`

### Session Management

- **Strategy:** JWT (stateless)
- **Expiry:** 30 days
- **Storage:** HTTP-only cookies
- **Refresh:** Automatic on activity

## Caching

### Cache Layers

1. **Apollo Client** (client-side)
   - In-memory cache
   - Automatic cache updates

2. **Vercel Edge** (CDN)
   - Static content caching
   - Worksheet pages render per request (blocking routes under Cache Components; no ISR)

3. **Upstash Redis** (application)
   - Rate limit counters
   - View de-duplication markers (SET NX EX, 24 h)
   - Redis Streams for cross-instance subscriptions

## Rate Limiting

### Limits by User Type

- **Anonymous:** 100 requests/minute (configurable via `RATE_LIMIT_ANON`)
- **Authenticated:** 1000 requests/minute (configurable via `RATE_LIMIT_AUTH`)
- **`Query.calculate`, anonymous:** 20 requests/minute (configurable via `RATE_LIMIT_CALC_ANON`)
- **`Query.calculate`, authenticated:** 120 requests/minute (configurable via `RATE_LIMIT_CALC_AUTH`)

Rate limiting is Redis-backed (Upstash) with a 60-second sliding window. Fails open if Redis is unavailable.

## Testing

```bash
# Run all tests once (unit tests sit beside their source as name.test.ts; cross-suite tests live in test/)
pnpm test

# From the repo root: every project once with v8 coverage; fails below the
# thresholds in the root vitest.config.ts
pnpm coverage

# From the repo root: watch mode (add `--project @nextcalc/graphql` for this package only)
pnpm test:watch
```

## Database Management

```bash
# View database in browser
pnpm --filter @nextcalc/database db:studio

# Apply schema changes (new migrations come from db:migrate on a local database)
pnpm --filter @nextcalc/database db:migrate:deploy

# Generate Prisma client after schema changes
pnpm --filter @nextcalc/database db:generate

# Reset database (DANGER - dev only)
pnpm --filter @nextcalc/database exec prisma db push --force-reset
```

## Performance

### Targets

- API latency (p95): < 200ms
- Database queries (p95): < 50ms
- Cache hit rate: > 80%
- Concurrent users: 1,000+

### Optimization Strategies

1. **DataLoaders** - batch and cache database queries within each request; see [docs/reference/graphql.md](../../docs/reference/graphql.md#dataloaders) for the canonical, current list
2. **Indexes** - Optimize common query patterns
3. **Connection pooling** - Neon serverless driver
4. **Cursor pagination** - Efficient for large datasets

## Monitoring

### Key Metrics

- Request rate and latency
- Database connection count
- Cache hit/miss ratio
- Rate limit violations
- Error rates by endpoint

### Tools

- Vercel Analytics (frontend)
- Neon Dashboard (database)
- Upstash Console (Redis)
- Prisma Studio (data browser)

## Security

### Features

- Encrypted Auth.js JWT sessions (HTTP-only cookies), decoded by `auth()` in the web app
- IDOR protection on worksheet and profile resolvers
- Zod validation on every mutation that accepts free-form input; ID-only mutations check the target instead (ownership for deletes and unshares, existence for upvotes, public or unlisted visibility for view counts)
- Rate limiting per user (Upstash sliding window)
- CORS configuration
- SQL injection prevention (Prisma parameterized queries)
- Atomic view counters (forum posts, worksheets)
- Internal error messages never leaked to clients

### Best Practices

- Never expose internal errors to clients (error details stripped in workers and API)
- Use parameterized queries only
- Validate all user inputs
- Implement RBAC for sensitive operations (admin-only cross-user access)
- Log all authentication events
- Authenticate subscriptions with the Auth.js session: the graphql-sse route
  (`apps/web/app/api/graphql/stream/route.ts`) resolves it with `auth()` per request

## Deployment

### Vercel

```bash
# Deploy to production
vercel --prod

# Apply the committed migrations (a database that already has the schema is baselined once by the owner:
# see packages/database/README.md#migrations)
vercel env pull .env.production
pnpm --filter @nextcalc/database db:migrate:deploy
```

### Environment Variables

Set in Vercel dashboard:

- All variables from `apps/web/.env.example`
- `NODE_ENV=production`
- Update URLs to production domains

## Troubleshooting

### Common Issues

1. **Connection pool exhausted**
   - Solution: Use Neon serverless driver with pooling
   - Check: Neon dashboard for connection count

2. **Slow queries**
   - Solution: Add indexes, use DataLoaders
   - Debug: Enable Prisma query logging

3. **Rate limit errors**
   - Solution: Implement backoff/retry logic
   - Check: Upstash console for limits

4. **Authentication errors**
   - Solution: Verify OAuth credentials
   - Check: NextAuth debug logs

## Support

- Architecture: [ARCHITECTURE.md](../../docs/ARCHITECTURE.md)
- Development: [DEVELOPMENT.md](../../DEVELOPMENT.md)
- Issues: [GitHub Issues](https://github.com/ABCrimson/NextCalc/issues)

## License

MIT

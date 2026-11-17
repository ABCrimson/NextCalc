/**
 * NextCalc Pro - Rate Limiter Service
 *
 * A Cloudflare Worker providing atomic sliding-window rate limiting via
 * Durable Objects. Each identifier is mapped to a single DO instance via
 * idFromName(identifier), serialising concurrent requests and eliminating
 * the KV read-modify-write race condition.
 *
 * Access control (fail closed: an unprovisioned secret disables its routes
 * with 503 instead of opening them):
 *   POST /check, GET /status/:identifier — `Authorization: Bearer <SERVICE_KEY>`.
 *                   Only a trusted backend that has authenticated the end user
 *                   calls these; it supplies the identifier and the user's tier
 *                   from its own records, so end users can neither pick their
 *                   tier nor spend or read another identifier's quota.
 *   /admin/*      — `X-Admin-Key: <ADMIN_KEY>` (reset and identifier listing).
 *
 * Storage layout:
 *   RATE_LIMITER  — DurableObjectNamespace, one instance per identifier.
 *                   Holds the sliding-window timestamp log in SQLite.
 *   RATE_LIMITS   — KVNamespace, used ONLY as an identifier index so that
 *                   /admin/keys can enumerate active identifiers. The counter
 *                   itself always lives in the DO.
 *
 * @author NextCalc Pro Team
 * @version 2.0.0
 */

import { zValidator } from '@hono/zod-validator';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { defineMiddleware } from 'hono/factory';
import { logger } from 'hono/logger';
import { z } from 'zod';
import { ipRateLimitMiddleware } from './middleware/ratelimit.js';
import { getRecommendedTier, RATE_LIMIT_CONFIGS } from './utils/sliding-window.js';

// Re-export the DO class so Wrangler can locate it as a named export of the
// entrypoint module. Workers require the DO class to be exported from the
// same module that is declared as `main` in wrangler.jsonc.
export { RateLimiterDurableObject } from './durable-objects/rate-limiter-do.js';

// ---------------------------------------------------------------------------
// Environment bindings
// ---------------------------------------------------------------------------

/**
 * Worker bindings come from the generated `Env` in worker-configuration.d.ts
 * (`pnpm cf-typegen`): the RATE_LIMITER Durable Object namespace, the
 * RATE_LIMITS KV identifier index (never the counters), ALLOWED_ORIGINS and the
 * two required secrets. A secret is empty only in local dev without .dev.vars,
 * so the credential checks below still fail closed.
 */
type Bindings = Env;

// ---------------------------------------------------------------------------
// Timing-safe string comparison
// ---------------------------------------------------------------------------

/**
 * Timing-safe string comparison using SHA-256 digests via the Web Crypto API.
 *
 * A plain `===` comparison leaks information through execution time differences
 * (short-circuit on first mismatched byte). Hashing both values first produces
 * fixed-length byte arrays so the XOR loop always runs for the same number of
 * iterations regardless of where the strings diverge, eliminating the timing
 * side-channel.
 */
async function timingSafeEqual(a: string, b: string): Promise<boolean> {
  const encoder = new TextEncoder();
  const [hashA, hashB] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(a)),
    crypto.subtle.digest('SHA-256', encoder.encode(b)),
  ]);
  const viewA = new Uint8Array(hashA);
  const viewB = new Uint8Array(hashB);
  if (viewA.length !== viewB.length) return false;
  // Use DataView to avoid noUncheckedIndexedAccess non-null assertions.
  const dvA = new DataView(hashA);
  const dvB = new DataView(hashB);
  let diff = 0;
  for (let i = 0; i < dvA.byteLength; i++) {
    diff |= dvA.getUint8(i) ^ dvB.getUint8(i);
  }
  return diff === 0;
}

// ---------------------------------------------------------------------------
// Fail-closed credential middleware
// ---------------------------------------------------------------------------

/**
 * Builds a middleware that admits a request only when it presents the secret
 * held in the given binding. When the secret is not provisioned the routes are
 * disabled (503): an absent secret never compares equal to an absent header.
 */
function requireSecret(options: {
  secret: (env: Bindings) => string | undefined;
  presented: (header: (name: string) => string | undefined) => string | undefined;
  disabledCode: string;
}) {
  return defineMiddleware<{ Bindings: Bindings }>(async (c, next) => {
    const secret = options.secret(c.env);
    if (!secret) {
      return c.json(
        {
          success: false,
          error: {
            message: 'Endpoint disabled: credential not configured',
            code: options.disabledCode,
          },
        },
        503,
      );
    }
    const presented = options.presented((name) => c.req.header(name));
    if (!presented || !(await timingSafeEqual(presented, secret))) {
      return c.json(
        { success: false, error: { message: 'Unauthorized', code: 'UNAUTHORIZED' } },
        401,
      );
    }
    await next();
    return undefined;
  });
}

const adminAuth = requireSecret({
  secret: (env) => env.ADMIN_KEY,
  presented: (header) => header('X-Admin-Key'),
  disabledCode: 'ADMIN_DISABLED',
});

const BEARER_PREFIX = 'Bearer ';

const serviceAuth = requireSecret({
  secret: (env) => env.SERVICE_KEY,
  presented: (header) => {
    const authorization = header('Authorization');
    return authorization?.startsWith(BEARER_PREFIX)
      ? authorization.slice(BEARER_PREFIX.length)
      : undefined;
  },
  disabledCode: 'SERVICE_AUTH_DISABLED',
});

// ---------------------------------------------------------------------------
// DO helper — obtain a stub for the given identifier
// ---------------------------------------------------------------------------

function getDoStub(env: Bindings, identifier: string) {
  return env.RATE_LIMITER.get(env.RATE_LIMITER.idFromName(identifier));
}

// ---------------------------------------------------------------------------
// KV index helpers (identifier enumeration only)
// ---------------------------------------------------------------------------

const KV_INDEX_PREFIX = 'index:';
/** 7 days; the DO asks for a rewrite at most daily (INDEX_REFRESH_MS), well inside it. */
const KV_INDEX_TTL = 7 * 24 * 60 * 60;
/** Identifiers per /admin/keys page: one kv.list call per request. */
const KEYS_PAGE_SIZE = 100;

async function recordIdentifierInIndex(kv: KVNamespace, identifier: string): Promise<void> {
  await kv.put(`${KV_INDEX_PREFIX}${identifier}`, '1', { expirationTtl: KV_INDEX_TTL });
}

// ---------------------------------------------------------------------------
// Hono application
// ---------------------------------------------------------------------------

const app = new Hono<{ Bindings: Bindings }>();

// CORS: built once. The origin list is parsed once per distinct
// ALLOWED_ORIGINS string. Bearer and X-Admin-Key headers need no credentials
// mode, so Access-Control-Allow-Credentials is never sent.
const originSets = new Map<string, ReadonlySet<string>>();

function allowedOrigins(raw: string | undefined): ReadonlySet<string> {
  const key = raw ?? '';
  let set = originSets.get(key);
  if (set === undefined) {
    set = new Set(
      key
        .split(',')
        .map((origin) => origin.trim())
        .filter((origin) => origin !== ''),
    );
    originSets.set(key, set);
  }
  return set;
}

app.use(
  '/*',
  cors({
    origin: (origin, c) => (allowedOrigins(c.env.ALLOWED_ORIGINS).has(origin) ? origin : null),
    allowMethods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization', 'X-Admin-Key'],
    exposeHeaders: [
      'X-RateLimit-Limit',
      'X-RateLimit-Remaining',
      'X-RateLimit-Reset',
      'X-RateLimit-Tier',
      'Retry-After',
    ],
    maxAge: 86400,
  }),
);

app.use('*', logger());

app.use('/check', serviceAuth);
app.use('/status/*', serviceAuth);
app.use('/admin/*', adminAuth);

// ---------------------------------------------------------------------------
// Error handler
// ---------------------------------------------------------------------------

app.onError((c) => {
  console.error('Unhandled error:', c.error);
  return c.json(
    {
      success: false,
      error: { message: 'Internal server error', code: 'INTERNAL_ERROR' },
    },
    500,
  );
});

// ---------------------------------------------------------------------------
// GET /health
// ---------------------------------------------------------------------------

app.get('/health', (c) => {
  return c.json({
    status: 'healthy',
    service: 'rate-limiter',
    version: '2.0.0',
    timestamp: new Date().toISOString(),
  });
});

// ---------------------------------------------------------------------------
// GET /
// ---------------------------------------------------------------------------

app.get('/', (c) => {
  return c.json({
    name: 'NextCalc Pro - Rate Limiter Service',
    version: '2.0.0',
    description:
      'Atomic distributed rate limiting via Durable Objects with sliding-window algorithm',
    endpoints: {
      check: 'POST /check - Check rate limit and consume request (service bearer token)',
      status: 'GET /status/:identifier - Get rate limit status (service bearer token)',
      reset: 'DELETE /admin/reset/:identifier - Reset rate limit (X-Admin-Key)',
      keys: 'GET /admin/keys?cursor= - List indexed identifiers, one page per call (X-Admin-Key)',
      configs: 'GET /configs - Get tier configurations',
      health: 'GET /health - Health check',
    },
    tiers: RATE_LIMIT_CONFIGS,
  });
});

// ---------------------------------------------------------------------------
// POST /check
// ---------------------------------------------------------------------------

const identifierSchema = z.string().min(1).max(200);
const tierSchema = z.enum(['free', 'pro', 'enterprise']);

const checkSchema = z.object({
  identifier: identifierSchema,
  tier: tierSchema.optional().default('free'),
});

app.post(
  '/check',
  zValidator('json', checkSchema, (result, c) => {
    if (!result.success) {
      return c.json(
        {
          success: false,
          error: {
            message: 'Validation error',
            code: 'VALIDATION_ERROR',
            details: result.error.issues,
          },
        },
        400,
      );
    }
    return undefined;
  }),
  async (c) => {
    try {
      const validated = c.req.valid('json');

      const stub = getDoStub(c.env, validated.identifier);
      const { indexDue, ...status } = await stub.check(validated.tier);

      // Record the identifier in the KV index so /admin/keys can enumerate it.
      // The DO asks for this on an identifier's first check and then at most
      // daily, keeping KV writes far below its one-write-per-second-per-key
      // limit. The write runs after the response and never delays it.
      if (indexDue) {
        c.executionCtx.waitUntil(recordIdentifierInIndex(c.env.RATE_LIMITS, validated.identifier));
      }

      c.header('X-RateLimit-Limit', status.limit.toString());
      c.header('X-RateLimit-Remaining', status.remaining.toString());
      c.header('X-RateLimit-Reset', new Date(status.resetAt).toISOString());
      c.header('X-RateLimit-Tier', status.tier);

      if (!status.allowed && status.retryAfter !== undefined) {
        c.header('Retry-After', status.retryAfter.toString());
      }

      return c.json({ success: true, data: status });
    } catch (error) {
      console.error('Error in /check:', error);
      return c.json(
        {
          success: false,
          error: { message: 'Failed to check rate limit', code: 'CHECK_ERROR' },
        },
        500,
      );
    }
  },
);

// ---------------------------------------------------------------------------
// GET /status/:identifier
// ---------------------------------------------------------------------------

app.get(
  '/status/:identifier',
  zValidator('param', z.object({ identifier: identifierSchema }), (result, c) =>
    result.success
      ? undefined
      : c.json(
          { success: false, error: { message: 'Invalid identifier', code: 'INVALID_IDENTIFIER' } },
          400,
        ),
  ),
  zValidator('query', z.object({ tier: tierSchema.optional().default('free') }), (result, c) =>
    result.success
      ? undefined
      : c.json({ success: false, error: { message: 'Invalid tier', code: 'INVALID_TIER' } }, 400),
  ),
  async (c) => {
    try {
      const { identifier } = c.req.valid('param');
      const { tier } = c.req.valid('query');
      const stub = getDoStub(c.env, identifier);
      const status = await stub.status(tier);

      c.header('X-RateLimit-Limit', status.limit.toString());
      c.header('X-RateLimit-Remaining', status.remaining.toString());
      c.header('X-RateLimit-Reset', new Date(status.resetAt).toISOString());
      c.header('X-RateLimit-Tier', status.tier);

      return c.json({ success: true, data: status });
    } catch (error) {
      console.error('Error in /status:', error);
      return c.json(
        { success: false, error: { message: 'Failed to get status', code: 'STATUS_ERROR' } },
        500,
      );
    }
  },
);

// ---------------------------------------------------------------------------
// DELETE /admin/reset/:identifier  (admin, guarded by adminAuth)
// ---------------------------------------------------------------------------

app.delete('/admin/reset/:identifier', async (c) => {
  try {
    const identifier = c.req.param('identifier');

    const stub = getDoStub(c.env, identifier);
    await stub.reset();

    // Also remove from the KV index.
    await c.env.RATE_LIMITS.delete(`${KV_INDEX_PREFIX}${identifier}`);

    return c.json({ success: true, message: `Rate limit reset for ${identifier}` });
  } catch (error) {
    console.error('Error in /reset:', error);
    return c.json(
      { success: false, error: { message: 'Failed to reset rate limit', code: 'RESET_ERROR' } },
      500,
    );
  }
});

// ---------------------------------------------------------------------------
// GET /configs
// ---------------------------------------------------------------------------

app.get('/configs', (c) => {
  return c.json({ success: true, data: RATE_LIMIT_CONFIGS });
});

// ---------------------------------------------------------------------------
// GET /recommend/:requestsPerHour
// ---------------------------------------------------------------------------

const requestsPerHourSchema = z.object({
  requestsPerHour: z
    .string()
    .regex(/^\d+$/)
    .transform(Number)
    .pipe(z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)),
});

app.get(
  '/recommend/:requestsPerHour',
  zValidator('param', requestsPerHourSchema, (result, c) =>
    result.success
      ? undefined
      : c.json(
          {
            success: false,
            error: { message: 'Invalid requests per hour', code: 'INVALID_INPUT' },
          },
          400,
        ),
  ),
  (c) => {
    try {
      const { requestsPerHour } = c.req.valid('param');

      const recommendedTier = getRecommendedTier(requestsPerHour);

      return c.json({
        success: true,
        data: {
          requestsPerHour,
          recommendedTier,
          config: RATE_LIMIT_CONFIGS[recommendedTier],
        },
      });
    } catch (error) {
      console.error('Error in /recommend:', error);
      return c.json(
        {
          success: false,
          error: { message: 'Failed to get recommendation', code: 'RECOMMEND_ERROR' },
        },
        500,
      );
    }
  },
);

// ---------------------------------------------------------------------------
// GET /admin/keys  (admin, guarded by adminAuth)
//
// Design note: DOs cannot be enumerated — there is no "list all DO instances"
// API. Instead, /check writes a lightweight KV index entry for an identifier
// on its first check and refreshes it at most daily. This endpoint reads that
// index one page at a time: pass the returned `cursor` as `?cursor=` until
// `list_complete` is true.
//
// Trade-off: identifiers that were directly reset without going through
// /check again do not appear in the index until their next /check.
// ---------------------------------------------------------------------------

app.get(
  '/admin/keys',
  zValidator('query', z.object({ cursor: z.string().min(1).optional() }), (result, c) =>
    result.success
      ? undefined
      : c.json(
          { success: false, error: { message: 'Invalid cursor', code: 'INVALID_CURSOR' } },
          400,
        ),
  ),
  async (c) => {
    try {
      const { cursor } = c.req.valid('query');
      const page = await c.env.RATE_LIMITS.list({
        prefix: KV_INDEX_PREFIX,
        limit: KEYS_PAGE_SIZE,
        ...(cursor !== undefined ? { cursor } : {}),
      });
      const keys = page.keys.map((key) => key.name.slice(KV_INDEX_PREFIX.length));

      return c.json({
        success: true,
        data: {
          count: keys.length,
          keys,
          list_complete: page.list_complete,
          ...(page.list_complete ? {} : { cursor: page.cursor }),
          note: 'One page of identifiers indexed by POST /check. Pass cursor as ?cursor= for the next page.',
        },
      });
    } catch (error) {
      console.error('Error in /admin/keys:', error);
      return c.json(
        { success: false, error: { message: 'Failed to list keys', code: 'LIST_ERROR' } },
        500,
      );
    }
  },
);

// ---------------------------------------------------------------------------
// Example protected route (IP-based rate limiting)
// ---------------------------------------------------------------------------

app.get(
  '/example/protected',
  async (c, next) => {
    const middleware = ipRateLimitMiddleware(c.env.RATE_LIMITER, 'free');
    return middleware(c, next);
  },
  (c) => {
    return c.json({ success: true, message: 'This endpoint is rate limited' });
  },
);

// ---------------------------------------------------------------------------
// 404 handler
// ---------------------------------------------------------------------------

app.notFound((c) => {
  return c.json(
    {
      success: false,
      error: { message: 'Endpoint not found', code: 'NOT_FOUND', path: c.req.path },
    },
    404,
  );
});

// ---------------------------------------------------------------------------
// Default export
// ---------------------------------------------------------------------------

export default app;

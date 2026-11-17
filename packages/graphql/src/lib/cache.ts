/**
 * Redis client, rate limiting and view de-duplication (Upstash REST)
 *
 * - Redis.fromEnv() for credential management
 * - Automatic JSON serialization/deserialization (no manual JSON.stringify/parse)
 * - Auto-pipelining for concurrent command batching
 * - Exponential backoff retry on network errors; the AbortSignal timeout is
 *   created once per command, so it bounds all attempts together and an
 *   aborted command is not retried
 * - Latency logging in development
 * - Graceful degradation when credentials are missing
 *
 * @see https://upstash.com/docs/redis
 */

import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';
import { logger } from './logger';

const isConfigured = !!(
  process.env['UPSTASH_REDIS_REST_URL'] && process.env['UPSTASH_REDIS_REST_TOKEN']
);
const isDev = process.env.NODE_ENV !== 'production';

if (!isConfigured) {
  logger.warn(
    'Upstash Redis not configured — rate limiting, cross-instance PubSub and view de-duplication disabled',
    {
      missingVars: ['UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN'],
    },
  );
}

/**
 * Redis client — configured with all modern options.
 * Null when credentials are absent (graceful degradation).
 */
export const redis = isConfigured
  ? Redis.fromEnv({
      automaticDeserialization: true,
      enableAutoPipelining: true,
      latencyLogging: isDev,
      enableTelemetry: false,
      retry: {
        retries: 5,
        backoff: (retryCount) => Math.exp(retryCount) * 50,
      },
      signal: () => AbortSignal.timeout(5000),
    })
  : null;

// ---------------------------------------------------------------------------
// Rate Limiting (@upstash/ratelimit sliding window)
// ---------------------------------------------------------------------------

/**
 * Longest a rate-limit check may hold a request. @upstash/ratelimit races
 * `limit()` against this timeout and lets the request pass when it fires
 * (its default is 5000 ms), so an unreachable Redis fails open in about a
 * second instead of stalling every GraphQL request for five.
 */
const RATE_LIMIT_TIMEOUT_MS = 1000;

const rateLimiters = new Map<string, Ratelimit>();

function getRateLimiter(limit: number, windowSeconds: number): Ratelimit | null {
  if (!redis) return null;

  const key = `${limit}:${windowSeconds}`;
  let limiter = rateLimiters.get(key);
  if (!limiter) {
    limiter = new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(limit, `${windowSeconds} s`),
      prefix: '@nextcalc/ratelimit',
      ephemeralCache: new Map(),
      timeout: RATE_LIMIT_TIMEOUT_MS,
    });
    rateLimiters.set(key, limiter);
  }
  return limiter;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: Date;
}

export async function rateLimit(
  identifier: string,
  limit: number,
  windowSeconds: number,
): Promise<RateLimitResult> {
  const limiter = getRateLimiter(limit, windowSeconds);
  if (!limiter) {
    return {
      allowed: true,
      remaining: limit - 1,
      resetAt: new Date(Date.now() + windowSeconds * 1000),
    };
  }

  const { success, remaining, reset, pending } = await limiter.limit(identifier);

  // Fire-and-forget analytics
  if (pending) {
    pending.catch((err: unknown) =>
      logger.error('Ratelimit analytics error', {
        error: err instanceof Error ? err.message : String(err),
      }),
    );
  }

  return { allowed: success, remaining, resetAt: new Date(reset) };
}

// ---------------------------------------------------------------------------
// Health Check
// ---------------------------------------------------------------------------

export interface RedisHealthCheck {
  status: string;
  latency?: number;
  error?: string;
}

export async function redisHealthCheck(): Promise<RedisHealthCheck> {
  if (!redis) return { status: 'unconfigured' };

  const start = Date.now();
  try {
    await redis.ping();
    return { status: 'healthy', latency: Date.now() - start };
  } catch (error) {
    return {
      status: 'unhealthy',
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}

// ---------------------------------------------------------------------------
// View de-duplication
// ---------------------------------------------------------------------------

/** How long one viewer's view of one entity is remembered: one day. */
const VIEW_DEDUPE_TTL_SECONDS = 24 * 60 * 60;

/** How long a read waits for the de-duplication SET before counting the view. */
const VIEW_DEDUPE_TIMEOUT_MS = 1000;

/**
 * Record that a viewer has seen something, once per `ttlSeconds`.
 *
 * Sets `key` with SET NX EX and returns true when this call created it (a
 * first view), false when it already existed (a repeat). Without Redis, or
 * when Redis fails or does not answer within `VIEW_DEDUPE_TIMEOUT_MS`, every
 * view counts as a first view so counting degrades to "every request"
 * instead of "never", and a Redis outage never holds a read for long.
 */
export async function markFirstView(
  key: string,
  ttlSeconds = VIEW_DEDUPE_TTL_SECONDS,
): Promise<boolean> {
  if (!redis) return true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      redis.set(key, 1, { nx: true, ex: ttlSeconds }).then((result) => result !== null),
      new Promise<true>((resolve) => {
        timer = setTimeout(() => resolve(true), VIEW_DEDUPE_TIMEOUT_MS);
      }),
    ]);
  } catch (error) {
    logger.error('View de-duplication failed, counting the view', {
      error: error instanceof Error ? error.message : String(error),
    });
    return true;
  } finally {
    clearTimeout(timer);
  }
}

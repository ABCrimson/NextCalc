/**
 * Sliding window rate limiting algorithm — pure functions only.
 *
 * All functions in this module are side-effect-free. They neither read nor
 * write to any storage. The Durable Object wraps these functions around its
 * SQLite storage to guarantee atomicity (single-threaded DO execution).
 */

// ---------------------------------------------------------------------------
// Types & configuration
// ---------------------------------------------------------------------------

/** User tier with associated rate limits. */
export type UserTier = 'free' | 'pro' | 'enterprise';

/** Rate limit configuration per tier. */
export interface RateLimitConfig {
  tier: UserTier;
  /** Requests admitted per sliding hour; `Number.MAX_SAFE_INTEGER` means unlimited. */
  requestsPerHour: number;
  /** Requests admitted per sliding minute (`BURST_WINDOW_MS`), enforced on every tier. */
  burstLimit: number;
}

/** The hourly sliding window. */
export const HOUR_MS = 60 * 60 * 1000;

/** The burst sliding window that `burstLimit` applies to. */
export const BURST_WINDOW_MS = 60 * 1000;

/** Rate limit status returned to callers. */
export interface RateLimitStatus {
  allowed: boolean;
  remaining: number;
  resetAt: number;
  limit: number;
  tier: UserTier;
  retryAfter?: number;
}

/** Default rate limit configurations by tier. */
export const RATE_LIMIT_CONFIGS: Record<UserTier, RateLimitConfig> = {
  free: {
    tier: 'free',
    requestsPerHour: 100,
    burstLimit: 20,
  },
  pro: {
    tier: 'pro',
    requestsPerHour: 1000,
    burstLimit: 50,
  },
  enterprise: {
    tier: 'enterprise',
    requestsPerHour: Number.MAX_SAFE_INTEGER,
    burstLimit: 1000,
  },
};

const UNLIMITED = Number.MAX_SAFE_INTEGER;

/**
 * The most timestamps any decision needs: the largest finite hourly limit or
 * burst limit. Admission only asks whether the newest `limit` entries fill a
 * window, so older entries beyond this cap never change a decision and are
 * not stored.
 */
export const MAX_TRACKED_REQUESTS = Math.max(
  ...Object.values(RATE_LIMIT_CONFIGS).flatMap(({ requestsPerHour, burstLimit }) =>
    requestsPerHour === UNLIMITED ? [burstLimit] : [requestsPerHour, burstLimit],
  ),
);

// ---------------------------------------------------------------------------
// Pure sliding-window evaluation
// ---------------------------------------------------------------------------

/**
 * Result produced by evaluateSlidingWindow.
 *
 * `nextRequests` is the timestamp array that the caller must persist — it has
 * already been pruned of expired entries and (when allowed) includes `now`.
 */
export interface SlidingWindowResult {
  allowed: boolean;
  nextRequests: number[];
  status: RateLimitStatus;
}

/**
 * Pure, side-effect-free sliding-window evaluation.
 *
 * Algorithm:
 *  1. Discard timestamps older than `now - windowMs`.
 *  2. Count surviving timestamps.
 *  3. Allow iff `currentCount < limit` (strict less-than, no magic margins).
 *  4. When `consuming` is true (default) and allowed, append `now` to produce
 *     `nextRequests` and subtract 1 from `remaining` to reflect the slot used.
 *     When `consuming` is false (read-only status check), `nextRequests` is
 *     equal to the pruned active list and `remaining` reflects the unmodified
 *     count — i.e. how many more requests the caller could make.
 *
 * Atomicity guarantee: this function is intentionally stateless. Callers
 * (i.e., the Durable Object) are responsible for reading storage before
 * calling and writing `nextRequests` back afterwards. Because Durable Objects
 * are single-threaded per identifier, no concurrent call can observe stale
 * state — the read–evaluate–write sequence is serialised automatically.
 *
 * @param requests   - Timestamp array read from storage (may be empty).
 * @param now        - Current unix timestamp in milliseconds.
 * @param tier       - User tier that determines the limit.
 * @param windowMs   - Sliding window size in milliseconds (default: 1 hour).
 * @param consuming  - Whether this evaluation consumes a request slot.
 *                     Pass `false` for read-only status checks (default: true).
 */
export function evaluateSlidingWindow(
  requests: number[],
  now: number,
  tier: UserTier,
  windowMs = HOUR_MS,
  consuming = true,
): SlidingWindowResult {
  const config = RATE_LIMIT_CONFIGS[tier];
  const limit = config.requestsPerHour;

  // Prune expired entries.
  const windowStart = now - windowMs;
  const active = requests.filter((ts) => ts > windowStart);

  const currentCount = active.length;
  const allowed = currentCount < limit; // strict <, no band-aid margin

  // nextRequests only appends now when we are consuming a slot.
  const nextRequests = consuming && allowed ? [...active, now] : active;

  // remaining reflects what the caller will see after this call:
  //  - consuming + allowed: slot taken, so subtract 1 from available
  //  - read-only (status): report how many slots are still available
  //  - denied: 0 remaining
  const consumed = consuming && allowed ? 1 : 0;
  const remaining = Math.max(0, limit - currentCount - consumed);

  // resetAt = when the oldest surviving request will fall outside the window.
  const oldestRequest = active[0] ?? now;
  const resetAt = oldestRequest + windowMs;

  const status: RateLimitStatus = {
    allowed,
    remaining,
    resetAt,
    limit,
    tier,
    ...(!allowed ? { retryAfter: Math.ceil((resetAt - now) / 1000) } : {}),
  };

  return { allowed, nextRequests, status };
}

/**
 * The full admission decision the Durable Object applies: the tier's hourly
 * sliding window (`evaluateSlidingWindow`) and its burst window
 * (`burstLimit` requests per `BURST_WINDOW_MS`). A request is admitted only
 * when both windows have room; a denied request consumes no slot.
 *
 * - `remaining` counts hourly slots; it is 0 on any denial and
 *   `Number.MAX_SAFE_INTEGER` for an unlimited hourly tier.
 * - `retryAfter` (denials only) is the wait until every exhausted window has
 *   room again.
 * - `nextRequests` is sorted ascending, pruned to the hour, and capped at the
 *   newest `MAX_TRACKED_REQUESTS` entries.
 *
 * @param requests  - Timestamp array read from storage (any order, may be empty).
 * @param now       - Current unix timestamp in milliseconds.
 * @param tier      - User tier that determines both limits.
 * @param consuming - Whether this evaluation consumes a slot (false for status reads).
 */
export function evaluateRateLimit(
  requests: readonly number[],
  now: number,
  tier: UserTier,
  consuming = true,
): SlidingWindowResult {
  const { requestsPerHour, burstLimit } = RATE_LIMIT_CONFIGS[tier];
  const sorted = requests.toSorted((a, b) => a - b);

  const burstActive = sorted.filter((ts) => ts > now - BURST_WINDOW_MS);
  const burstAllowed = burstActive.length < burstLimit;

  const hourly = evaluateSlidingWindow(sorted, now, tier, HOUR_MS, consuming && burstAllowed);
  const allowed = hourly.allowed && burstAllowed;
  const nextRequests = hourly.nextRequests.slice(-MAX_TRACKED_REQUESTS);

  if (allowed) {
    const remaining = requestsPerHour === UNLIMITED ? UNLIMITED : hourly.status.remaining;
    return { allowed, nextRequests, status: { ...hourly.status, remaining } };
  }

  // A window has room once all but `limit - 1` of its entries expire, i.e. when
  // the `limit`-th newest entry leaves it. The index is valid because every
  // finite limit is at most MAX_TRACKED_REQUESTS.
  const hourActive = sorted.filter((ts) => ts > now - HOUR_MS);
  const hourRetryAt =
    hourActive.length >= requestsPerHour
      ? (hourActive[hourActive.length - requestsPerHour] ?? now) + HOUR_MS
      : now;
  const burstRetryAt =
    burstActive.length >= burstLimit
      ? (burstActive[burstActive.length - burstLimit] ?? now) + BURST_WINDOW_MS
      : now;
  const retryAt = Math.max(hourRetryAt, burstRetryAt);
  return {
    allowed,
    nextRequests,
    status: {
      ...hourly.status,
      allowed,
      remaining: 0,
      retryAfter: Math.ceil((retryAt - now) / 1000),
    },
  };
}

// ---------------------------------------------------------------------------
// Tier recommendation (pure)
// ---------------------------------------------------------------------------

/**
 * Calculates the recommended tier for a user based on usage.
 *
 * @param requestsPerHour - Average requests per hour
 * @returns Recommended tier
 */
export function getRecommendedTier(requestsPerHour: number): UserTier {
  if (requestsPerHour <= RATE_LIMIT_CONFIGS.free.requestsPerHour) {
    return 'free';
  } else if (requestsPerHour <= RATE_LIMIT_CONFIGS.pro.requestsPerHour) {
    return 'pro';
  } else {
    return 'enterprise';
  }
}

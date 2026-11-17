/**
 * RateLimiterDurableObject
 *
 * A per-identifier Durable Object that stores the sliding-window request log
 * in its SQLite-backed storage. Because every Durable Object instance is
 * single-threaded, concurrent requests routed to the same instance are
 * automatically serialised — eliminating the KV read-modify-write race.
 *
 * Binding name:  RATE_LIMITER
 * Class name:    RateLimiterDurableObject  (exported from entrypoint)
 * Migration tag: v1  (new_sqlite_classes)
 *
 * Each instance is looked up via  env.RATE_LIMITER.idFromName(identifier),
 * so the instance implicitly owns data for exactly one identifier.
 *
 * Storage (KV-style API on the SQLite backend, two keys):
 *   requests  — ascending timestamps inside the last hour, at most
 *               MAX_TRACKED_REQUESTS of them, written as one value per check.
 *   indexedAt — when this identifier last asked the Worker to (re)write its
 *               KV index entry (see `indexDue`).
 * A cleanup alarm fires one hour after the newest request; once the window is
 * empty it deletes all storage, so idle identifiers cost nothing.
 */

import { DurableObject } from 'cloudflare:workers';
import {
  evaluateRateLimit,
  HOUR_MS,
  type RateLimitStatus,
  type UserTier,
} from '../utils/sliding-window.js';

// ---------------------------------------------------------------------------
// Storage keys used inside the DO's SQLite store
// ---------------------------------------------------------------------------

const REQUESTS_KEY = 'requests';
const INDEXED_AT_KEY = 'indexedAt';

/**
 * How often an active identifier asks for its KV index entry to be rewritten.
 * The entry's TTL (7 days, index.ts) outlives this, so an identifier in use
 * never drops out of the index while each one costs at most one KV write a day.
 */
export const INDEX_REFRESH_MS = 24 * 60 * 60 * 1000;

// ---------------------------------------------------------------------------
// Env type — the DO only needs its own storage; no extra bindings required.
// The Env generic is declared here so the class compiles; the actual Worker
// Env (with RATE_LIMITER, RATE_LIMITS, etc.) is only used by index.ts.
// ---------------------------------------------------------------------------

export type RateLimiterDOEnv = Record<string, never>;

/** Options of `check()`. */
export interface CheckOptions {
  /**
   * Whether the caller will write the identifier's KV index entry when `indexDue`
   * is true. Pass false for callers that never do; default true.
   */
  recordIndex?: boolean;
}

/** Result of `check()`: the status plus whether the KV index needs a write. */
export interface CheckResult extends RateLimitStatus {
  /** True when recordIndex is true and the index is unstamped (first such check of a stored lifetime) or INDEX_REFRESH_MS old; always false with recordIndex: false. */
  indexDue: boolean;
}

// ---------------------------------------------------------------------------
// Durable Object class
// ---------------------------------------------------------------------------

export class RateLimiterDurableObject extends DurableObject<RateLimiterDOEnv> {
  // -------------------------------------------------------------------------
  // check(tier, { recordIndex })
  //
  // Atomically evaluates the hourly and burst windows and records the request
  // if allowed. Returns the status and whether the caller should write the
  // identifier's KV index entry. Callers that never write the index pass
  // `recordIndex: false`: the DO then neither stamps indexedAt nor reports
  // indexDue, so a later /check still finds the index due.
  //
  // Atomicity: DOs are single-threaded. This async method runs to completion
  // before any other RPC to this instance starts, so the read–evaluate–write
  // sequence cannot interleave with a concurrent request for the same identifier.
  // -------------------------------------------------------------------------
  async check(tier: UserTier, options: CheckOptions = {}): Promise<CheckResult> {
    const { recordIndex = true } = options;
    const now = Date.now();
    const { storage } = this.ctx;

    // The request log is tier-independent: a tier change re-evaluates the same
    // timestamps against the new limit, so alternating tiers never empties the window.
    const [requests, indexedAt] = await Promise.all([
      storage.get<number[]>(REQUESTS_KEY),
      storage.get<number>(INDEXED_AT_KEY),
    ]);

    const { status, nextRequests } = evaluateRateLimit(requests ?? [], now, tier);
    const indexDue =
      recordIndex && (indexedAt === undefined || now - indexedAt >= INDEX_REFRESH_MS);

    await storage.put(
      indexDue
        ? { [REQUESTS_KEY]: nextRequests, [INDEXED_AT_KEY]: now }
        : { [REQUESTS_KEY]: nextRequests },
    );
    if ((await storage.getAlarm()) === null) {
      await storage.setAlarm(now + HOUR_MS);
    }

    return { ...status, indexDue };
  }

  // -------------------------------------------------------------------------
  // status(tier)
  //
  // Read-only view of the current rate limit state — does NOT consume a slot.
  // -------------------------------------------------------------------------
  async status(tier: UserTier): Promise<RateLimitStatus> {
    const requests = await this.ctx.storage.get<number[]>(REQUESTS_KEY);
    return evaluateRateLimit(requests ?? [], Date.now(), tier, false).status;
  }

  // -------------------------------------------------------------------------
  // alarm()
  //
  // Cleanup: prunes timestamps older than the hour. An empty window deletes
  // all storage (including indexedAt, so the next check re-indexes); otherwise
  // the alarm is re-armed for when the newest timestamp leaves the window.
  // -------------------------------------------------------------------------
  override async alarm(): Promise<void> {
    const { storage } = this.ctx;
    const now = Date.now();
    const requests = (await storage.get<number[]>(REQUESTS_KEY)) ?? [];
    const active = requests.filter((ts) => ts > now - HOUR_MS);
    const newest = active.length > 0 ? Math.max(...active) : undefined;

    if (newest === undefined) {
      await storage.deleteAll();
      return;
    }
    await storage.put(REQUESTS_KEY, active);
    await storage.setAlarm(newest + HOUR_MS);
  }

  // -------------------------------------------------------------------------
  // reset()
  //
  // Wipes all stored data and the cleanup alarm for this identifier. Used by
  // the admin reset endpoint.
  // -------------------------------------------------------------------------
  async reset(): Promise<void> {
    await this.ctx.storage.deleteAll();
    await this.ctx.storage.deleteAlarm();
  }
}

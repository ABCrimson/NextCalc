/**
 * RateLimiterDurableObject — unit tests against the real class.
 *
 * The `cloudflare:workers` base class is aliased to the stub in test/stubs/cloudflare-workers.ts
 * (the rate-limiter project of the root vitest.config.ts),
 * so the DO is constructed directly over the in-memory storage from
 * in-memory-storage.ts (KV-style get/put/deleteAll plus the alarm API).
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BURST_WINDOW_MS,
  HOUR_MS,
  MAX_TRACKED_REQUESTS,
  RATE_LIMIT_CONFIGS,
} from '../utils/sliding-window.js';
import { createInMemoryStorage } from './in-memory-storage.js';
import { INDEX_REFRESH_MS, RateLimiterDurableObject } from './rate-limiter-do.js';

function createDo(initial: Record<string, unknown> = {}) {
  const memory = createInMemoryStorage(initial);
  const ctx = { storage: memory.storage } as unknown as DurableObjectState;
  return { durableObject: new RateLimiterDurableObject(ctx, {}), ...memory };
}

/** `count` timestamps spaced `gapMs` apart, newest `gapMs` before `now`. */
function spaced(count: number, now: number, gapMs: number): number[] {
  return Array.from({ length: count }, (_, i) => now - (count - i) * gapMs);
}

afterEach(() => {
  vi.useRealTimers();
});

describe('RateLimiterDurableObject.check', () => {
  it('counts consecutive requests in one window', async () => {
    const { durableObject } = createDo();
    const first = await durableObject.check('free');
    const second = await durableObject.check('free');
    expect(first.remaining).toBe(RATE_LIMIT_CONFIGS.free.requestsPerHour - 1);
    expect(second.remaining).toBe(RATE_LIMIT_CONFIGS.free.requestsPerHour - 2);
  });

  it('keeps the request history when the tier changes (no window reset by alternating tiers)', async () => {
    const limit = RATE_LIMIT_CONFIGS.free.requestsPerHour;
    // A full free-tier window, spread over the hour, recorded while the identifier was on "pro".
    const { durableObject } = createDo({
      requests: spaced(limit, Date.now(), 30_000),
      tier: 'pro',
    });

    const status = await durableObject.check('free');

    expect(status.allowed).toBe(false);
    expect(status.remaining).toBe(0);
  });

  it('evaluates existing timestamps against the new limit after an upgrade', async () => {
    const { durableObject } = createDo({ requests: spaced(150, Date.now(), 20_000) });

    const status = await durableObject.check('pro');

    expect(status.allowed).toBe(true);
    expect(status.remaining).toBe(RATE_LIMIT_CONFIGS.pro.requestsPerHour - 151);
  });

  it('reset() clears the stored window and the cleanup alarm', async () => {
    const { durableObject, store, alarmAt } = createDo({ requests: [Date.now()] });
    await durableObject.check('free');
    await durableObject.reset();
    expect(store.size).toBe(0);
    expect(alarmAt()).toBeNull();
    const status = await durableObject.status('free');
    expect(status.remaining).toBe(RATE_LIMIT_CONFIGS.free.requestsPerHour);
  });
});

describe('RateLimiterDurableObject identifier index (workers-12)', () => {
  it('asks for an index write on the first check only', async () => {
    const { durableObject } = createDo();
    expect((await durableObject.check('free')).indexDue).toBe(true);
    expect((await durableObject.check('free')).indexDue).toBe(false);
    expect((await durableObject.check('pro')).indexDue).toBe(false);
  });

  it('does not stamp or report the index when the caller will not write it', async () => {
    const { durableObject, store } = createDo();
    const silent = await durableObject.check('free', { recordIndex: false });
    expect(silent.indexDue).toBe(false);
    expect(store.has('indexedAt')).toBe(false);
    expect((await durableObject.check('free')).indexDue).toBe(true);
  });

  it('asks again once the index entry is a day old', async () => {
    vi.useFakeTimers({ now: Date.UTC(2026, 10, 16, 12) });
    const { durableObject } = createDo();
    expect((await durableObject.check('enterprise')).indexDue).toBe(true);
    vi.advanceTimersByTime(INDEX_REFRESH_MS - 1);
    expect((await durableObject.check('enterprise')).indexDue).toBe(false);
    vi.advanceTimersByTime(1);
    expect((await durableObject.check('enterprise')).indexDue).toBe(true);
  });

  it('does not report indexDue from the read-only status()', async () => {
    const { durableObject } = createDo();
    expect(await durableObject.status('free')).not.toHaveProperty('indexDue');
  });
});

describe('RateLimiterDurableObject storage cleanup (workers-13)', () => {
  it('schedules a cleanup alarm one window after the first request', async () => {
    vi.useFakeTimers({ now: Date.UTC(2026, 10, 16, 12) });
    const { durableObject, alarmAt } = createDo();
    await durableObject.check('free');
    expect(alarmAt()).toBe(Date.now() + HOUR_MS);
  });

  it('alarm() deletes all storage once the window is empty', async () => {
    vi.useFakeTimers({ now: Date.UTC(2026, 10, 16, 12) });
    const { durableObject, store } = createDo();
    await durableObject.check('free');
    expect(store.size).toBeGreaterThan(0);

    vi.advanceTimersByTime(HOUR_MS);
    await durableObject.alarm();

    expect(store.size).toBe(0);
  });

  it('alarm() prunes expired entries and re-arms for the newest one', async () => {
    vi.useFakeTimers({ now: Date.UTC(2026, 10, 16, 12) });
    const { durableObject, store, alarmAt } = createDo();
    await durableObject.check('free');
    vi.advanceTimersByTime(30 * 60_000);
    await durableObject.check('free');
    const newest = Date.now();

    vi.advanceTimersByTime(30 * 60_000);
    await durableObject.alarm();

    expect(store.get('requests')).toEqual([newest]);
    expect(alarmAt()).toBe(newest + HOUR_MS);
  });

  it('stores at most MAX_TRACKED_REQUESTS timestamps', async () => {
    const { durableObject, store } = createDo({
      requests: spaced(MAX_TRACKED_REQUESTS + 500, Date.now(), 2_000),
    });
    await durableObject.check('enterprise');
    expect((store.get('requests') as number[]).length).toBe(MAX_TRACKED_REQUESTS);
  });
});

describe('RateLimiterDurableObject burst limit (workers-13)', () => {
  it.each([
    ['free', RATE_LIMIT_CONFIGS.free.burstLimit],
    ['pro', RATE_LIMIT_CONFIGS.pro.burstLimit],
    ['enterprise', RATE_LIMIT_CONFIGS.enterprise.burstLimit],
  ] as const)('%s admits burstLimit (%i) requests per minute, then denies', async (tier, burst) => {
    vi.useFakeTimers({ now: Date.UTC(2026, 10, 16, 12) });
    const { durableObject } = createDo();
    for (let i = 0; i < burst; i++) {
      expect((await durableObject.check(tier)).allowed).toBe(true);
    }

    const denied = await durableObject.check(tier);
    expect(denied.allowed).toBe(false);
    expect(denied.remaining).toBe(0);
    expect(denied.retryAfter).toBe(BURST_WINDOW_MS / 1000);

    vi.advanceTimersByTime(BURST_WINDOW_MS);
    expect((await durableObject.check(tier)).allowed).toBe(true);
  });

  it('retryAfter waits until a burst window holding more than the limit has room', async () => {
    vi.useFakeTimers({ now: Date.UTC(2026, 10, 16, 12) });
    const now = Date.now();
    // 50 hits in the last 30 s, recorded on "pro": more than free's burst limit of 20.
    const { durableObject } = createDo({ requests: spaced(50, now, 600), tier: 'pro' });

    const denied = await durableObject.check('free');
    expect(denied.allowed).toBe(false);

    vi.advanceTimersByTime((denied.retryAfter ?? 0) * 1000);
    expect((await durableObject.check('free')).allowed).toBe(true);
  });

  it('retryAfter waits until an hourly window holding more than the limit has room', async () => {
    vi.useFakeTimers({ now: Date.UTC(2026, 10, 16, 12) });
    const end = Date.now() - 600_000;
    // 500 hits spaced 5 s, newest 600 s ago: five times free's hourly limit of 100.
    const requests = Array.from({ length: 500 }, (_, i) => end - (499 - i) * 5_000);
    const { durableObject } = createDo({ requests, tier: 'pro' });

    const denied = await durableObject.check('free');
    expect(denied.allowed).toBe(false);

    vi.advanceTimersByTime((denied.retryAfter ?? 0) * 1000);
    expect((await durableObject.check('free')).allowed).toBe(true);
  });

  it('a burst denial does not consume a slot', async () => {
    vi.useFakeTimers({ now: Date.UTC(2026, 10, 16, 12) });
    const burst = RATE_LIMIT_CONFIGS.free.burstLimit;
    const { durableObject, store } = createDo();
    for (let i = 0; i <= burst; i++) await durableObject.check('free');
    expect((store.get('requests') as number[]).length).toBe(burst);
  });
});

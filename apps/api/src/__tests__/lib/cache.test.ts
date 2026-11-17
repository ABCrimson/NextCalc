/**
 * Cache Module Unit Tests
 *
 * Tests the Redis layer (rate limiting, health check, view de-duplication)
 * in two modes:
 * 1. "Configured" — env vars present, Redis client instantiated (mocked)
 * 2. "Unconfigured" — env vars absent, Redis client is null (graceful degradation)
 *
 * All @upstash/* modules are fully mocked so no real Redis connection is needed.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

// ---------------------------------------------------------------------------
// Mock factories — declared before vi.mock() calls
// ---------------------------------------------------------------------------

const mockSet = vi.fn();
const mockPing = vi.fn();

const mockRedisInstance = {
  set: mockSet,
  ping: mockPing,
};

const mockLimit = vi.fn();
/** Every config object passed to `new Ratelimit(...)`. */
const ratelimitConfigs = vi.hoisted((): Array<Record<string, unknown>> => []);

// ---------------------------------------------------------------------------
// Module mocks (must precede imports of the module under test)
// ---------------------------------------------------------------------------

vi.mock('@upstash/redis', () => ({
  Redis: {
    fromEnv: vi.fn(() => mockRedisInstance),
  },
}));

vi.mock('@upstash/ratelimit', () => {
  class MockRatelimit {
    limit = mockLimit;
    constructor(config: Record<string, unknown>) {
      ratelimitConfigs.push(config);
    }
    static slidingWindow = vi.fn((limit: number, window: string) => ({
      type: 'slidingWindow',
      limit,
      window,
    }));
  }
  return { Ratelimit: MockRatelimit };
});

vi.mock('../../lib/logger', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    child: vi.fn(() => ({
      debug: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    })),
  },
}));

// ---------------------------------------------------------------------------
// Suite: Redis CONFIGURED (env vars present)
// ---------------------------------------------------------------------------

describe('cache module (configured)', () => {
  // Import the module under test dynamically so env vars are set first.
  // vi.resetModules() ensures a fresh evaluation on each describe block.

  let cacheModule: typeof import('../../lib/cache');

  beforeEach(async () => {
    vi.resetModules();

    // Ensure env vars are present so isConfigured = true
    process.env['UPSTASH_REDIS_REST_URL'] = 'https://fake-redis.upstash.io';
    process.env['UPSTASH_REDIS_REST_TOKEN'] = 'fake-token';

    // Reset all mock state
    mockSet.mockReset();
    mockPing.mockReset();
    mockLimit.mockReset();
    ratelimitConfigs.length = 0;

    cacheModule = await import('../../lib/cache');
  });

  // -----------------------------------------------------------------------
  // rateLimit
  // -----------------------------------------------------------------------

  describe('rateLimit()', () => {
    it('delegates to Ratelimit.limit() when configured', async () => {
      const resetTimestamp = Date.now() + 60_000;
      mockLimit.mockResolvedValue({
        success: true,
        remaining: 9,
        reset: resetTimestamp,
        pending: Promise.resolve(),
      });

      const result = await cacheModule.rateLimit('user:123', 10, 60);

      expect(mockLimit).toHaveBeenCalledWith('user:123');
      expect(result.allowed).toBe(true);
      expect(result.remaining).toBe(9);
      expect(result.resetAt).toStrictEqual(new Date(resetTimestamp));
    });

    it('handles pending analytics errors gracefully', async () => {
      // Build the pending promise lazily inside mockImplementation
      // so the rejection is created in the same microtask as the
      // source code's .catch() handler, avoiding an unhandled rejection.
      mockLimit.mockImplementation(() => {
        const pending = Promise.reject(new Error('Analytics write failed'));
        return Promise.resolve({
          success: false,
          remaining: 0,
          reset: Date.now() + 30_000,
          pending,
        });
      });

      const result = await cacheModule.rateLimit('user:123', 10, 60);

      expect(result.allowed).toBe(false);
      expect(result.remaining).toBe(0);

      // Give the fire-and-forget catch handler time to execute
      await new Promise((r) => setTimeout(r, 10));
    });

    it('reuses cached Ratelimit instances for same limit/window', async () => {
      mockLimit.mockResolvedValue({
        success: true,
        remaining: 4,
        reset: Date.now() + 60_000,
        pending: undefined,
      });

      await cacheModule.rateLimit('user:a', 5, 30);
      await cacheModule.rateLimit('user:b', 5, 30);

      expect(mockLimit).toHaveBeenCalledTimes(2);
      expect(ratelimitConfigs).toHaveLength(1);
    });

    it('bounds the wait on an unreachable Redis to about a second (api-database-types-17)', async () => {
      mockLimit.mockResolvedValue({ success: true, remaining: 4, reset: Date.now() });

      await cacheModule.rateLimit('user:a', 5, 30);

      // @upstash/ratelimit races limit() against `timeout` and lets the
      // request pass when it fires; its default is 5000 ms per request.
      const timeout = ratelimitConfigs[0]?.['timeout'];
      expect(typeof timeout).toBe('number');
      expect(timeout).toBeGreaterThan(0);
      expect(timeout).toBeLessThanOrEqual(1000);
    });
  });

  // -----------------------------------------------------------------------
  // markFirstView
  // -----------------------------------------------------------------------

  describe('markFirstView() (api-database-types-20)', () => {
    it('sets the marker with NX and a TTL, and reports a first view', async () => {
      mockSet.mockResolvedValue('OK');

      await expect(cacheModule.markFirstView('view:worksheet:w1:u1', 3600)).resolves.toBe(true);
      expect(mockSet).toHaveBeenCalledWith('view:worksheet:w1:u1', 1, { nx: true, ex: 3600 });
    });

    it('reports a repeat when the marker already exists', async () => {
      mockSet.mockResolvedValue(null);

      await expect(cacheModule.markFirstView('view:worksheet:w1:u1', 3600)).resolves.toBe(false);
    });

    it('treats a Redis failure as a first view', async () => {
      mockSet.mockRejectedValue(new Error('timeout'));

      await expect(cacheModule.markFirstView('view:worksheet:w1:u1', 3600)).resolves.toBe(true);
    });

    it('counts the view when Redis does not answer within 1 s', async () => {
      vi.useFakeTimers();
      try {
        mockSet.mockReturnValue(new Promise(() => {}));

        const pending = cacheModule.markFirstView('view:worksheet:w1:u1', 3600);
        vi.advanceTimersByTime(1000);
        await expect(pending).resolves.toBe(true);
      } finally {
        vi.useRealTimers();
      }
    });
  });

  // -----------------------------------------------------------------------
  // redisHealthCheck
  // -----------------------------------------------------------------------

  describe('redisHealthCheck()', () => {
    it('returns healthy with latency when ping succeeds', async () => {
      mockPing.mockResolvedValue('PONG');

      const result = await cacheModule.redisHealthCheck();

      expect(result.status).toBe('healthy');
      expect(typeof result.latency).toBe('number');
      expect(result.latency).toBeGreaterThanOrEqual(0);
    });

    it('returns unhealthy with error message when ping fails', async () => {
      mockPing.mockRejectedValue(new Error('Connection timed out'));

      const result = await cacheModule.redisHealthCheck();

      expect(result.status).toBe('unhealthy');
      expect(result.error).toBe('Connection timed out');
    });

    it('returns "Unknown error" for non-Error throws', async () => {
      mockPing.mockRejectedValue('something weird');

      const result = await cacheModule.redisHealthCheck();

      expect(result.status).toBe('unhealthy');
      expect(result.error).toBe('Unknown error');
    });
  });

  // -----------------------------------------------------------------------
  // Removed query cache (api-database-types-16)
  // -----------------------------------------------------------------------

  it('exports no query cache that nothing reads (api-database-types-16)', () => {
    expect(Object.keys(cacheModule).sort()).toStrictEqual(
      ['markFirstView', 'rateLimit', 'redis', 'redisHealthCheck'].sort(),
    );
  });
});

// ---------------------------------------------------------------------------
// Suite: Redis UNCONFIGURED (env vars absent — graceful degradation)
// ---------------------------------------------------------------------------

describe('cache module (unconfigured)', () => {
  let cacheModule: typeof import('../../lib/cache');

  beforeEach(async () => {
    vi.resetModules();

    // Remove env vars so isConfigured = false
    delete process.env['UPSTASH_REDIS_REST_URL'];
    delete process.env['UPSTASH_REDIS_REST_TOKEN'];

    // Reset mocks
    mockSet.mockReset();
    mockPing.mockReset();
    mockLimit.mockReset();

    cacheModule = await import('../../lib/cache');
  });

  describe('redis', () => {
    it('is null when env vars are missing', () => {
      expect(cacheModule.redis).toBeNull();
    });
  });

  describe('rateLimit() (graceful degradation)', () => {
    it('returns allowed=true with full remaining quota', async () => {
      const result = await cacheModule.rateLimit('user:123', 10, 60);

      expect(result.allowed).toBe(true);
      expect(result.remaining).toBe(9); // limit - 1
      expect(result.resetAt).toBeInstanceOf(Date);
      expect(result.resetAt.getTime()).toBeGreaterThan(Date.now() - 1000);
      expect(mockLimit).not.toHaveBeenCalled();
    });
  });

  describe('markFirstView() (graceful degradation)', () => {
    it('reports every view as a first view without touching Redis', async () => {
      await expect(cacheModule.markFirstView('view:worksheet:w1:u1', 3600)).resolves.toBe(true);
      expect(mockSet).not.toHaveBeenCalled();
    });
  });

  describe('redisHealthCheck() (graceful degradation)', () => {
    it('returns status unconfigured', async () => {
      const result = await cacheModule.redisHealthCheck();

      expect(result).toStrictEqual({ status: 'unconfigured' });
      expect(mockPing).not.toHaveBeenCalled();
    });
  });
});

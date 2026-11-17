import { Hono } from 'hono';
import { describe, expect, it, vi } from 'vitest';
import type { RateLimiterDurableObject } from '../durable-objects/rate-limiter-do.js';
import type { RateLimitStatus, UserTier } from '../utils/sliding-window.js';
import { ipRateLimitMiddleware } from './ratelimit.js';

function createNamespace() {
  const status: RateLimitStatus = {
    allowed: true,
    limit: 100,
    remaining: 99,
    resetAt: Date.now() + 60_000,
    tier: 'free',
  };
  const idFromName = vi.fn((name: string) => ({ name }));
  const check = vi.fn(async (_tier: UserTier, _options?: { recordIndex?: boolean }) => status);
  const namespace = {
    idFromName,
    get: vi.fn(() => ({ check })),
  } as unknown as DurableObjectNamespace<RateLimiterDurableObject>;
  return { namespace, idFromName, check };
}

function createApp(namespace: DurableObjectNamespace<RateLimiterDurableObject>) {
  const app = new Hono();
  app.use('*', ipRateLimitMiddleware(namespace));
  app.get('/', (c) => c.text('ok'));
  return app;
}

describe('ipRateLimitMiddleware', () => {
  it('keys the bucket on CF-Connecting-IP', async () => {
    const { namespace, idFromName } = createNamespace();
    const res = await createApp(namespace).request('/', {
      headers: { 'CF-Connecting-IP': '203.0.113.7', 'X-Forwarded-For': '198.51.100.1' },
    });

    expect(res.status).toBe(200);
    expect(idFromName).toHaveBeenCalledExactlyOnceWith('203.0.113.7');
  });

  it('rejects a request that carries only a client-supplied X-Forwarded-For', async () => {
    const { namespace, idFromName } = createNamespace();
    const res = await createApp(namespace).request('/', {
      headers: { 'X-Forwarded-For': '198.51.100.1' },
    });

    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({
      success: false,
      error: { code: 'IDENTIFICATION_ERROR' },
    });
    expect(idFromName).not.toHaveBeenCalled();
  });

  it('rejects a request with no client IP instead of sharing an "unknown" bucket', async () => {
    const { namespace, idFromName } = createNamespace();
    const res = await createApp(namespace).request('/');

    expect(res.status).toBe(400);
    expect(idFromName).not.toHaveBeenCalled();
  });

  it('checks without recording the KV index, which only /check writes', async () => {
    const { namespace, check } = createNamespace();
    await createApp(namespace).request('/', { headers: { 'CF-Connecting-IP': '203.0.113.7' } });

    expect(check).toHaveBeenCalledExactlyOnceWith('free', { recordIndex: false });
  });
});

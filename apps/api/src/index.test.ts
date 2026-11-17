/**
 * HTTP-level tests for the Next.js handler: a throttled request must come back
 * as 429 with Retry-After (api-database-types-09), not as the 500 Apollo
 * gives a context-function error that carries no `extensions.http`; and the
 * rate-limit bucket comes from the platform-set client IP, never from the
 * client-controlled X-Forwarded-For (api-database-types-31).
 */

import { describe, expect, it, vi } from 'vitest';

const rateLimit = vi.fn();

vi.mock('./lib/cache', () => ({
  redis: null,
  rateLimit: (...args: unknown[]) => rateLimit(...args),
  markFirstView: vi.fn().mockResolvedValue(true),
  redisHealthCheck: vi.fn().mockResolvedValue({ status: 'healthy', latency: 1 }),
}));

const findUnique = vi.fn();

vi.mock('@nextcalc/database', () => ({
  prisma: { user: { findUnique: (...args: unknown[]) => findUnique(...args) } },
}));

vi.mock('./lib/logger', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { createHandler } from './index';

const post = () =>
  new Request('http://localhost/api/graphql', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.7' },
    body: JSON.stringify({ query: '{ __typename }' }),
  });

describe('rate-limited requests (api-database-types-09)', () => {
  it('answers 429 with Retry-After and the RATE_LIMIT_EXCEEDED code', async () => {
    rateLimit.mockResolvedValue({
      allowed: false,
      remaining: 0,
      resetAt: new Date(Date.now() + 30_000),
    });
    const { POST } = createHandler({ auth: async () => null });

    const response = await POST(post(), { params: Promise.resolve({}) });

    expect(response.status).toBe(429);
    const retryAfter = Number(response.headers.get('retry-after'));
    expect(retryAfter).toBeGreaterThan(0);
    expect(retryAfter).toBeLessThanOrEqual(30);
    const body = (await response.json()) as {
      errors: Array<{ message: string; extensions: Record<string, unknown> }>;
    };
    expect(body.errors[0]?.extensions['code']).toBe('RATE_LIMIT_EXCEEDED');
    expect(body.errors[0]?.extensions['retryAfter']).toBe(retryAfter);
    // Transport metadata stays out of the client-visible extensions.
    expect(body.errors[0]?.extensions).not.toHaveProperty('http');
    expect(body.errors[0]?.extensions).not.toHaveProperty('statusCode');
  });

  it('answers 200 when the request is within the limit', async () => {
    rateLimit.mockResolvedValue({ allowed: true, remaining: 10, resetAt: new Date() });
    const { POST } = createHandler({ auth: async () => null });

    const response = await POST(post(), { params: Promise.resolve({}) });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: { __typename: 'Query' } });
  });
});

describe('rate-limit identity (api-database-types-31)', () => {
  const request = (headers: Record<string, string>) =>
    new Request('http://localhost/api/graphql', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify({ query: '{ __typename }' }),
    });
  const allow = () =>
    rateLimit.mockResolvedValue({ allowed: true, remaining: 10, resetAt: new Date() });

  it('keys anonymous callers by X-Real-IP, so a rotated X-Forwarded-For gets no fresh bucket', async () => {
    rateLimit.mockReset();
    allow();
    const { POST } = createHandler({ auth: async () => null });
    const ctx = { params: Promise.resolve({}) };

    for (const forwarded of ['1.1.1.1', '2.2.2.2, 198.51.100.9']) {
      await POST(request({ 'x-real-ip': '198.51.100.9', 'x-forwarded-for': forwarded }), ctx);
    }

    expect(rateLimit.mock.calls.map((call) => call[0])).toEqual([
      'anon:198.51.100.9',
      'anon:198.51.100.9',
    ]);
  });

  it('keys signed-in callers by user id in their own namespace', async () => {
    rateLimit.mockReset();
    allow();
    findUnique.mockResolvedValue({ id: 'clh4k2x3w0003qzrmuser0001', role: 'USER' });
    const { POST } = createHandler({
      auth: async () => ({ user: { id: 'clh4k2x3w0003qzrmuser0001' }, expires: '' }),
    });

    await POST(request({ 'x-real-ip': '198.51.100.9' }), { params: Promise.resolve({}) });

    expect(rateLimit.mock.calls[0]?.[0]).toBe('user:clh4k2x3w0003qzrmuser0001');
  });
});

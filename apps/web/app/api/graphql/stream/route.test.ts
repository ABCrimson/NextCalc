import { beforeEach, describe, expect, it, vi } from 'vitest';

const { authMock, rateLimitMock } = vi.hoisted(() => ({
  authMock: vi.fn(),
  rateLimitMock: vi.fn(),
}));

vi.mock('@/auth', () => ({ auth: authMock }));

vi.mock('@nextcalc/database', () => ({
  prisma: { user: { findUnique: vi.fn(async () => null) } },
}));

vi.mock('@nextcalc/graphql/server', async () => {
  // graphql-sse runs outside Vite and loads graphql's production build; Vite's
  // `development` condition would load the separate __dev__ build, whose schema
  // graphql-sse rejects as "from another module or realm". Node's own require
  // resolves the same module graphql-sse uses.
  const { createRequire } = await import('node:module');
  const { GraphQLObjectType, GraphQLSchema, GraphQLString } = createRequire(import.meta.url)(
    'graphql',
  ) as typeof import('graphql');
  interface TestContext {
    req: { headers: Record<string, string | string[] | undefined>; ip?: string };
  }
  const schema = new GraphQLSchema({
    query: new GraphQLObjectType<unknown, TestContext>({
      name: 'Query',
      fields: {
        userAgent: {
          type: GraphQLString,
          resolve: (_root, _args, ctx) => ctx.req.headers['user-agent'] ?? null,
        },
        ip: {
          type: GraphQLString,
          resolve: (_root, _args, ctx) => ctx.req.ip ?? null,
        },
      },
    }),
  });
  class RateLimitError extends Error {
    extensions = { code: 'RATE_LIMIT_EXCEEDED' };
  }
  return {
    schema,
    createDataLoaders: () => ({}),
    rateLimit: rateLimitMock,
    RateLimitError,
  };
});

const { POST } = await import('./route');

function streamRequest(headers: Record<string, string>): Request {
  return new Request('http://localhost/api/graphql/stream', {
    method: 'POST',
    headers: {
      accept: 'text/event-stream',
      'content-type': 'application/json',
      ...headers,
    },
    body: JSON.stringify({ query: '{ userAgent ip }' }),
  });
}

/** Reads the first `next` event payload from a graphql-sse distinct-connection stream. */
async function firstResult(response: Response): Promise<unknown> {
  const text = await response.text();
  const line = text.split('\n').find((l) => l.startsWith('data: ') && l.includes('"data"'));
  if (!line) throw new Error(`no next event in stream: ${response.status} ${text}`);
  return JSON.parse(line.slice('data: '.length));
}

describe('/api/graphql/stream', () => {
  beforeEach(() => {
    authMock.mockReset();
    authMock.mockResolvedValue(null);
    rateLimitMock.mockReset();
    rateLimitMock.mockResolvedValue({ allowed: true, resetAt: new Date(Date.now() + 60_000) });
  });

  it('keys anonymous rate limiting on the first x-forwarded-for hop, not the whole header', async () => {
    const response = await POST(
      streamRequest({ 'x-forwarded-for': '203.0.113.7, 10.0.0.1, 10.0.0.2' }),
    );
    await response.text();

    expect(rateLimitMock).toHaveBeenCalledWith('203.0.113.7', 50, 60);
  });

  it('falls back to x-real-ip when x-forwarded-for is absent', async () => {
    const response = await POST(streamRequest({ 'x-real-ip': '198.51.100.4' }));
    await response.text();

    expect(rateLimitMock).toHaveBeenCalledWith('198.51.100.4', 50, 60);
  });

  it('keys authenticated rate limiting on the user id with the higher limit', async () => {
    authMock.mockResolvedValue({ user: { id: 'user-1' }, expires: '2099-01-01T00:00:00.000Z' });
    const response = await POST(streamRequest({ 'x-forwarded-for': '203.0.113.7' }));
    await response.text();

    expect(rateLimitMock).toHaveBeenCalledWith('user-1', 200, 60);
  });

  it('resolves the session once per request', async () => {
    const response = await POST(streamRequest({ 'x-forwarded-for': '203.0.113.7' }));
    await response.text();

    expect(authMock).toHaveBeenCalledTimes(1);
  });

  it('passes the incoming request headers and client IP into the GraphQL context', async () => {
    const response = await POST(
      streamRequest({ 'user-agent': 'vitest-agent', 'x-forwarded-for': '203.0.113.7, 10.0.0.1' }),
    );

    expect(await firstResult(response)).toEqual({
      data: { userAgent: 'vitest-agent', ip: '203.0.113.7' },
    });
  });
});

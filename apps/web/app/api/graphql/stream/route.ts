/**
 * GraphQL SSE Subscription Endpoint
 *
 * Uses graphql-sse to serve GraphQL subscriptions over Server-Sent Events.
 * This works on Vercel (serverless) unlike WebSocket-based subscriptions.
 *
 * Endpoint: /api/graphql/stream
 *
 * @see https://github.com/enisdenjo/graphql-sse
 */

import type { GraphQLContext } from '@nextcalc/api/server';
import { createDataLoaders, RateLimitError, rateLimit, schema } from '@nextcalc/api/server';
import { createHandler } from 'graphql-sse/lib/use/fetch';
import type { Session } from 'next-auth';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';

/**
 * Session resolved once per incoming request by the route handler and read
 * back by the graphql-sse context factory, which receives the same `Request`
 * as `req.raw`.
 */
const requestSessions = new WeakMap<Request, Session | null>();

/**
 * Client IP for rate limiting: the first hop of `x-forwarded-for` (the
 * original client; later hops are proxies), else `x-real-ip`.
 */
function clientIp(req: Request): string | undefined {
  const firstHop = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return firstHop || req.headers.get('x-real-ip')?.trim() || undefined;
}

/**
 * graphql-sse handler for SSE-based subscriptions.
 *
 * The context function builds a GraphQLContext for each operation with the
 * same fields the Apollo Server route handler fills: the signed-in user, the
 * incoming request's headers and the client IP.
 * graphql-sse passes this as `contextValue` to GraphQL execution.
 */
const handler = createHandler({
  schema,
  context: async (req) => {
    const session = requestSessions.has(req.raw) ? requestSessions.get(req.raw) : await auth();

    let user: GraphQLContext['user'] = null;
    if (session?.user?.id) {
      user = await prisma.user.findUnique({
        where: { id: session.user.id },
        select: {
          id: true,
          email: true,
          emailVerified: true,
          name: true,
          image: true,
          bio: true,
          role: true,
          tokenVersion: true,
          createdAt: true,
          updatedAt: true,
        },
      });
    }

    const ip = clientIp(req.raw);
    return {
      user,
      prisma,
      loaders: createDataLoaders(prisma),
      req: {
        headers: Object.fromEntries(req.raw.headers),
        ...(ip ? { ip } : {}),
      },
    } satisfies GraphQLContext;
  },
});

/**
 * Rate limiting for SSE endpoint.
 * 200 req/min authenticated, 50 req/min anonymous.
 * Lower than the main GraphQL endpoint since subscriptions are long-lived.
 * Fails open if Redis is unavailable.
 */
async function enforceRateLimit(req: Request, session: Session | null): Promise<Response | null> {
  const identifier = session?.user?.id || clientIp(req) || 'anonymous';
  const limit = session?.user?.id ? 200 : 50;
  const window = 60;

  try {
    const result = await rateLimit(identifier, limit, window);

    if (!result.allowed) {
      const retryAfter = Math.ceil((result.resetAt.getTime() - Date.now()) / 1000);
      return new Response(
        JSON.stringify({
          errors: [
            {
              message: `Rate limit exceeded. Try again in ${retryAfter} seconds.`,
              extensions: {
                code: 'RATE_LIMIT_EXCEEDED',
                retryAfter,
              },
            },
          ],
        }),
        {
          status: 429,
          headers: {
            'Content-Type': 'application/json',
            'Retry-After': String(retryAfter),
          },
        },
      );
    }
  } catch (error) {
    if (error instanceof RateLimitError) {
      return new Response(
        JSON.stringify({
          errors: [{ message: error.message, extensions: error.extensions }],
        }),
        { status: 429, headers: { 'Content-Type': 'application/json' } },
      );
    }
    // Redis down — fail open
    console.error('SSE rate limit check failed:', error);
  }

  return null;
}

async function handle(req: Request): Promise<Response> {
  try {
    const session = await auth();
    requestSessions.set(req, session);

    const rateLimitResponse = await enforceRateLimit(req, session);
    if (rateLimitResponse) return rateLimitResponse;

    return await handler(req);
  } catch (err) {
    console.error('GraphQL SSE error:', err);
    return new Response(null, { status: 500 });
  }
}

export const GET = handle;
export const POST = handle;

export const dynamic = 'force-dynamic';

import { beforeEach, describe, expect, it, vi } from 'vitest';

const { auth, captured, io, order } = vi.hoisted(() => {
  const order: string[] = [];
  const captured: { factory?: () => Promise<unknown> } = {};
  return {
    auth: vi.fn(async () => {
      order.push('auth');
      return null;
    }),
    captured,
    io: vi.fn(async () => {
      order.push(await Promise.resolve('io')); // one microtask late: a dropped await shows
    }),
    order,
  };
});

vi.mock('next/cache', () => ({ io }));
vi.mock('@/auth', () => ({ auth }));
vi.mock('./session-user', () => ({ loadSessionUser: vi.fn() }));
vi.mock('@nextcalc/database', () => ({ prisma: {} }));
vi.mock('@nextcalc/graphql/server', () => ({ createDataLoaders: vi.fn(), schema: {} }));
vi.mock('@apollo/client/link/schema', () => ({ SchemaLink: class {} }));
vi.mock('@apollo/client-integration-nextjs', () => ({
  ApolloClient: class {},
  InMemoryCache: class {},
  // Keeps the per-request client factory, so the test can run it.
  registerApolloClient: (factory: () => Promise<unknown>) => {
    captured.factory = factory;
    return { getClient: vi.fn(), query: vi.fn(), PreloadQuery: vi.fn() };
  },
}));

import './rsc-client';

beforeEach(() => {
  order.length = 0;
});

describe('RSC Apollo client', () => {
  it('awaits io() in the client factory before the session read', async () => {
    const { factory } = captured;
    if (factory === undefined) throw new Error('rsc-client did not call registerApolloClient');
    await factory();
    expect(order.slice(0, 2)).toEqual(['io', 'auth']);
  });
});

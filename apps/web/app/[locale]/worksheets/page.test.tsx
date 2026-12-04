import { beforeEach, describe, expect, it, vi } from 'vitest';

const { auth, io, order } = vi.hoisted(() => {
  const order: string[] = [];
  return {
    auth: vi.fn(async () => {
      order.push('auth');
      return null;
    }),
    io: vi.fn(async () => {
      order.push(await Promise.resolve('io')); // one microtask late: a dropped await shows
    }),
    order,
  };
});

vi.mock('next/cache', () => ({ io }));
vi.mock('@/auth', () => ({ auth }));
vi.mock('@/lib/worksheets/list-worksheets', () => ({ listWorksheets: vi.fn() }));
vi.mock('./worksheets-page-client', () => ({ WorksheetsPageClient: () => null }));

import WorksheetsPage from './page';

beforeEach(() => {
  order.length = 0;
});

describe('worksheets page', () => {
  it('awaits io() before the session read', async () => {
    await WorksheetsPage();
    expect(order.slice(0, 2)).toEqual(['io', 'auth']);
  });
});

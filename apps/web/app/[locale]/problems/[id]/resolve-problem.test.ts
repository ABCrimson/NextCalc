import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getProblemById, getProblemBySlug, io, order } = vi.hoisted(() => {
  const order: string[] = [];
  return {
    getProblemById: vi.fn(async () => null),
    getProblemBySlug: vi.fn(async () => {
      order.push('ProblemManager');
      return null;
    }),
    io: vi.fn(async () => {
      order.push(await Promise.resolve('io')); // one microtask late: a dropped await shows
    }),
    order,
  };
});

vi.mock('next/cache', () => ({ io }));
vi.mock('@/lib/cms/problem-manager', () => ({
  ProblemManager: { getProblemById, getProblemBySlug },
}));

import { resolveProblem } from './resolve-problem';

beforeEach(() => {
  order.length = 0;
});

describe('resolveProblem', () => {
  it('awaits io() before the problem row read', async () => {
    // No database row and no bank problem has this id, so the result is null.
    await expect(resolveProblem('no-such-problem')).resolves.toBeNull();
    expect(order.slice(0, 2)).toEqual(['io', 'ProblemManager']);
  });
});

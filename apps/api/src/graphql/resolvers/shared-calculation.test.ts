/**
 * Short-code generation (api-database-types-44): unbiased characters and an
 * insert-and-retry on unique violations instead of check-then-insert.
 */

import type { PrismaClient } from '@nextcalc/database';
import { describe, expect, it, vi } from 'vitest';
import type { GraphQLContext } from '../../lib/context';
import { sharedCalculationResolvers } from './shared-calculation';

const p2002 = () => Object.assign(new Error('Unique constraint failed'), { code: 'P2002' });

function setup(failures: number, otherError?: Error) {
  let calls = 0;
  const create = vi.fn(async ({ data }: { data: { shortCode: string } }) => {
    calls++;
    if (otherError) throw otherError;
    if (calls <= failures) throw p2002();
    return { id: 's1', shortCode: data.shortCode };
  });
  const findUnique = vi.fn();
  const prisma = { sharedCalculation: { create, findUnique } } as unknown as PrismaClient;
  const context = { user: null, prisma, req: { headers: {} } } as unknown as GraphQLContext;
  return { context, create, findUnique };
}

const share = (context: GraphQLContext) =>
  sharedCalculationResolvers.Mutation.shareCalculation(
    null,
    { latex: 'x^2', expression: 'x^2' },
    context,
  );

describe('Mutation.shareCalculation short codes', () => {
  it('inserts directly without a prior lookup and yields an 8-character alphanumeric code', async () => {
    const { context, create, findUnique } = setup(0);
    await share(context);
    expect(findUnique).not.toHaveBeenCalled();
    const code = create.mock.calls[0]?.[0].data.shortCode as string;
    expect(code).toMatch(/^[A-Za-z0-9]{8}$/);
  });

  it('retries with a fresh code when the insert hits a unique violation', async () => {
    const { context, create } = setup(2);
    await share(context);
    expect(create).toHaveBeenCalledTimes(3);
  });

  it('gives up with a ValidationError after repeated collisions', async () => {
    const { context, create } = setup(100);
    await expect(share(context)).rejects.toThrow(/unique share code/);
    expect(create).toHaveBeenCalledTimes(5);
  });

  it('rethrows non-unique errors without retrying', async () => {
    const { context, create } = setup(0, new Error('db down'));
    await expect(share(context)).rejects.toThrow('db down');
    expect(create).toHaveBeenCalledTimes(1);
  });
});

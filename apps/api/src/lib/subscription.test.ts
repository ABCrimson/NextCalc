/**
 * Per-entity channels and iterator teardown (api-database-types-06).
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockRedis = vi.hoisted(() => ({
  xadd: vi.fn(),
  xrange: vi.fn(),
  xrevrange: vi.fn(),
  expire: vi.fn(),
}));

vi.mock('./cache', () => ({ redis: mockRedis }));

vi.mock('./logger', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { logger } from './logger';
import { publishUserWorksheetsChanged, publishWorksheetUpdate, pubsub } from './subscription';

beforeEach(() => {
  mockRedis.xadd.mockResolvedValue('1700000000000-0');
  mockRedis.xrange.mockResolvedValue({});
  mockRedis.xrevrange.mockResolvedValue({});
  mockRedis.expire.mockResolvedValue(1);
});

describe('per-entity channels', () => {
  it('publishes a worksheet update on that worksheet’s stream and refreshes its TTL', async () => {
    await publishWorksheetUpdate('ws1', { id: 'ws1' });

    expect(mockRedis.xadd).toHaveBeenCalledWith(
      '@nextcalc/pubsub:WORKSHEET_UPDATED:ws1',
      '*',
      expect.objectContaining({ payload: { worksheetUpdated: { id: 'ws1' }, worksheetId: 'ws1' } }),
      expect.objectContaining({ trim: expect.any(Object) }),
    );
    expect(mockRedis.expire).toHaveBeenCalledWith('@nextcalc/pubsub:WORKSHEET_UPDATED:ws1', 3600);
    expect(logger.error).not.toHaveBeenCalled();
  });

  it('delivers only the subscribed entity’s events to a local iterator', async () => {
    const iterator = pubsub.asyncIterableIterator<{ userId: string }>(
      'USER_WORKSHEETS_CHANGED:user1',
    );
    const next = iterator.next();

    await publishUserWorksheetsChanged('user2', []);
    await publishUserWorksheetsChanged('user1', []);

    expect((await next).value).toEqual({ userWorksheetsChanged: [], userId: 'user1' });
    await iterator.return?.();
  });
});

describe('iterator teardown', () => {
  it('tolerates return() being called more than once', async () => {
    const iterator = pubsub.asyncIterableIterator('WORKSHEET_UPDATED:ws1');
    await iterator.return?.();
    await expect(iterator.return?.()).resolves.toEqual({ value: undefined, done: true });
  });
});

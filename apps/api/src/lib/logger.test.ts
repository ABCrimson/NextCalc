/**
 * Logger entry shape (api-database-types-41): caller metadata cannot overwrite
 * the reserved entry fields.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { logger } from './logger';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('logger reserved fields', () => {
  it('keeps the log message when meta carries a message key', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    logger.error('database failed', { message: 'inner error text', level: 'debug' });
    const entry = JSON.parse(spy.mock.calls[0]?.[0] as string) as Record<string, unknown>;
    expect(entry['message']).toBe('database failed');
    expect(entry['level']).toBe('error');
  });

  it('keeps ordinary meta keys', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    logger.child({ module: 'm' }).error('x', { userId: 'u1' });
    const entry = JSON.parse(spy.mock.calls[0]?.[0] as string) as Record<string, unknown>;
    expect(entry).toMatchObject({ module: 'm', userId: 'u1', message: 'x' });
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  captureError,
  captureMessage,
  configureErrorTracking,
  createSentryErrorTracking,
} from './error-tracking';

function makeSentry() {
  return {
    captureException: vi.fn(),
    captureMessage: vi.fn(),
    setUser: vi.fn(),
    addBreadcrumb: vi.fn(),
  };
}

describe('createSentryErrorTracking', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('forwards level, tags, user and extra context on captureMessage', async () => {
    const sentry = makeSentry();
    configureErrorTracking(createSentryErrorTracking(sentry));

    await captureMessage('quota exceeded', {
      level: 'warning',
      tags: { area: 'billing' },
      userId: 'u1',
      component: 'Quota',
      digest: 'd123',
      metadata: { limit: 5 },
    });

    expect(sentry.captureMessage).toHaveBeenCalledWith('quota exceeded', {
      level: 'warning',
      tags: { area: 'billing' },
      user: { id: 'u1' },
      extra: { component: 'Quota', digest: 'd123', limit: 5 },
    });
  });

  it('defaults captureMessage to level error without context', async () => {
    const sentry = makeSentry();
    configureErrorTracking(createSentryErrorTracking(sentry));
    await captureMessage('boom');
    expect(sentry.captureMessage).toHaveBeenCalledWith('boom', {
      level: 'error',
      extra: {},
    });
  });

  it('forwards captureError context to captureException', async () => {
    const sentry = makeSentry();
    configureErrorTracking(createSentryErrorTracking(sentry));
    const err = new Error('x');
    await captureError(err, { level: 'fatal', tags: { a: 'b' } });
    expect(sentry.captureException).toHaveBeenCalledWith(err, {
      level: 'fatal',
      tags: { a: 'b' },
      extra: {},
    });
  });

  it('normalises non-Error throws before capture', async () => {
    const sentry = makeSentry();
    configureErrorTracking(createSentryErrorTracking(sentry));
    await captureError('string failure' as unknown as Error);
    const [captured] = sentry.captureException.mock.calls[0] ?? [];
    expect(Error.isError(captured)).toBe(true);
    expect((captured as Error).message).toBe('string failure');
  });
});

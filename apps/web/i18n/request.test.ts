import { describe, expect, it, vi } from 'vitest';

// In Vitest next-intl/server resolves to its react-client build, whose getRequestConfig
// returns a function that throws; the react-server build returns its argument, as here.
vi.mock('next-intl/server', () => ({ getRequestConfig: <T>(create: T) => create }));

import requestConfig from './request';

describe('i18n request config', () => {
  it('returns the locale and the fixed zone, and no now', async () => {
    const result = await requestConfig({ requestLocale: Promise.resolve('de') });
    expect(result.locale).toBe('de');
    expect(result.timeZone).toBe('UTC');
    expect(result).not.toHaveProperty('now');
  });
});

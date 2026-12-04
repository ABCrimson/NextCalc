import { notFound } from 'next/navigation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { rootLocale } = vi.hoisted(() => ({ rootLocale: vi.fn<() => Promise<string>>() }));

// In Vitest next-intl/server resolves to its react-client build, whose getRequestConfig
// returns a function that throws; the react-server build returns its argument, as here.
vi.mock('next-intl/server', () => ({ getRequestConfig: <T>(create: T) => create }));
// The real next/root-params is a placeholder that throws at import; Next's compiler replaces it.
vi.mock('next/root-params', () => ({ locale: rootLocale }));

import requestConfig from './request';

describe('i18n request config', () => {
  beforeEach(() => {
    rootLocale.mockReset();
    // test/setup.ts mocks notFound as a no-op; the real one throws, which the 404 case needs.
    vi.mocked(notFound).mockImplementation(() => {
      throw new Error('NEXT_HTTP_ERROR_FALLBACK;404');
    });
  });

  it('uses an explicit locale over the root parameter', async () => {
    rootLocale.mockResolvedValue('de');
    const result = await requestConfig({ locale: 'fr', requestLocale: Promise.resolve(undefined) });
    expect(result.locale).toBe('fr');
    expect(result.timeZone).toBe('UTC');
    expect(result).not.toHaveProperty('now');
    expect(rootLocale).not.toHaveBeenCalled();
  });

  it('reads the [locale] root parameter when no locale is passed', async () => {
    rootLocale.mockResolvedValue('ja');
    const result = await requestConfig({ requestLocale: Promise.resolve(undefined) });
    expect(result.locale).toBe('ja');
    expect(result.timeZone).toBe('UTC');
    expect(result).not.toHaveProperty('now');
  });

  it('answers an unknown root parameter with notFound()', async () => {
    rootLocale.mockResolvedValue('xx');
    await expect(
      Promise.resolve(requestConfig({ requestLocale: Promise.resolve(undefined) })),
    ).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404');
  });
});

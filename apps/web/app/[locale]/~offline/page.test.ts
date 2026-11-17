import { describe, expect, it, vi } from 'vitest';

vi.mock('next-intl/server', () => ({
  getLocale: async () => 'en',
  getTranslations: async () => (key: string) => key,
}));
vi.mock('@/i18n/navigation', () => ({ getPathname: ({ href }: { href: string }) => href }));
vi.mock('../offline-cached-pages', () => ({ OfflinePages: () => null }));

import { generateMetadata } from './page';

describe('offline fallback metadata', () => {
  it('keeps the service-worker fallback out of search indexes', async () => {
    const metadata = await generateMetadata();
    expect(metadata.title).toBe('title');
    expect(metadata.robots).toEqual({ index: false, follow: false });
  });
});

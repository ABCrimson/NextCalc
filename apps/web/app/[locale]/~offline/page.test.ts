import { describe, expect, it, vi } from 'vitest';

vi.mock('next-intl/server', () => ({
  getLocale: async () => 'en',
  getTranslations: async () => (key: string) => key,
}));
vi.mock('@/i18n/navigation', () => ({ getPathname: ({ href }: { href: string }) => href }));
vi.mock('../offline-cached-pages', () => ({ OfflinePages: vi.fn(() => null) }));

import { render } from '@testing-library/react';
import { OfflinePages } from '../offline-cached-pages';
import OfflinePage, { generateMetadata } from './page';

describe('offline fallback candidates', () => {
  it('offers the seven cached-page links in order, named by their nav message key', async () => {
    vi.mocked(OfflinePages).mockClear();
    render(await OfflinePage());
    const props = vi.mocked(OfflinePages).mock.calls[0]?.[0];
    expect(props?.pages).toEqual([
      { name: 'calculator', href: '/' },
      { name: 'plot', href: '/plot' },
      { name: 'matrix', href: '/matrix' },
      { name: 'solver', href: '/solver' },
      { name: 'units', href: '/units' },
      { name: 'stats', href: '/stats' },
      { name: 'symbolic', href: '/symbolic' },
    ]);
  });
});

describe('offline fallback metadata', () => {
  it('keeps the service-worker fallback out of search indexes', async () => {
    const metadata = await generateMetadata();
    expect(metadata.title).toBe('title');
    expect(metadata.robots).toEqual({ index: false, follow: false });
  });
});

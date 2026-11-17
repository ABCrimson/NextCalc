import { describe, expect, it, vi } from 'vitest';

vi.mock('next-intl/server', () => ({
  getTranslations:
    async ({ namespace }: { namespace: string }) =>
    (key: string) =>
      `${namespace}.${key}`,
}));

import SettingsLayout, { generateMetadata } from './layout';

describe('settings layout metadata', () => {
  it('localizes the title and keeps the page out of search indexes', async () => {
    const meta = await generateMetadata({ params: Promise.resolve({ locale: 'fr' }) });
    expect(meta.title).toBe('settings.title');
    expect(meta.robots).toEqual({ index: false, follow: false });
  });

  it('passes its children through', () => {
    expect(SettingsLayout({ children: 'child' })).toBe('child');
  });
});

import { describe, expect, it, vi } from 'vitest';

// A plain function: the suite's mockReset would wipe a vi.fn implementation.
vi.mock('next-intl/server', () => ({
  getTranslations: async (arg: string | { locale?: string; namespace: string }) => {
    const namespace = typeof arg === 'string' ? arg : arg.namespace;
    const locale = typeof arg === 'string' ? 'en' : (arg.locale ?? 'en');
    return (key: string) => `${locale}:${namespace}.${key}`;
  },
}));
vi.mock('@/components/calculator/stats-panel', () => ({ StatsPanel: () => null }));

import StatsPage, { generateMetadata } from './page';

describe('stats page', () => {
  it('returns a bare, translated title so the root template adds the brand once', async () => {
    const metadata = await generateMetadata({ params: Promise.resolve({ locale: 'fr' }) });
    expect(metadata.title).toBe('fr:stats.title');
    expect(metadata.description).toBe('fr:stats.description');
  });

  it('does not nest a second <main> inside the layout landmark', async () => {
    const element = await StatsPage();
    expect(element.type).not.toBe('main');
  });
});

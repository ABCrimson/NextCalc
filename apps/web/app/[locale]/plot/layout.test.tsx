import { describe, expect, it, vi } from 'vitest';

vi.mock('next-intl/server', () => ({
  getTranslations:
    async ({ namespace }: { namespace: string }) =>
    (key: string) =>
      `${namespace}.${key}`,
}));

import PlotLayout, { generateMetadata } from './layout';

describe('plot layout metadata', () => {
  it('localizes the title and description', async () => {
    const meta = await generateMetadata({ params: Promise.resolve({ locale: 'fr' }) });
    expect(meta.title).toBe('plots.title');
    expect(meta.description).toBe('plots.description');
  });

  it('passes its children through', () => {
    expect(PlotLayout({ children: 'child' })).toBe('child');
  });
});

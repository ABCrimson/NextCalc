import { describe, expect, it, vi } from 'vitest';

vi.mock('next-intl/server', () => ({
  getTranslations:
    async ({ namespace }: { namespace: string }) =>
    (key: string) =>
      `${namespace}.${key}`,
}));

import TemplatesLayout, { generateMetadata } from './layout';

describe('templates layout metadata', () => {
  it('localizes the title and description', async () => {
    const meta = await generateMetadata({ params: Promise.resolve({ locale: 'fr' }) });
    expect(meta.title).toBe('templates.heroTitle');
    expect(meta.description).toBe('templates.heroDescription');
  });

  it('passes its children through', () => {
    expect(TemplatesLayout({ children: 'child' })).toBe('child');
  });
});

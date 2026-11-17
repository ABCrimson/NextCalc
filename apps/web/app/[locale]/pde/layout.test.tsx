import { describe, expect, it, vi } from 'vitest';

vi.mock('next-intl/server', () => ({
  getTranslations:
    async ({ namespace }: { namespace: string }) =>
    (key: string) =>
      `${namespace}.${key}`,
}));

import { TITLE_TEMPLATE } from '@/app/[locale]/seo';
import PdeLayout, { generateMetadata } from './layout';

describe('PDE layout metadata', () => {
  it('localizes the title and description', async () => {
    const meta = await generateMetadata({ params: Promise.resolve({ locale: 'fr' }) });
    expect(meta.title).toEqual({ default: 'pde.title', template: TITLE_TEMPLATE });
    expect(meta.description).toBe('pde.description');
  });

  it('passes its children through', () => {
    expect(PdeLayout({ children: 'child' })).toBe('child');
  });
});

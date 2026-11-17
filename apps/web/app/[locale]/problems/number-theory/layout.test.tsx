import { describe, expect, it, vi } from 'vitest';

vi.mock('next-intl/server', () => ({
  getTranslations:
    async ({ namespace }: { namespace: string }) =>
    (key: string) =>
      `${namespace}.${key}`,
}));

import NumberTheoryLayout, { generateMetadata } from './layout';

describe('number theory layout metadata', () => {
  it('localizes the title and description', async () => {
    const meta = await generateMetadata({ params: Promise.resolve({ locale: 'fr' }) });
    expect(meta.title).toBe('numberTheory.title');
    expect(meta.description).toBe('numberTheory.description');
  });

  it('passes its children through', () => {
    expect(NumberTheoryLayout({ children: 'child' })).toBe('child');
  });
});

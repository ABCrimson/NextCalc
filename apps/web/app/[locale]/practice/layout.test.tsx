import { describe, expect, it, vi } from 'vitest';

vi.mock('next-intl/server', () => ({
  getTranslations:
    async ({ namespace }: { namespace: string }) =>
    (key: string) =>
      `${namespace}.${key}`,
}));

import PracticeLayout, { generateMetadata } from './layout';

describe('practice layout metadata', () => {
  it('localizes the title and description', async () => {
    const meta = await generateMetadata({ params: Promise.resolve({ locale: 'fr' }) });
    expect(meta.title).toBe('practice.title');
    expect(meta.description).toBe('practice.description');
  });

  it('passes its children through', () => {
    expect(PracticeLayout({ children: 'child' })).toBe('child');
  });
});

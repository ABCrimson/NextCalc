import { describe, expect, it, vi } from 'vitest';

vi.mock('next-intl/server', () => ({
  getTranslations:
    async ({ namespace }: { namespace: string }) =>
    (key: string) =>
      `${namespace}.${key}`,
}));

import MlAlgorithmsLayout, { generateMetadata } from './layout';

describe('ML algorithms layout metadata', () => {
  it('localizes the title and description', async () => {
    const meta = await generateMetadata({ params: Promise.resolve({ locale: 'fr' }) });
    expect(meta.title).toBe('ml.title');
    expect(meta.description).toBe('ml.subtitle');
  });

  it('passes its children through', () => {
    expect(MlAlgorithmsLayout({ children: 'child' })).toBe('child');
  });
});

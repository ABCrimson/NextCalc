import { describe, expect, it, vi } from 'vitest';

// A plain function: the suite's mockReset would wipe a vi.fn implementation.
vi.mock('next-intl/server', () => ({
  getTranslations:
    async ({ locale, namespace }: { locale: string; namespace: string }) =>
    (key: string) =>
      `${locale}:${namespace}.${key}`,
}));
vi.mock('./solver-content', () => ({ SolverPageContent: () => null }));

import { generateMetadata } from './page';

describe('solver page metadata', () => {
  it('returns a bare, translated title and description in the request locale', async () => {
    const metadata = await generateMetadata({ params: Promise.resolve({ locale: 'uk' }) });
    expect(metadata.title).toBe('uk:solver.title');
    expect(metadata.description).toBe('uk:solver.description');
  });
});

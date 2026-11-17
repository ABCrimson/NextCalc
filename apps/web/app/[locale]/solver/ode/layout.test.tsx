import { describe, expect, it, vi } from 'vitest';

vi.mock('next-intl/server', () => ({
  getTranslations:
    async ({ namespace }: { namespace: string }) =>
    (key: string) =>
      `${namespace}.${key}`,
}));

import SolverOdeLayout, { generateMetadata } from './layout';

describe('ODE solver layout metadata', () => {
  it('localizes the title and description', async () => {
    const meta = await generateMetadata({ params: Promise.resolve({ locale: 'fr' }) });
    expect(meta.title).toBe('solver.odeTitle');
    expect(meta.description).toBe('solver.odeSubtitle');
  });

  it('passes its children through', () => {
    expect(SolverOdeLayout({ children: 'child' })).toBe('child');
  });
});

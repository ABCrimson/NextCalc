import { describe, expect, it, vi } from 'vitest';

const { setRequestLocale } = vi.hoisted(() => ({ setRequestLocale: vi.fn() }));

vi.mock('next-intl/server', () => ({
  getTranslations: async () => (key: string) => key,
  setRequestLocale,
}));
vi.mock('@/components/calculator/complex-panel', () => ({ ComplexPanel: () => null }));

import ComplexPage from './page';

describe('ComplexPage', () => {
  it('sets the request locale from the awaited params', async () => {
    await ComplexPage({ params: Promise.resolve({ locale: 'ja' }) });
    expect(setRequestLocale).toHaveBeenCalledWith('ja');
  });
});

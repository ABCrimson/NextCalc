import { render, screen } from '@testing-library/react';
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

  it('paints the feature badges with theme tokens (ink on the muted fill), never a fixed dark-theme tint', async () => {
    render(await ComplexPage({ params: Promise.resolve({ locale: 'en' }) }));

    // test/design/contrast.test.ts measures ink-muted on the muted fill (4.5:1 floor); ink is stronger.
    for (const name of ['badge.rectPolar', 'badge.argand', 'badge.latex', 'badge.history']) {
      const badge = screen.getByText(name);
      expect(badge.className).toContain('text-foreground');
      expect(badge.className).toContain('bg-muted');
      expect(badge.getAttribute('style')).toBeNull();
    }
  });
});

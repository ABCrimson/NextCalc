import { render, screen } from '@testing-library/react';
import { notFound } from 'next/navigation';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next-intl/server', () => ({
  getTranslations: async () => (key: string) => key,
}));
vi.mock('@/components/calculator/complex-panel', () => ({ ComplexPanel: () => null }));

import ComplexPage from './page';

describe('ComplexPage', () => {
  it('resolves for a locale read from the awaited params', async () => {
    const page = ComplexPage({ params: Promise.resolve({ locale: 'ja' }) });
    await expect(page).resolves.toBeTruthy();
  });

  it('404s an unknown locale segment', async () => {
    vi.mocked(notFound).mockImplementationOnce(() => {
      throw new Error('NEXT_NOT_FOUND');
    });
    await expect(ComplexPage({ params: Promise.resolve({ locale: 'xx' }) })).rejects.toThrow(
      'NEXT_NOT_FOUND',
    );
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

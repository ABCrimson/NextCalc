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

  it('paints the feature badges with theme accent tokens, never a fixed dark-theme tint', async () => {
    render(await ComplexPage({ params: Promise.resolve({ locale: 'en' }) }));

    // Each accent's -fg text clears 4.5:1 on its /10 chip in both themes (globals.test.ts).
    for (const [name, accent] of [
      ['badge.rectPolar', 'plot'],
      ['badge.argand', 'symbolic'],
      ['badge.latex', 'solver'],
      ['badge.history', 'units'],
    ] as const) {
      const badge = screen.getByText(name);
      expect(badge.className).toContain(`text-accent-${accent}-fg`);
      expect(badge.className).toContain(`bg-accent-${accent}/10`);
      expect(badge.getAttribute('style')).toBeNull();
    }
  });
});

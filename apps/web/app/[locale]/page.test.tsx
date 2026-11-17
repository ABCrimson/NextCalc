import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

const { setRequestLocale } = vi.hoisted(() => ({ setRequestLocale: vi.fn() }));

vi.mock('next-intl/server', () => {
  const t = Object.assign((key: string) => key, {
    rich: (key: string) => key,
  });
  return { getTranslations: async () => t, setRequestLocale };
});
vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock('./_components/home-calculator', () => ({
  HomeCalculator: () => <div data-testid="calculator-island" />,
  HomeInstallPrompt: () => <div data-testid="pwa-island" />,
}));

import Home from './page';

describe('Home page (server component)', () => {
  it('sets the request locale and renders static content around the client islands', async () => {
    const ui = await Home({ params: Promise.resolve({ locale: 'de' }) });
    render(ui);

    expect(setRequestLocale).toHaveBeenCalledWith('de');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('home.hero.title');
    expect(screen.getByTestId('calculator-island')).toBeInTheDocument();
    expect(screen.getByTestId('pwa-island')).toBeInTheDocument();
    expect(screen.getAllByRole('link').map((a) => a.getAttribute('href'))).toContain('/plot');
  });
});

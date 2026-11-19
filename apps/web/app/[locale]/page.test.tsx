import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { APP_URL } from './seo';

const { setRequestLocale, notFound } = vi.hoisted(() => ({
  setRequestLocale: vi.fn(),
  notFound: vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND');
  }),
}));

vi.mock('next/navigation', () => ({ notFound }));
vi.mock('next-intl/server', () => {
  // Echo the key, prefixed with the namespace when one is requested.
  const translator = (namespace?: string) =>
    Object.assign((key: string) => (namespace ? `${namespace}.${key}` : key), {
      rich: (key: string) => (namespace ? `${namespace}.${key}` : key),
    });
  return {
    getTranslations: async (arg?: string | { namespace?: string }) =>
      translator(typeof arg === 'string' ? arg : arg?.namespace),
    setRequestLocale,
  };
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
vi.mock('./_components/home-line', () => ({
  HomeLine: () => <div data-testid="line-island" />,
}));
vi.mock('./_components/keypad-disclosure', () => ({
  KeypadDisclosure: ({ summary, children }: { summary: string; children: ReactNode }) => (
    <details data-testid="keypad-island">
      <summary>{summary}</summary>
      {children}
    </details>
  ),
}));

import Home, { generateMetadata } from './page';

describe('Home page (server component)', () => {
  it('sets the request locale and renders static content around the client islands', async () => {
    const ui = await Home({ params: Promise.resolve({ locale: 'de' }) });
    render(ui);

    expect(setRequestLocale).toHaveBeenCalledWith('de');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('home.line.caption');
    expect(screen.getByTestId('line-island')).toBeInTheDocument();
    expect(screen.getByTestId('calculator-island')).toBeInTheDocument();
    expect(screen.getByTestId('pwa-island')).toBeInTheDocument();
    expect(screen.getAllByRole('link').map((a) => a.getAttribute('href'))).toContain('/plot');
  });

  it('links the seven tool cards in order', async () => {
    render(await Home({ params: Promise.resolve({ locale: 'en' }) }));
    expect(screen.getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual([
      '/plot',
      '/symbolic',
      '/matrix',
      '/solver',
      '/units',
      '/algorithms',
      '/complex',
    ]);
  });

  it('renders no <main>: the locale layout owns the page landmark', async () => {
    const { container } = render(await Home({ params: Promise.resolve({ locale: 'en' }) }));
    expect(container.querySelector('main')).toBeNull();
  });

  it('lays out the Line, the Keypad, the tools and the footer in ruling 91 order', async () => {
    const { container } = render(await Home({ params: Promise.resolve({ locale: 'en' }) }));
    const h1 = screen.getByRole('heading', { level: 1 });
    expect(h1).toHaveAttribute('id', 'line-caption');
    const section = h1.closest('section');
    expect(section).toHaveAttribute('aria-labelledby', 'line-caption');
    expect(section).toHaveClass('graph-paper');
    expect(section).toContainElement(screen.getByTestId('line-island'));

    const keypad = screen.getByTestId('keypad-island');
    expect(keypad).toHaveTextContent('home.keypad.summary');
    expect(keypad).toContainElement(screen.getByTestId('calculator-island'));
    const firstTool = screen.getAllByRole('link')[0];
    const footer = container.querySelector('footer');
    const follows = (a: Node | null | undefined, b: Node | null | undefined) =>
      a != null &&
      b != null &&
      (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    expect(follows(section, keypad)).toBe(true);
    expect(follows(keypad, firstTool)).toBe(true);
    expect(follows(firstTool, footer)).toBe(true);
    expect(footer).toHaveTextContent(/React.*Next\.js.*TypeScript.*Tailwind CSS/);
    expect(follows(footer, screen.getByTestId('pwa-island'))).toBe(true);
    expect(container.querySelector('.overflow-hidden')).toBeNull();
  });

  it('paints the caption heading and card titles with the theme tokens, not raw palette steps', async () => {
    const { container } = render(await Home({ params: Promise.resolve({ locale: 'en' }) }));
    const h1 = screen.getByRole('heading', { level: 1 });
    expect(h1).toHaveClass('font-serif', 'text-foreground');
    expect(container.innerHTML).not.toMatch(
      /\btext-(?:blue|purple|emerald|rose|amber|cyan|violet)-300\b/,
    );
    expect(screen.getByText('home.feature.plotFunctions')).toHaveClass('text-foreground');
    expect(screen.getByText('home.feature.unitConverter')).toHaveClass('text-foreground');
  });

  it('404s an unknown locale segment', async () => {
    await expect(Home({ params: Promise.resolve({ locale: 'xx' }) })).rejects.toThrow(
      'NEXT_NOT_FOUND',
    );
  });
});

describe('Home generateMetadata', () => {
  it('returns an absolute title, a description and absolute locale alternates', async () => {
    const meta = await generateMetadata({ params: Promise.resolve({ locale: 'fr' }) });

    expect(meta.title).toEqual({ absolute: 'home.meta.title' });
    expect(meta.description).toBe('home.meta.description');
    expect(meta.alternates?.canonical).toBe(`${APP_URL}/fr`);
    expect(meta.alternates?.languages).toMatchObject({
      en: `${APP_URL}/en`,
      'x-default': `${APP_URL}/en`,
    });
  });
});

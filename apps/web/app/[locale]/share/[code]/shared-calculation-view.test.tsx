import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

// The suite-wide next-intl stub echoes keys; this test needs the real catalogue lookup.
vi.unmock('next-intl');
vi.mock('@/components/ui/math-renderer', () => ({ MathRenderer: () => null }));
vi.mock('@/i18n/navigation', () => ({
  Link: ({ children, href }: { children: ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock('@/lib/graphql/generated', () => ({
  useFragment: (_doc: unknown, value: unknown) => value,
}));
vi.mock('motion/react', () => ({
  m: new Proxy(
    {},
    {
      get:
        () =>
        ({ children, className }: { children?: ReactNode; className?: string }) => (
          <div className={className}>{children}</div>
        ),
    },
  ),
}));

import { SharedCalculationView } from './shared-calculation-view';

const messages = {
  share: {
    sharedCalculation: 'Geteilte Berechnung',
    mathExpressionLabel: 'Mathematischer Ausdruck: {expression}',
    expression: 'Ausdruck',
    openInCalculator: 'Im Rechner öffnen',
    copyLink: 'Link kopieren',
    copied: 'Kopiert!',
    sharedBy: 'Geteilt von {name}',
    anonymous: 'Anonym',
    backToApp: 'Zurück zu NextCalc Pro',
  },
};

const shared = {
  id: '1',
  shortCode: 'abc',
  latex: 'x',
  expression: '1+1',
  title: null,
  description: null,
  result: '2',
  createdAt: '2026-01-01T00:00:00Z',
  expiresAt: null,
  user: { id: 'u', name: null, image: null },
} as unknown as Parameters<typeof SharedCalculationView>[0]['shared'];

describe('SharedCalculationView', () => {
  it('renders translated labels and no nested <main>', () => {
    const { container } = render(
      <NextIntlClientProvider locale="de" messages={messages} timeZone="UTC">
        <SharedCalculationView shared={shared} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByText('Geteilte Berechnung')).toBeTruthy();
    expect(screen.getByText('Im Rechner öffnen')).toBeTruthy();
    expect(screen.getByText('Link kopieren')).toBeTruthy();
    expect(screen.getByText('Geteilt von Anonym')).toBeTruthy();
    expect(screen.getByRole('math').getAttribute('aria-label')).toBe(
      'Mathematischer Ausdruck: 1+1',
    );
    expect(container.querySelector('main')).toBeNull();
  });
});

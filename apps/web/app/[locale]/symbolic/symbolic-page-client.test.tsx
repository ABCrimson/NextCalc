import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SymbolicPageClient } from './symbolic-page-client';

const messages: Record<string, string> = {
  pillDiff: 'pill-diff',
  pillIntegration: 'pill-integration',
  pillSolver: 'pill-solver',
  taylor: 'pill-taylor',
  taylorTitle: 'taylor-visualizer-title',
  featureEquationSolving: 'feature-equation-solving',
};

vi.mock('next-intl', () => ({
  useTranslations: () => (key: string) => messages[key] ?? `missing:${key}`,
}));
vi.mock('@/i18n/navigation', () => ({ Link: 'a' }));
vi.mock('@/components/calculator/symbolic-panel', () => ({ SymbolicPanel: () => null }));

describe('SymbolicPageClient', () => {
  it('renders no <main>; the locale layout owns the page landmark', () => {
    const { container } = render(<SymbolicPageClient />);
    expect(container.querySelector('main')).toBeNull();
  });

  it('takes the pills, the solver card title and the Taylor card title from messages', () => {
    render(<SymbolicPageClient />);
    for (const text of [
      'pill-diff',
      'pill-integration',
      'pill-solver',
      'pill-taylor',
      'taylor-visualizer-title',
      'feature-equation-solving',
    ]) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
    expect(screen.queryByText('Equation Solving')).toBeNull();
    expect(screen.queryByText('Symbolic Diff')).toBeNull();
  });
});

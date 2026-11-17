import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

// A plain function: the suite's mockReset would wipe a vi.fn implementation.
vi.mock('next-intl/server', () => ({
  getTranslations: async (arg?: string | { locale?: string; namespace: string }) =>
    typeof arg === 'object'
      ? (key: string) => `${arg.locale ?? 'en'}:${arg.namespace}.${key}`
      : (key: string) => key,
}));
vi.mock('@/components/calculator/eigen-panel', () => ({ EigenPanel: () => null }));
vi.mock('@/components/calculator/matrix-panel', () => ({ MatrixPanel: () => null }));
vi.mock('@/components/calculator/matrix-feature-cards', () => ({
  MatrixFeatureCards: () => null,
}));

import MatrixPage, { generateMetadata } from './page';

describe('MatrixPage', () => {
  it('returns a bare, translated title and description in the request locale', async () => {
    const metadata = await generateMetadata({ params: Promise.resolve({ locale: 'ja' }) });
    expect(metadata.title).toBe('ja:matrix.title');
    expect(metadata.description).toBe('ja:matrix.description');
  });

  it('renders no <main>: the locale layout owns the page landmark', async () => {
    const { container } = render(await MatrixPage());
    expect(container.querySelector('main')).toBeNull();
  });

  it('takes the example labels from the matrix namespace', async () => {
    render(await MatrixPage());
    expect(screen.getByText('exampleLabels.multiplication')).toBeTruthy();
    expect(screen.getByText('exampleLabels.inverse')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/Matrix Multiplication|Matrix Inverse/);
  });

  it('uses theme tokens for headings and example cards', async () => {
    const { container } = render(await MatrixPage());
    for (const h of screen.getAllByRole('heading')) {
      expect(h.matches('.heading-gradient') || h.querySelector('.heading-gradient')).toBeTruthy();
    }
    const html = container.innerHTML;
    expect(html).not.toMatch(/oklch\(0\.1[0-9]/);
    expect(html).not.toMatch(/oklch\(0\.85 0\.015/);
    expect(html).not.toMatch(/from-blue-400/);
  });
});

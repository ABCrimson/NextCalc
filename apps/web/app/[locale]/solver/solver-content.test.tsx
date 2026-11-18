import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/components/calculator/solver-panel', () => ({ SolverPanel: () => null }));

import { SolverPageContent } from './solver-content';

describe('SolverPageContent', () => {
  it('renders no <main>: the locale layout owns the page landmark', () => {
    const { container } = render(<SolverPageContent />);
    expect(container.querySelector('main')).toBeNull();
  });

  it('takes every visible string from the solver namespace', () => {
    render(<SolverPageContent />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('title');
    expect(screen.getByText('page.subtitle')).toBeTruthy();
    expect(screen.getByText('linear.title')).toBeTruthy();
    expect(screen.getByText('page.tips.format.title:')).toBeTruthy();
    expect(screen.getByText('page.badges.newtonRaphson')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/Equation Solver|Linear Equations|Tips/);
  });

  it('uses the theme tokens, not dark-only literals, for headings and cards', () => {
    const { container } = render(<SolverPageContent />);
    const h1 = screen.getByRole('heading', { level: 1 });
    expect(h1.className).toContain('font-serif');
    for (const h2 of screen.getAllByRole('heading', { level: 2 })) {
      expect(h2.className).toContain('font-serif');
    }
    const html = container.innerHTML;
    expect(html).not.toMatch(/oklch\(0\.1[0-9]/);
    expect(html).not.toMatch(/oklch\(0\.85 0\.015/);
    expect(html).not.toMatch(/(?:from|via|to)-(?:emerald|teal|cyan)-400/);
    expect(readFileSync(resolve(import.meta.dirname, 'solver-content.tsx'), 'utf8')).not.toMatch(
      /--color-(accent|heading)-/,
    );
  });

  it('lets the H1 shrink and wrap at 360 px instead of widening the page (WL-8)', () => {
    render(<SolverPageContent />);
    const h1 = screen.getByRole('heading', { level: 1 });
    for (const cls of ['text-3xl', 'sm:text-4xl', 'wrap-break-word']) expect(h1).toHaveClass(cls);
    expect(h1).not.toHaveClass('text-4xl');
    expect(h1.parentElement).toHaveClass('min-w-0');
  });
});

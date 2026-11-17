import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MatrixFeatureCards } from './matrix-feature-cards';
import { readPanelSource, themeBlindColours, themeBlindSourceLines } from './test-dom-audit';

describe('MatrixFeatureCards', () => {
  it('renders each card as a symbol, title and copy on the semantic card surface', () => {
    const { container } = render(<MatrixFeatureCards />);
    const headings = screen.getAllByRole('heading', { level: 3 });
    expect(headings).toHaveLength(6);
    for (const heading of headings) {
      const card = heading.closest('.bg-card');
      expect(card?.classList.contains('border-border')).toBe(true);
      expect(card?.querySelector('p')?.classList.contains('text-muted-foreground')).toBe(true);
    }
    expect(container.querySelectorAll('[style]')).toHaveLength(0);
    expect(themeBlindColours(container)).toEqual([]);
  });

  it('holds no inline colour, gradient or glow in its source', () => {
    const source = readPanelSource('matrix-feature-cards.tsx');
    expect(themeBlindSourceLines(source)).toEqual([]);
    expect(source).not.toMatch(/oklch\(|gradient|box-?shadow/i);
  });
});

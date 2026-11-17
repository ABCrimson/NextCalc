/**
 * Algorithm card, metadata, filter and breadcrumb: the link is named by its translated
 * content, landmark names come from messages, and every colour class is a theme-aware
 * pair (happy-dom has no layout, so contrast is pinned through the class names).
 */

import { render, screen } from '@testing-library/react';
import { Brain } from 'lucide-react';
import { describe, expect, it, vi } from 'vitest';
import { AlgorithmBreadcrumb } from './AlgorithmBreadcrumb';
import { AlgorithmCard } from './AlgorithmCard';
import {
  type AlgorithmCategory,
  type DifficultyLevel,
  difficultyColors,
} from './algorithm-taxonomy';
import { CategoryFilter } from './CategoryFilter';

const CATEGORIES: AlgorithmCategory[] = [
  'machine-learning',
  'cryptography',
  'quantum',
  'graph-theory',
  'signal-processing',
  'game-theory',
  'dynamical-systems',
  'numerical-analysis',
];
const DIFFICULTIES: DifficultyLevel[] = ['beginner', 'intermediate', 'advanced', 'expert'];

function card(overrides: Partial<Parameters<typeof AlgorithmCard>[0]> = {}) {
  return (
    <AlgorithmCard
      title="Transformer Attention"
      description="Sequences"
      category="graph-theory"
      difficulty="intermediate"
      href="/algorithms/transformers"
      icon={Brain}
      timeComplexity="O(n²)"
      {...overrides}
    />
  );
}

describe('AlgorithmCard', () => {
  it('names the link through its visible content, not a hard-coded English aria-label', () => {
    render(card());
    const link = screen.getByRole('link');
    expect(link.hasAttribute('aria-label')).toBe(false);
    expect(link.textContent).toContain('Transformer Attention');
    expect(link.textContent).toContain('card.explore');
  });

  it('keeps the disabled card free of an English aria-label as well', () => {
    render(card({ disabled: true }));
    const link = screen.getByRole('link', { hidden: true });
    expect(link.hasAttribute('aria-label')).toBe(false);
    expect(link.textContent).toContain('card.comingSoon');
  });

  it('names the complexity badge from the message catalogue in its text, with no aria-label on the span', () => {
    render(card());
    const badge = screen.getByText('O(n²)').closest('span');
    expect(badge?.textContent).toBe('page.timeComplexity: O(n²)');
    expect(badge?.hasAttribute('role')).toBe(false);
    expect(badge?.hasAttribute('aria-label')).toBe(false);
  });

  it('names the difficulty badge the same way', () => {
    render(card());
    const badge = screen.getByText('difficulty.intermediate').closest('span');
    expect(badge?.textContent).toBe('page.difficulty: difficulty.intermediate');
    expect(badge?.hasAttribute('role')).toBe(false);
    expect(badge?.hasAttribute('aria-label')).toBe(false);
  });

  it.each(CATEGORIES)('gives %s a light pair and a dark pair', (category) => {
    const { container } = render(card({ category }));
    const classes = container.innerHTML;
    expect(classes).toMatch(/text-\w+-900 dark:text-\w+-200/);
    expect(classes).toMatch(/from-\w+-50 to-\w+-100\/70 dark:from-\w+-950\/40 dark:to-\w+-900\/40/);
  });
});

describe('difficultyColors', () => {
  it.each(DIFFICULTIES)(
    '%s uses dark text on a light tint, switching in the dark theme',
    (level) => {
      const classes = difficultyColors[level].split(' ');
      const light = classes.filter((c) => !c.startsWith('dark:'));
      expect(light.some((c) => /^text-\w+-900$/.test(c))).toBe(true);
      expect(light.some((c) => /^bg-\w+-100$/.test(c))).toBe(true);
      expect(classes.some((c) => /^dark:text-\w+-300$/.test(c))).toBe(true);
      // No dark-theme-only text colour reaches the light theme.
      expect(light.some((c) => /^text-\w+-(200|300)$/.test(c))).toBe(false);
    },
  );
});

describe('CategoryFilter selected chips', () => {
  it('fill with the -700 shade under white text, never -500', () => {
    render(
      <CategoryFilter
        selectedCategories={CATEGORIES}
        selectedDifficulties={DIFFICULTIES}
        searchQuery=""
        onCategoriesChange={vi.fn()}
        onDifficultiesChange={vi.fn()}
        onSearchChange={vi.fn()}
      />,
    );
    const pressed = screen
      .getAllByRole('button')
      .filter((b) => b.getAttribute('aria-pressed') === 'true');
    expect(pressed).toHaveLength(CATEGORIES.length + DIFFICULTIES.length);
    for (const chip of pressed) {
      expect(chip.className).toMatch(/\bbg-\w+-700\b/);
      expect(chip.className).toContain('text-white');
      expect(chip.className).not.toMatch(/\bbg-\w+-500\b/);
    }
  });
});

describe('AlgorithmBreadcrumb', () => {
  it('names its navigation landmark from the message catalogue', () => {
    render(<AlgorithmBreadcrumb homeLabel="Home" items={[{ label: 'Algorithms' }]} />);
    expect(screen.getByRole('navigation').getAttribute('aria-label')).toBe('page.breadcrumbLabel');
  });
});

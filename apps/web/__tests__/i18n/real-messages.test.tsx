import { screen } from '@testing-library/react';
import { useTranslations } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import { CategoryFilter } from '@/components/algorithms/CategoryFilter';
import { MatrixFeatureCards } from '@/components/calculator/matrix-feature-cards';
import {
  DifficultyBadge,
  type DifficultyLevel,
  DifficultyScale,
} from '@/components/ui/difficulty-badge';
import en from '@/messages/en.json';
import { renderWithIntl } from '@/test/renderWithIntl';

// Lift the global echo-the-key mock from vitest.setup.ts: these tests resolve
// every key against the shipped en.json and fail on any missing message.
vi.unmock('next-intl');

function MissingKeyProbe() {
  const t = useTranslations('difficulty');
  return <span>{t('thisKeyDoesNotExist' as never)}</span>;
}

describe('components render with the real en.json catalogue', () => {
  it('fails loudly on a missing key (the helper is not a silent fallback)', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => renderWithIntl(<MissingKeyProbe />)).toThrow(/thisKeyDoesNotExist/);
  });

  it('DifficultyBadge renders the translated label for every level', () => {
    const levels: DifficultyLevel[] = ['beginner', 'intermediate', 'advanced', 'master'];
    for (const level of levels) {
      const { unmount } = renderWithIntl(<DifficultyBadge level={level} showIcon />);
      expect(screen.getByText(en.difficulty[level])).toBeInTheDocument();
      unmount();
    }
  });

  it('DifficultyScale resolves its scale and current-level labels', () => {
    renderWithIntl(<DifficultyScale currentLevel="advanced" />);
    expect(screen.getByLabelText(en.difficulty.scaleLabel)).toBeInTheDocument();
    const current = document.querySelector('[aria-current="true"]');
    expect(current?.getAttribute('aria-label')).toBe(
      en.difficulty.currentLabel.replace('{level}', en.difficulty.advanced),
    );
  });

  it('CategoryFilter resolves every category, difficulty and active-filter key', () => {
    renderWithIntl(
      <CategoryFilter
        selectedCategories={['cryptography', 'quantum']}
        selectedDifficulties={['expert']}
        searchQuery="fourier"
        onCategoriesChange={() => {}}
        onDifficultiesChange={() => {}}
        onSearchChange={() => {}}
      />,
    );
    expect(screen.getByText(en.algorithms.filter.title)).toBeInTheDocument();
    expect(screen.getAllByText(en.algorithms.category.graphTheory).length).toBeGreaterThan(0);
    expect(screen.getAllByText(en.algorithms.difficulty.expert).length).toBeGreaterThan(0);
    // filtersActive is an ICU plural; en formats count 3 with its `other` branch.
    expect(screen.getByText('3 filters active')).toBeInTheDocument();
  });

  it('MatrixFeatureCards resolves every card title', () => {
    renderWithIntl(<MatrixFeatureCards />);
    expect(screen.getByText(en.matrix.cards.determinant.title)).toBeInTheDocument();
    expect(screen.getByText(en.matrix.cards.matrixInverse.title)).toBeInTheDocument();
  });
});

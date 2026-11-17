/**
 * CategoryFilter: the active-filter count is one ICU plural message (the locale's plural rules
 * pick the form, not the component), and each button group is a named fieldset.
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CategoryFilter } from './CategoryFilter';

function renderFilter(selected: { categories?: 'quantum'[]; difficulties?: 'expert'[] } = {}) {
  return render(
    <CategoryFilter
      selectedCategories={selected.categories ?? []}
      selectedDifficulties={selected.difficulties ?? []}
      searchQuery=""
      onCategoriesChange={vi.fn()}
      onDifficultiesChange={vi.fn()}
      onSearchChange={vi.fn()}
    />,
  );
}

describe('CategoryFilter', () => {
  it('formats the active count through a single plural message for every count', () => {
    const { rerender } = renderFilter({ categories: ['quantum'] });
    expect(screen.getByText('filter.filtersActive:{"count":1}')).toBeInTheDocument();
    rerender(
      <CategoryFilter
        selectedCategories={['quantum']}
        selectedDifficulties={['expert']}
        searchQuery=""
        onCategoriesChange={vi.fn()}
        onDifficultiesChange={vi.fn()}
        onSearchChange={vi.fn()}
      />,
    );
    expect(screen.getByText('filter.filtersActive:{"count":2}')).toBeInTheDocument();
  });

  it('names the category and difficulty button groups with a fieldset legend', () => {
    renderFilter();
    const categories = screen.getByRole('group', { name: 'filter.categories' });
    const difficulties = screen.getByRole('group', { name: 'filter.difficulty' });
    expect(categories.querySelectorAll('button[aria-pressed]')).toHaveLength(8);
    expect(difficulties.querySelectorAll('button[aria-pressed]')).toHaveLength(4);
  });
});

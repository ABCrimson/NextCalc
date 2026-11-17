import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { replace, searchParamsRef } = vi.hoisted(() => ({
  replace: vi.fn(),
  searchParamsRef: { current: '', suspend: false },
}));

vi.mock('next/navigation', () => ({
  useSearchParams: () => {
    if (searchParamsRef.suspend) throw new Promise(() => {});
    return new URLSearchParams(searchParamsRef.current);
  },
}));
vi.mock('@/i18n/navigation', () => ({
  useRouter: () => ({ replace }),
  usePathname: () => '/algorithms',
}));
vi.mock('next-intl', () => ({
  useTranslations: () => (key: string, values?: Record<string, unknown>) =>
    values ? `${key}:${JSON.stringify(values)}` : key,
}));
vi.mock('motion/react', () => {
  const passthrough = ({ children, className }: { children?: ReactNode; className?: string }) => (
    <div className={className}>{children}</div>
  );
  return { m: { div: passthrough } };
});
vi.mock('@/components/algorithms/AlgorithmCard', () => ({
  AlgorithmCard: ({ title, href }: { title: string; href: string }) => (
    <article data-testid="card" data-href={href}>
      {title}
    </article>
  ),
}));
vi.mock('@/components/algorithms/CategoryFilter', () => ({
  CategoryFilter: ({
    selectedCategories,
    onCategoriesChange,
  }: {
    selectedCategories: string[];
    onCategoriesChange: (c: never[]) => void;
  }) => (
    <button type="button" onClick={() => onCategoriesChange(['quantum'] as never[])}>
      filter [{selectedCategories.join(',')}]
    </button>
  ),
}));

import AlgorithmsPage from './page';

beforeEach(() => {
  replace.mockReset();
  searchParamsRef.current = '';
  searchParamsRef.suspend = false;
});

describe('AlgorithmsPage URL filters', () => {
  it('shows every algorithm without parameters', () => {
    render(<AlgorithmsPage />);
    expect(screen.getAllByTestId('card')).toHaveLength(16);
  });

  it('renders the unfiltered list while the search params are pending', () => {
    searchParamsRef.suspend = true;
    render(<AlgorithmsPage />);
    expect(screen.getAllByTestId('card')).toHaveLength(16);
  });

  it('links every card to a real page without alias routes', () => {
    render(<AlgorithmsPage />);
    const hrefs = screen.getAllByTestId('card').map((c) => c.getAttribute('data-href'));
    expect(hrefs).toEqual(
      expect.arrayContaining([
        '/algorithms/zero-knowledge',
        '/algorithms/pagerank',
        '/algorithms/astar',
        '/algorithms/dijkstra',
        '/algorithms/graph-traversal',
        '/algorithms/mst',
      ]),
    );
    expect(hrefs).not.toContain('/algorithms/crypto');
    expect(hrefs).not.toContain('/algorithms/graphs');
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });

  it('applies ?category= from a breadcrumb link', () => {
    searchParamsRef.current = 'category=graph-theory';
    render(<AlgorithmsPage />);
    expect(screen.getAllByTestId('card').map((c) => c.textContent)).toEqual([
      'pagerank.title',
      'astar.title',
      'dijkstra.title',
      'graphTraversal.title',
      'mst.title',
      'graphsFull.title',
    ]);
    expect(screen.getByRole('button', { name: 'filter [graph-theory]' })).toBeInTheDocument();
  });

  it('writes filter changes back with router.replace', async () => {
    searchParamsRef.current = 'category=graph-theory&utm=1';
    render(<AlgorithmsPage />);
    await userEvent.click(screen.getByRole('button', { name: /filter/ }));
    expect(replace).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith('/algorithms?utm=1&category=quantum', { scroll: false });
  });

  it('uses one ICU plural message for the result count', () => {
    render(<AlgorithmsPage />);
    expect(screen.getByText('algorithmCount:{"count":16}')).toBeInTheDocument();
  });
});

import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProblemsPageClientProps } from './problems-page-client';

const { managerMock, clientProps, io, order } = vi.hoisted(() => {
  const order: string[] = [];
  return {
    managerMock: { getProblems: vi.fn(), getCatalogueStats: vi.fn() },
    clientProps: [] as ProblemsPageClientProps[],
    io: vi.fn(async () => {
      order.push(await Promise.resolve('io')); // one microtask late: a dropped await shows
    }),
    order,
  };
});

vi.mock('next/cache', () => ({ io }));

vi.mock('@/lib/cms/problem-manager', () => ({ ProblemManager: managerMock }));
vi.mock('./problems-page-client', () => ({
  default: (props: ProblemsPageClientProps) => {
    clientProps.push(props);
    return null;
  },
}));
vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('next-intl/server', () => ({
  getTranslations: async (namespace: string) => (key: string, values?: object) =>
    `${namespace}.${key}${values ? JSON.stringify(values) : ''}`,
}));

import ProblemsPage from './page';
import { PROBLEMS_PAGE_SIZE } from './problems-pagination';

function row(id: string) {
  return {
    id,
    title: `Problem ${id}`,
    description: 'A problem',
    difficulty: 'BEGINNER',
    createdAt: new Date(0),
    updatedAt: new Date(0),
    topics: [
      { topic: { id: 'topic-a', name: 'Calculus', slug: 'calculus', category: 'CALCULUS' } },
    ],
    _count: { attempts: 3, favorites: 0 },
  };
}

function pageResult(rows: ReturnType<typeof row>[], total: number, offset: number) {
  return {
    problems: rows,
    total,
    hasMore: offset + PROBLEMS_PAGE_SIZE < total,
    page: Math.floor(offset / PROBLEMS_PAGE_SIZE) + 1,
    totalPages: Math.ceil(total / PROBLEMS_PAGE_SIZE),
  };
}

const visit = (page?: string) =>
  ProblemsPage({ searchParams: Promise.resolve(page === undefined ? {} : { page }) });

beforeEach(() => {
  clientProps.length = 0;
  order.length = 0;
  managerMock.getCatalogueStats.mockResolvedValue({ problems: 2, topics: 1, difficulties: 1 });
});

describe('problems page', () => {
  it('shows catalogue-wide stats, not stats of the fetched rows', async () => {
    managerMock.getProblems.mockResolvedValue(pageResult([row('p1'), row('p2')], 250, 0));
    managerMock.getCatalogueStats.mockResolvedValue({ problems: 250, topics: 12, difficulties: 4 });

    render(await visit());

    expect(managerMock.getProblems).toHaveBeenCalledWith({ limit: PROBLEMS_PAGE_SIZE, offset: 0 });
    expect(clientProps[0]?.stats).toEqual({ problems: 250, topics: 12, difficulties: 4 });
    expect(clientProps[0]?.problems.map((p) => p.id)).toEqual(['p1', 'p2']);
  });

  it('pages through the catalogue with ?page=', async () => {
    managerMock.getProblems.mockResolvedValue(pageResult([row('p101')], 250, PROBLEMS_PAGE_SIZE));

    render(await visit('2'));

    expect(managerMock.getProblems).toHaveBeenCalledWith({
      limit: PROBLEMS_PAGE_SIZE,
      offset: PROBLEMS_PAGE_SIZE,
    });
    const nav = screen.getByRole('navigation', { name: 'problems.pagination' });
    expect(nav).toHaveTextContent('problems.pageStatus{"page":2,"total":3}');
    expect(screen.getByRole('link', { name: /common\.previous/ })).toHaveAttribute(
      'href',
      '/problems?page=1',
    );
    expect(screen.getByRole('link', { name: /common\.next/ })).toHaveAttribute(
      'href',
      '/problems?page=3',
    );
  });

  it('shows no pagination when the catalogue fits on one page and ignores bad page numbers', async () => {
    managerMock.getProblems.mockResolvedValue(pageResult([row('p1')], 1, 0));

    render(await visit('-4'));

    expect(managerMock.getProblems).toHaveBeenCalledWith({ limit: PROBLEMS_PAGE_SIZE, offset: 0 });
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });

  it('never renders the raw database error; it reaches the error boundary', async () => {
    const leak = new Error('connect ECONNREFUSED postgres://admin:secret@db:5432/nextcalc');
    managerMock.getProblems.mockRejectedValue(leak);

    await expect(visit()).rejects.toBe(leak);
    expect(clientProps).toHaveLength(0);
  });

  it('awaits io() before the problem list and the catalogue counts', async () => {
    managerMock.getProblems.mockImplementation(async () => {
      order.push('getProblems');
      return pageResult([], 0, 0);
    });
    managerMock.getCatalogueStats.mockImplementation(async () => {
      order.push('ProblemManager');
      return { problems: 0, topics: 0, difficulties: 0 };
    });
    await visit();
    expect(order).toEqual(['io', 'ProblemManager', 'getProblems']);
  });
});

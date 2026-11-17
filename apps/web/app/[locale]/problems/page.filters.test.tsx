import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProblemsPageClientProps } from './problems-page-client';

const { managerMock, clientProps, topicFindMany } = vi.hoisted(() => ({
  managerMock: { getProblems: vi.fn(), getCatalogueStats: vi.fn() },
  clientProps: [] as ProblemsPageClientProps[],
  topicFindMany: vi.fn(),
}));

vi.mock('@/lib/cms/problem-manager', () => ({ ProblemManager: managerMock }));
vi.mock('@nextcalc/database', () => ({ prisma: { topic: { findMany: topicFindMany } } }));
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
  getTranslations: async (namespace: string) => (key: string) => `${namespace}.${key}`,
}));

import ProblemsPage from './page';
import { PROBLEMS_PAGE_SIZE } from './problems-pagination';

const row = {
  id: 'cm1row',
  slug: 'limits-of-sequences',
  title: 'Limits of Sequences',
  description: 'Find the limit.',
  difficulty: 'ADVANCED',
  createdAt: new Date(0),
  updatedAt: new Date(0),
  topics: [{ topic: { id: 't1', name: 'Calculus', slug: 'calculus', category: 'CALCULUS' } }],
  _count: { attempts: 0, favorites: 0 },
};

const visit = (params: Record<string, string>) =>
  ProblemsPage({ searchParams: Promise.resolve(params) });

beforeEach(() => {
  clientProps.length = 0;
  managerMock.getProblems.mockReset();
  topicFindMany.mockReset();
  managerMock.getCatalogueStats.mockResolvedValue({ problems: 300, topics: 3, difficulties: 4 });
});

describe('problems page filters', () => {
  it('filters the whole catalogue on the server from ?search, ?difficulty and ?topic', async () => {
    topicFindMany.mockResolvedValue([{ id: 't1' }]);
    managerMock.getProblems.mockResolvedValue({ problems: [row], totalPages: 3 });

    render(await visit({ search: 'limit', difficulty: 'advanced', topic: 'calculus', page: '2' }));

    expect(managerMock.getProblems).toHaveBeenCalledWith({
      search: 'limit',
      difficulty: 'ADVANCED',
      topicIds: ['t1'],
      limit: PROBLEMS_PAGE_SIZE,
      offset: PROBLEMS_PAGE_SIZE,
    });
    expect(screen.getByRole('link', { name: /common\.next/ })).toHaveAttribute(
      'href',
      '/problems?search=limit&difficulty=advanced&topic=calculus&page=3',
    );
  });

  it('passes each card its slug', async () => {
    managerMock.getProblems.mockResolvedValue({ problems: [row], totalPages: 1 });

    render(await visit({}));

    expect(clientProps[0]?.problems[0]).toMatchObject({
      id: 'cm1row',
      slug: 'limits-of-sequences',
    });
  });

  it('lists nothing for a topic no database topic matches', async () => {
    topicFindMany.mockResolvedValue([]);

    render(await visit({ topic: 'topology' }));

    expect(managerMock.getProblems).not.toHaveBeenCalled();
    expect(clientProps[0]?.problems).toEqual([]);
  });
});

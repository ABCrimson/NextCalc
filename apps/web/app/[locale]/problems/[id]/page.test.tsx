import type { Problem } from '@nextcalc/math-engine/problems';
import { render, screen } from '@testing-library/react';
import { notFound } from 'next/navigation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { managerMock, solverProps } = vi.hoisted(() => ({
  managerMock: {
    getProblemBySlug: vi.fn(),
    getProblemById: vi.fn(),
    getProblems: vi.fn(),
  },
  solverProps: [] as Array<{
    problem: Problem;
    source?: 'db' | 'bank';
    relatedProblemIds: ReadonlyArray<string>;
  }>,
}));

vi.mock('@/lib/cms/problem-manager', () => ({ ProblemManager: managerMock }));
vi.mock('next-intl/server', () => ({
  getTranslations: async (namespace: string) => (key: string) => `${namespace}.${key}`,
}));
vi.mock('./problem-solver-client', () => ({
  ProblemSolverClient: (props: (typeof solverProps)[number]) => {
    solverProps.push(props);
    return null;
  },
}));
vi.mock('./share-problem-button', () => ({ ShareProblemButton: () => null }));

import ProblemPage, { generateMetadata } from './page';

class NotFoundSignal extends Error {}

const dbRow = {
  id: 'cm1abcdefghijklmnopqrstu',
  slug: 'limits-of-sequences',
  title: 'Limits of Sequences',
  description: 'Find the limit of a sequence.',
  content: 'Compute the limit of a_n = (2n + 1) / n as n grows without bound.',
  difficulty: 'INTERMEDIATE',
  points: 20,
  estimatedTime: 10,
  topics: [
    { topic: { id: 'topic-calc', name: 'Calculus', slug: 'calculus', category: 'CALCULUS' } },
  ],
  hints: [
    { id: 'h1', order: 1, pointCost: 3 },
    { id: 'h2', order: 2, pointCost: 5 },
  ],
};

const visit = (id: string) => ProblemPage({ params: Promise.resolve({ id }) });

beforeEach(() => {
  solverProps.length = 0;
  managerMock.getProblemBySlug.mockReset().mockResolvedValue(null);
  managerMock.getProblemById.mockReset().mockResolvedValue(null);
  managerMock.getProblems.mockReset().mockResolvedValue({ problems: [], total: 0 });
  vi.mocked(notFound).mockImplementation(() => {
    throw new NotFoundSignal();
  });
});

describe('problem detail page', () => {
  it('renders a database problem reached by its slug', async () => {
    managerMock.getProblemBySlug.mockResolvedValue(dbRow);

    render(await visit(dbRow.slug));

    expect(managerMock.getProblemBySlug).toHaveBeenCalledWith(dbRow.slug);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Limits of Sequences');
    const props = solverProps[0];
    expect(props?.source).toBe('db');
    // The solver submits and requests hints by slug; hints carry no text
    expect(props?.problem.id).toBe(dbRow.slug);
    expect(props?.problem.statement).toBe(dbRow.content);
    expect(props?.problem.points).toBe(20);
    expect(props?.problem.hints).toEqual([
      { order: 1, text: '', reveals: 'approach', cost: 3 },
      { order: 2, text: '', reveals: 'approach', cost: 5 },
    ]);
    expect(props?.problem.solution.steps).toEqual([]);
  });

  it('renders a database problem reached by its row id', async () => {
    managerMock.getProblemById.mockResolvedValue(dbRow);

    render(await visit(dbRow.id));

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Limits of Sequences');
    expect(solverProps[0]?.problem.id).toBe(dbRow.slug);
  });

  it('lists database problems of the same topic as related, without the problem itself', async () => {
    managerMock.getProblemBySlug.mockResolvedValue(dbRow);
    managerMock.getProblems.mockResolvedValue({
      problems: [
        { ...dbRow, topics: dbRow.topics },
        {
          ...dbRow,
          id: 'cm2other',
          slug: 'squeeze-theorem',
          title: 'Squeeze Theorem',
          difficulty: 'ADVANCED',
        },
      ],
      total: 2,
    });

    render(await visit(dbRow.slug));

    expect(managerMock.getProblems).toHaveBeenCalledWith({ topicIds: ['topic-calc'], limit: 4 });
    const link = screen.getByRole('link', { name: /Squeeze Theorem/ });
    expect(link).toHaveAttribute('href', '/problems/squeeze-theorem');
    expect(link).toHaveTextContent('problems.difficulty.advanced');
    expect(screen.queryByRole('link', { name: /Limits of Sequences/ })).not.toBeInTheDocument();
    expect(solverProps[0]?.relatedProblemIds).toEqual(['squeeze-theorem']);
  });

  it('still renders a static bank problem by its bank id', async () => {
    render(await visit('calc-deriv-001'));

    const props = solverProps[0];
    expect(props?.source).toBe('bank');
    expect(props?.problem.id).toBe('calc-deriv-001');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(props?.problem.title ?? '');
  });

  it('calls notFound when neither the database nor the bank knows the param', async () => {
    await expect(visit('no-such-problem')).rejects.toBeInstanceOf(NotFoundSignal);
    expect(notFound).toHaveBeenCalled();
    expect(solverProps).toHaveLength(0);
  });
});

describe('problem detail metadata', () => {
  it('returns the bare database title; the root template adds the site name', async () => {
    managerMock.getProblemBySlug.mockResolvedValue(dbRow);

    const metadata = await generateMetadata({ params: Promise.resolve({ id: dbRow.slug }) });

    expect(metadata.title).toBe('Limits of Sequences');
    expect(metadata.description).toBe(dbRow.description);
  });

  it('returns a bare bank title', async () => {
    const metadata = await generateMetadata({ params: Promise.resolve({ id: 'calc-deriv-001' }) });

    expect(metadata.title).not.toMatch(/NextCalc/);
  });

  it('returns the translated not-found title, without the site name', async () => {
    const metadata = await generateMetadata({ params: Promise.resolve({ id: 'missing' }) });

    expect(metadata.title).toBe('problems.problemNotFound');
  });
});

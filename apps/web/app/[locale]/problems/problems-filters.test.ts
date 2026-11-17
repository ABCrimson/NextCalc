import { beforeEach, describe, expect, it, vi } from 'vitest';

const { topicFindMany } = vi.hoisted(() => ({ topicFindMany: vi.fn() }));

vi.mock('@nextcalc/database', () => ({ prisma: { topic: { findMany: topicFindMany } } }));

import {
  mathTopicForCategory,
  parseProblemsFilters,
  problemsQuery,
  toManagerFilters,
} from './problems-filters';

beforeEach(() => {
  topicFindMany.mockReset();
});

describe('parseProblemsFilters', () => {
  it('reads search, difficulty and topic, and drops unknown values', () => {
    expect(
      parseProblemsFilters({ search: '  limit ', difficulty: 'advanced', topic: 'calculus' }),
    ).toEqual({ search: 'limit', difficulty: 'advanced', topic: 'calculus' });
    expect(parseProblemsFilters({ search: '   ', difficulty: 'HARD', topic: 'astrology' })).toEqual(
      {},
    );
    expect(parseProblemsFilters({ difficulty: ['beginner', 'master'] })).toEqual({
      difficulty: 'beginner',
    });
  });

  it('caps the search term at 200 characters', () => {
    expect(parseProblemsFilters({ search: 'x'.repeat(500) }).search).toHaveLength(200);
  });
});

describe('problemsQuery', () => {
  it('keeps the filters in page links', () => {
    expect(problemsQuery({ search: 'a b', topic: 'calculus' }, 2)).toBe(
      '?search=a+b&topic=calculus&page=2',
    );
    expect(problemsQuery({}, 1)).toBe('?page=1');
    expect(problemsQuery({})).toBe('');
  });
});

describe('toManagerFilters', () => {
  it('maps difficulty to the Prisma enum and passes search through', async () => {
    await expect(toManagerFilters({ search: 'lim', difficulty: 'master' })).resolves.toEqual({
      search: 'lim',
      difficulty: 'MASTER',
    });
    expect(topicFindMany).not.toHaveBeenCalled();
  });

  it('resolves a topic to the ids of topics with that slug or a mapped category', async () => {
    topicFindMany.mockResolvedValue([{ id: 't1' }, { id: 't2' }]);

    await expect(toManagerFilters({ topic: 'complex-analysis' })).resolves.toEqual({
      topicIds: ['t1', 't2'],
    });
    expect(topicFindMany).toHaveBeenCalledWith({
      where: { OR: [{ slug: 'complex-analysis' }, { category: { in: ['ANALYSIS'] } }] },
      select: { id: true },
    });
  });

  it('yields null when no topic matches, so no problem is listed', async () => {
    topicFindMany.mockResolvedValue([]);

    await expect(toManagerFilters({ topic: 'calculus' })).resolves.toBeNull();
  });
});

describe('mathTopicForCategory', () => {
  it('maps categories with a counterpart and leaves the rest out', () => {
    expect(mathTopicForCategory('NUMBER_THEORY')).toBe('number-theory');
    expect(mathTopicForCategory('QUANTUM')).toBeUndefined();
  });
});

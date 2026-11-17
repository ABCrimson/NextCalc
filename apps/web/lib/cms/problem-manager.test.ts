import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, unknown>;

interface RelationArgs {
  where?: Row;
  select?: Record<string, boolean>;
}

interface FindArgs {
  where: Row;
  omit?: Record<string, boolean>;
  include?: Record<string, boolean | RelationArgs>;
}

const { prismaMock, row } = vi.hoisted(() => ({
  prismaMock: {
    problem: { findUnique: vi.fn(), update: vi.fn(), count: vi.fn(), groupBy: vi.fn() },
    topic: { count: vi.fn() },
  },
  row: {} as Row,
}));

vi.mock('@nextcalc/database', () => ({ prisma: prismaMock }));

import { ProblemManager } from './problem-manager';

/** Applies the where/omit/include/select subset these queries use, as Prisma would. */
function project({ where, omit, include }: FindArgs): Row | null {
  const matches = Object.entries(where).every(([key, value]) => row[key] === value);
  if (!matches) return null;
  const result: Row = {};
  for (const [key, value] of Object.entries(row)) {
    if (Array.isArray(value)) continue;
    if (omit?.[key]) continue;
    result[key] = value;
  }
  for (const [relation, args] of Object.entries(include ?? {})) {
    let items = (row[relation] as Row[] | undefined) ?? [];
    if (typeof args === 'object') {
      const filter = args.where ?? {};
      items = items.filter((item) => Object.entries(filter).every(([k, v]) => item[k] === v));
      const select = args.select;
      if (select) {
        items = items.map((item) =>
          Object.fromEntries(Object.keys(select).map((k) => [k, item[k]])),
        );
      }
    }
    result[relation] = items;
  }
  return result;
}

beforeEach(() => {
  for (const key of Object.keys(row)) delete row[key];
  Object.assign(row, {
    id: 'cuid-1',
    slug: 'limits-1',
    title: 'A limit',
    solution: 'The limit is 4 because ...',
    solutionCode: 'print(4)',
    deletedAt: null,
    topics: [],
    examples: [],
    hints: [{ id: 'h1', order: 1, pointCost: 5, content: 'Factor the numerator' }],
    testCases: [
      { id: 't1', input: 'x->2', expected: '4', isHidden: false, order: 1 },
      { id: 't2', input: 'x->3', expected: '6', isHidden: true, order: 2 },
    ],
  });
  prismaMock.problem.findUnique.mockImplementation(async (args: FindArgs) => project(args));
  prismaMock.problem.update.mockResolvedValue({});
});

describe.each([
  [
    'getProblemBySlug',
    (key: { slug: string; id: string }, admin?: boolean) =>
      ProblemManager.getProblemBySlug(key.slug, admin),
  ],
  [
    'getProblemById',
    (key: { slug: string; id: string }, admin?: boolean) =>
      ProblemManager.getProblemById(key.id, admin),
  ],
] as const)('ProblemManager.%s', (_name, load) => {
  it('leaves the answer key out of the public projection', async () => {
    const problem = (await load({ slug: 'limits-1', id: 'cuid-1' })) as Row | null;

    expect(problem).not.toBeNull();
    expect(problem).not.toHaveProperty('solution');
    expect(problem).not.toHaveProperty('solutionCode');
    expect(problem?.['hints']).toEqual([{ id: 'h1', order: 1, pointCost: 5 }]);
    expect(problem?.['testCases']).toEqual([{ id: 't1', input: 'x->2', order: 1 }]);
  });

  it('gives admins the full answer key', async () => {
    const problem = (await load({ slug: 'limits-1', id: 'cuid-1' }, true)) as Row | null;

    expect(problem?.['solution']).toBe('The limit is 4 because ...');
    expect(problem?.['hints']).toEqual([
      { id: 'h1', order: 1, pointCost: 5, content: 'Factor the numerator' },
    ]);
    const testCases = (problem?.['testCases'] ?? []) as Row[];
    expect(testCases.map((tc) => tc['expected'])).toEqual(['4', '6']);
  });
});

describe('ProblemManager popularity', () => {
  it('reads a problem without writing to it', async () => {
    await ProblemManager.getProblemBySlug('limits-1');
    await ProblemManager.getProblemBySlug('limits-1', true);
    await ProblemManager.getProblemById('cuid-1');

    expect(prismaMock.problem.update).not.toHaveBeenCalled();
  });

  it('counts a view only when recordProblemView is called', async () => {
    await ProblemManager.recordProblemView('cuid-1');

    expect(prismaMock.problem.update).toHaveBeenCalledTimes(1);
    expect(prismaMock.problem.update).toHaveBeenCalledWith({
      where: { id: 'cuid-1' },
      data: { popularity: { increment: 1 } },
      select: { id: true },
    });
  });
});

describe('ProblemManager.getCatalogueStats', () => {
  it('counts live problems, the topics they use and their difficulty levels', async () => {
    prismaMock.problem.count.mockResolvedValue(250);
    prismaMock.topic.count.mockResolvedValue(12);
    prismaMock.problem.groupBy.mockResolvedValue([
      { difficulty: 'BEGINNER' },
      { difficulty: 'INTERMEDIATE' },
      { difficulty: 'MASTER' },
    ]);

    await expect(ProblemManager.getCatalogueStats()).resolves.toEqual({
      problems: 250,
      topics: 12,
      difficulties: 3,
    });
    expect(prismaMock.problem.count).toHaveBeenCalledWith({ where: { deletedAt: null } });
    expect(prismaMock.topic.count).toHaveBeenCalledWith({
      where: { problems: { some: { problem: { deletedAt: null } } } },
    });
    expect(prismaMock.problem.groupBy).toHaveBeenCalledWith({
      by: ['difficulty'],
      where: { deletedAt: null },
    });
  });
});

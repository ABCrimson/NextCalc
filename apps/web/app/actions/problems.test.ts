import { getProblem as getBankProblem } from '@nextcalc/math-engine/problems';
import { beforeEach, describe, expect, it, vi } from 'vitest';

interface StoredTestCase {
  expected: string;
  isHidden: boolean;
  order: number;
}

interface StoredProblem {
  id: string;
  slug: string;
  points: number;
  deletedAt: Date | null;
  testCases: StoredTestCase[];
  topics: Array<{ topicId: string; topic: { slug: string } }>;
  hints: Array<{ pointCost: number }>;
}

const { prismaMock, authMock, rows } = vi.hoisted(() => ({
  prismaMock: {
    $transaction: vi.fn(),
    $queryRaw: vi.fn(),
    problem: { findFirst: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
    hint: { findFirst: vi.fn() },
    hintReveal: { findMany: vi.fn(), upsert: vi.fn() },
    attempt: { create: vi.fn(), findFirst: vi.fn() },
    userProgress: { update: vi.fn(), upsert: vi.fn() },
    topicProgress: { upsert: vi.fn() },
    favorite: { findUnique: vi.fn(), create: vi.fn(), delete: vi.fn() },
  },
  authMock: vi.fn(),
  rows: [] as StoredProblem[],
}));

vi.mock('@nextcalc/database', () => ({ prisma: prismaMock }));
vi.mock('@/lib/learning/user-progress', () => ({
  // The real helper is a server-only module; this one forwards to the same upsert.
  getOrCreateUserProgress: (userId: string) =>
    prismaMock.userProgress.upsert({ where: { userId }, update: {}, create: { userId } }),
}));
vi.mock('@/auth', () => ({ auth: authMock }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

import { revalidatePath } from 'next/cache';
import { requestHint, submitAnswer, toggleFavorite } from './problems';

interface ProblemQuery {
  where: {
    id?: string;
    slug?: string;
    deletedAt?: null;
    OR?: Array<{ id?: string; slug?: string }>;
  };
  include?: { testCases?: { where?: { isHidden?: boolean } } };
}

/** Applies the parts of a Prisma problem query these actions use to the fixture rows. */
function queryRows({ where, include }: ProblemQuery): StoredProblem | null {
  const matches = (row: StoredProblem, key: { id?: string; slug?: string }) =>
    (key.id === undefined || row.id === key.id) &&
    (key.slug === undefined || row.slug === key.slug);
  const row = rows.find(
    (r) =>
      (where.OR ? where.OR.some((key) => matches(r, key)) : matches(r, where)) &&
      (where.deletedAt !== null || r.deletedAt === null),
  );
  if (!row) return null;
  const hidden = include?.testCases?.where?.isHidden;
  return {
    ...row,
    testCases: row.testCases.filter((tc) => hidden === undefined || tc.isHidden === hidden),
  };
}

function form(entries: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [key, value] of Object.entries(entries)) fd.set(key, value);
  return fd;
}

function storedProblem(overrides: Partial<StoredProblem> = {}): StoredProblem {
  return {
    id: 'cuid-1',
    slug: 'stored-problem',
    points: 20,
    deletedAt: null,
    testCases: [{ expected: '4', isHidden: false, order: 1 }],
    topics: [],
    hints: [],
    ...overrides,
  };
}

beforeEach(() => {
  rows.length = 0;
  authMock.mockResolvedValue({ user: { id: 'user-1' } });
  prismaMock.problem.findFirst.mockImplementation(async (q: ProblemQuery) => queryRows(q));
  prismaMock.problem.findUnique.mockImplementation(async (q: ProblemQuery) => queryRows(q));
  prismaMock.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) =>
    fn(prismaMock),
  );
  prismaMock.problem.update.mockResolvedValue({});
  prismaMock.userProgress.upsert.mockResolvedValue({ id: 'progress-1' });
  prismaMock.userProgress.update.mockResolvedValue({});
  prismaMock.attempt.create.mockResolvedValue({ id: 'attempt-1' });
  prismaMock.attempt.findFirst.mockResolvedValue(null);
  prismaMock.hintReveal.findMany.mockResolvedValue([]);
  prismaMock.hintReveal.upsert.mockResolvedValue({});
});

describe('submitAnswer grading source', () => {
  it('grades a static-bank problem against its bank answer when no database row exists', async () => {
    const bank = getBankProblem('calc-deriv-001');
    expect(bank?.solution.answer).toBe('2x + 3');

    const right = await submitAnswer(
      { success: false },
      form({ problemId: 'calc-deriv-001', answer: '3 + 2*x' }),
    );
    expect(right.success).toBe(true);
    expect(right.data?.correct).toBe(true);
    // Bank problems have no database row, so nothing is stored or credited
    expect(right.data?.saved).toBe(false);
    expect(prismaMock.attempt.create).not.toHaveBeenCalled();

    const wrong = await submitAnswer(
      { success: false },
      form({ problemId: 'calc-deriv-001', answer: '2x' }),
    );
    expect(wrong.success).toBe(true);
    expect(wrong.data?.correct).toBe(false);
  });

  it('finds a stored problem by slug and records the attempt under its row id', async () => {
    rows.push(storedProblem({ slug: 'calc-deriv-001', testCases: [] }));
    rows[0]?.testCases.push({ expected: '2*x + 3', isHidden: false, order: 1 });

    const result = await submitAnswer(
      { success: false },
      form({ problemId: 'calc-deriv-001', answer: '2x + 3' }),
    );

    expect(result.success).toBe(true);
    expect(result.data?.correct).toBe(true);
    expect(result.data?.saved).toBe(true);
    const created = prismaMock.attempt.create.mock.calls[0]?.[0] as {
      data: { problemId: string };
    };
    expect(created.data.problemId).toBe('cuid-1');
  });

  it('reports an unknown id as not found', async () => {
    const result = await submitAnswer(
      { success: false },
      form({ problemId: 'no-such-problem', answer: '1' }),
    );
    expect(result).toMatchObject({ success: false, code: 'NOT_FOUND' });
  });
});

describe('submitAnswer test cases', () => {
  it('refuses to mark any answer correct when the problem has no test cases', async () => {
    rows.push(storedProblem({ testCases: [] }));

    const result = await submitAnswer(
      { success: false },
      form({ problemId: 'cuid-1', answer: 'anything at all' }),
    );

    expect(result).toMatchObject({ success: false, code: 'NOT_AUTO_GRADED' });
    expect(prismaMock.attempt.create).not.toHaveBeenCalled();
    expect(prismaMock.userProgress.update).not.toHaveBeenCalled();
  });

  it('grades against hidden test cases too', async () => {
    rows.push(storedProblem({ testCases: [{ expected: '4', isHidden: true, order: 1 }] }));

    const wrong = await submitAnswer(
      { success: false },
      form({ problemId: 'cuid-1', answer: '5' }),
    );
    expect(wrong.success).toBe(true);
    expect(wrong.data?.correct).toBe(false);

    const right = await submitAnswer(
      { success: false },
      form({ problemId: 'cuid-1', answer: '4' }),
    );
    expect(right.data?.correct).toBe(true);
  });
});

describe('requestHint', () => {
  it('serves a static-bank hint when the problem has no database row', async () => {
    prismaMock.hint.findFirst.mockResolvedValue(null);
    const bankHint = getBankProblem('calc-deriv-001')?.hints[0];

    const result = await requestHint(
      { success: false },
      form({ problemId: 'calc-deriv-001', hintOrder: '1' }),
    );

    expect(result.success).toBe(true);
    expect(result.data).toEqual({ content: bankHint?.text, pointCost: bankHint?.cost, order: 1 });
  });

  it('looks a stored problem up by slug before loading its hint', async () => {
    rows.push(storedProblem({ slug: 'stored-slug' }));
    prismaMock.hint.findFirst.mockResolvedValue({ content: 'Try 2+2', pointCost: 5, order: 1 });

    await requestHint({ success: false }, form({ problemId: 'stored-slug', hintOrder: '1' }));

    const query = prismaMock.hint.findFirst.mock.calls[0]?.[0] as {
      where: { problemId: string };
    };
    expect(query.where.problemId).toBe('cuid-1');
  });

  it('records a stored hint reveal once per user and hint', async () => {
    rows.push(storedProblem({ slug: 'stored-slug' }));
    prismaMock.hint.findFirst.mockResolvedValue({
      id: 'hint-1',
      content: 'Try 2+2',
      pointCost: 5,
      order: 1,
    });

    const result = await requestHint(
      { success: false },
      form({ problemId: 'stored-slug', hintOrder: '1' }),
    );

    expect(result).toEqual({
      success: true,
      data: { content: 'Try 2+2', pointCost: 5, order: 1 },
    });
    expect(prismaMock.hintReveal.upsert).toHaveBeenCalledWith({
      where: { userProgressId_hintId: { userProgressId: 'progress-1', hintId: 'hint-1' } },
      update: {},
      create: { userProgressId: 'progress-1', problemId: 'cuid-1', hintId: 'hint-1' },
    });
  });

  it('refuses a missing stored hint without recording a reveal', async () => {
    rows.push(storedProblem({ slug: 'stored-slug' }));
    prismaMock.hint.findFirst.mockResolvedValue(null);

    const result = await requestHint(
      { success: false },
      form({ problemId: 'stored-slug', hintOrder: '7' }),
    );

    expect(result).toEqual({ success: false, error: 'Hint not found' });
    expect(prismaMock.hintReveal.upsert).not.toHaveBeenCalled();
  });
});

describe('submitAnswer hardening', () => {
  it('refuses an oversized answer before grading it', async () => {
    rows.push(storedProblem());

    const result = await submitAnswer(
      { success: false },
      form({ problemId: 'cuid-1', answer: '1+'.repeat(1000) }),
    );

    expect(result.success).toBe(false);
    expect(prismaMock.attempt.create).not.toHaveBeenCalled();
  });

  it('prices the hint penalty from the stored reveals, ignoring the client-reported count', async () => {
    rows.push(storedProblem({ points: 20, hints: [{ pointCost: 3 }, { pointCost: 4 }] }));
    prismaMock.hintReveal.findMany.mockResolvedValue([
      { hint: { pointCost: 3 } },
      { hint: { pointCost: 4 } },
    ]);

    // The client claims no hints; the two stored reveals still cost 3 + 4 points
    const result = await submitAnswer(
      { success: false },
      form({ problemId: 'cuid-1', answer: '4', hintsUsed: '0' }),
    );

    expect(result.data?.pointsEarned).toBe(13);
    const created = prismaMock.attempt.create.mock.calls[0]?.[0] as {
      data: { hintsUsed: number; pointsEarned: number };
    };
    expect(created.data.hintsUsed).toBe(2);
    expect(created.data.pointsEarned).toBe(13);
    expect(prismaMock.hintReveal.findMany).toHaveBeenCalledWith({
      where: { userProgressId: 'progress-1', problemId: 'cuid-1' },
      select: { hint: { select: { pointCost: true } } },
    });
  });

  it('charges no penalty without stored reveals, whatever count the client reports', async () => {
    rows.push(storedProblem({ points: 20, hints: [{ pointCost: 3 }, { pointCost: 4 }] }));

    const result = await submitAnswer(
      { success: false },
      form({ problemId: 'cuid-1', answer: '4', hintsUsed: '99' }),
    );

    expect(result.data?.pointsEarned).toBe(20);
    const created = prismaMock.attempt.create.mock.calls[0]?.[0] as {
      data: { hintsUsed: number };
    };
    expect(created.data.hintsUsed).toBe(0);
  });

  it('never earns fewer than zero points when the reveals cost more than the problem is worth', async () => {
    rows.push(storedProblem({ points: 5 }));
    prismaMock.hintReveal.findMany.mockResolvedValue([
      { hint: { pointCost: 4 } },
      { hint: { pointCost: 4 } },
    ]);

    const result = await submitAnswer(
      { success: false },
      form({ problemId: 'cuid-1', answer: '4' }),
    );

    expect(result.data?.pointsEarned).toBe(0);
  });

  it('credits concurrent correct submissions exactly once', async () => {
    rows.push(storedProblem());
    // In-memory attempts, and a $transaction that serialises like the row lock
    const attempts: Array<{
      id: string;
      userProgressId: string;
      problemId: string;
      correct: boolean;
    }> = [];
    prismaMock.attempt.create.mockImplementation(
      async ({ data }: { data: (typeof attempts)[number] }) => {
        await Promise.resolve();
        const attempt = { ...data, id: `attempt-${attempts.length + 1}` };
        attempts.push(attempt);
        return attempt;
      },
    );
    prismaMock.attempt.findFirst.mockImplementation(
      async ({
        where,
      }: {
        where: Partial<(typeof attempts)[number]> & { id?: { not: string } };
      }) => {
        await Promise.resolve();
        return (
          attempts.find(
            (a) =>
              a.userProgressId === where.userProgressId &&
              a.problemId === where.problemId &&
              a.correct === where.correct &&
              a.id !== where.id?.not,
          ) ?? null
        );
      },
    );
    let lock = Promise.resolve();
    prismaMock.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) => {
      const previous = lock;
      let release = () => {};
      lock = new Promise<void>((resolve) => {
        release = resolve;
      });
      await previous;
      try {
        return await fn(prismaMock);
      } finally {
        release();
      }
    });

    const submit = () =>
      submitAnswer({ success: false }, form({ problemId: 'cuid-1', answer: '4' }));
    const results = await Promise.all([submit(), submit()]);

    expect(results.every((r) => r.data?.correct)).toBe(true);
    expect(attempts).toHaveLength(2);
    expect(prismaMock.userProgress.update).toHaveBeenCalledTimes(1);
    // The progress row is locked before the first-solve lookup
    const lockOrder = prismaMock.$queryRaw.mock.invocationCallOrder[0] ?? 0;
    const lookupOrder = prismaMock.attempt.findFirst.mock.invocationCallOrder[0] ?? 0;
    expect(lockOrder).toBeGreaterThan(0);
    expect(lockOrder).toBeLessThan(lookupOrder);
  });
});

describe('toggleFavorite', () => {
  const toggle = () => {
    const fd = new FormData();
    fd.set('problemId', 'p-1');
    return toggleFavorite({ success: false }, fd);
  };

  it('revalidates the localized problems page when a favourite is added', async () => {
    vi.mocked(revalidatePath).mockClear();
    prismaMock.favorite.findUnique.mockResolvedValue(null);
    prismaMock.favorite.create.mockResolvedValue({ id: 'fav-1' });

    expect(await toggle()).toEqual({ success: true, data: { isFavorite: true } });
    expect(revalidatePath).toHaveBeenCalledExactlyOnceWith('/[locale]/problems', 'page');
  });

  it('revalidates the same page when a favourite is removed', async () => {
    vi.mocked(revalidatePath).mockClear();
    prismaMock.favorite.findUnique.mockResolvedValue({ id: 'fav-1' });
    prismaMock.favorite.delete.mockResolvedValue({ id: 'fav-1' });

    expect(await toggle()).toEqual({ success: true, data: { isFavorite: false } });
    expect(revalidatePath).toHaveBeenCalledExactlyOnceWith('/[locale]/problems', 'page');
  });
});

describe("the 'use server' module surface", () => {
  it('exports no helper that trusts a caller-supplied user id', async () => {
    // Every export of a 'use server' module is a callable Server Action.
    expect(Object.keys(await import('./problems'))).not.toContain('getOrCreateUserProgress');
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';

const { prismaMock, authMock } = vi.hoisted(() => ({
  prismaMock: {
    practiceSession: { findUnique: vi.fn(), update: vi.fn(), updateMany: vi.fn(), create: vi.fn() },
    attempt: { aggregate: vi.fn(), count: vi.fn(), create: vi.fn(), findFirst: vi.fn() },
    userProgress: { update: vi.fn(), upsert: vi.fn() },
    topic: { findUnique: vi.fn() },
    topicProgress: { upsert: vi.fn() },
    problem: { findUnique: vi.fn() },
    $transaction: vi.fn(async (fn: (tx: unknown) => unknown) => fn(prismaMock)),
    $queryRaw: vi.fn(),
  },
  authMock: vi.fn(),
}));

vi.mock('@nextcalc/database', () => ({ prisma: prismaMock }));
vi.mock('@/lib/learning/user-progress', () => ({
  // The real helper is a server-only module; this one forwards to the same upsert.
  getOrCreateUserProgress: (userId: string) =>
    prismaMock.userProgress.upsert({ where: { userId }, update: {}, create: { userId } }),
}));
vi.mock('@/auth', () => ({ auth: authMock }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

import { PracticeSessionCompleteSchema } from '@/lib/validations/learning';
import { completePracticeSession, savePracticeAttempt } from './practice';

const USER_ID = 'user-1';
const PROGRESS_ID = 'progress-1';
const SESSION_ID = 'session-1';
const NOW = new Date('2026-11-16T12:00:00Z');

function form(entries: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [key, value] of Object.entries(entries)) fd.set(key, value);
  return fd;
}

function storedSession(overrides: Partial<{ createdAt: Date; completedAt: Date | null }> = {}) {
  return {
    id: SESSION_ID,
    userProgressId: PROGRESS_ID,
    createdAt: overrides.createdAt ?? new Date(NOW.getTime() - 60_000),
    completedAt: overrides.completedAt ?? null,
    userProgress: { userId: USER_ID },
  };
}

/** Points credited to the user's totals by the last completion, or null when none. */
function creditedPoints(): number | null {
  const call = prismaMock.userProgress.update.mock.calls.at(-1)?.[0] as
    | { data: { totalPoints: { increment: number } } }
    | undefined;
  return call ? call.data.totalPoints.increment : null;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  authMock.mockResolvedValue({ user: { id: USER_ID } });
  prismaMock.userProgress.upsert.mockResolvedValue({ id: PROGRESS_ID, userId: USER_ID });
  prismaMock.practiceSession.updateMany.mockResolvedValue({ count: 1 });
  prismaMock.attempt.aggregate.mockResolvedValue({
    _sum: { pointsEarned: null },
    _count: { _all: 0 },
  });
  prismaMock.attempt.count.mockResolvedValue(0);
  prismaMock.attempt.findFirst.mockResolvedValue(null);
  prismaMock.attempt.create.mockResolvedValue({ id: 'attempt-1' });
  prismaMock.userProgress.update.mockResolvedValue({});
  prismaMock.topic.findUnique.mockResolvedValue(null);
});

describe('completePracticeSession', () => {
  it('ignores a client-asserted pointsEarned and credits 10 per self-reported correct answer', async () => {
    prismaMock.practiceSession.findUnique.mockResolvedValue(storedSession());

    const result = await completePracticeSession(
      { success: false },
      form({
        sessionId: SESSION_ID,
        score: '1',
        accuracy: '1',
        bestStreak: '3',
        totalTime: '30',
        pointsEarned: '2147483647',
        correctCount: '3',
      }),
    );

    expect(result.success).toBe(true);
    expect(creditedPoints()).toBe(30);
    expect(result.data?.pointsEarned).toBe(30);
  });

  it('caps self-reported correct answers at one per elapsed second of the session', async () => {
    prismaMock.practiceSession.findUnique.mockResolvedValue(
      storedSession({ createdAt: new Date(NOW.getTime() - 5_000) }),
    );

    await completePracticeSession(
      { success: false },
      form({
        sessionId: SESSION_ID,
        score: '1',
        accuracy: '1',
        bestStreak: '400',
        totalTime: '9999',
        pointsEarned: '10000',
        correctCount: '1000',
      }),
    );

    expect(creditedPoints()).toBe(50);
    const finalised = prismaMock.practiceSession.updateMany.mock.calls.at(-1)?.[0] as {
      data: { totalTime: number; bestStreak: number };
    };
    expect(finalised.data.totalTime).toBe(5);
    expect(finalised.data.bestStreak).toBe(5);
  });

  it('credits the server-recorded attempt points when the session has graded attempts', async () => {
    prismaMock.practiceSession.findUnique.mockResolvedValue(storedSession());
    prismaMock.attempt.aggregate.mockResolvedValue({
      _sum: { pointsEarned: 25 },
      _count: { _all: 4 },
    });
    prismaMock.attempt.count.mockResolvedValue(2);

    const result = await completePracticeSession(
      { success: false },
      form({
        sessionId: SESSION_ID,
        score: '1',
        accuracy: '1',
        bestStreak: '2',
        totalTime: '30',
        pointsEarned: '999',
        correctCount: '4',
      }),
    );

    expect(creditedPoints()).toBe(25);
    expect(result.data?.accuracy).toBe(50);
  });

  it('refuses to complete a session that is already completed', async () => {
    prismaMock.practiceSession.findUnique.mockResolvedValue(
      storedSession({ completedAt: new Date(NOW.getTime() - 1_000) }),
    );

    const result = await completePracticeSession(
      { success: false },
      form({
        sessionId: SESSION_ID,
        score: '1',
        accuracy: '1',
        bestStreak: '1',
        totalTime: '10',
        pointsEarned: '10',
        correctCount: '1',
      }),
    );

    expect(result.success).toBe(false);
    expect(prismaMock.userProgress.update).not.toHaveBeenCalled();
  });

  it('credits nothing when a concurrent completion finalised the session first', async () => {
    prismaMock.practiceSession.findUnique.mockResolvedValue(storedSession());
    prismaMock.practiceSession.updateMany.mockResolvedValue({ count: 0 });

    const result = await completePracticeSession(
      { success: false },
      form({
        sessionId: SESSION_ID,
        score: '1',
        accuracy: '1',
        bestStreak: '1',
        totalTime: '10',
        pointsEarned: '10',
        correctCount: '1',
      }),
    );

    expect(result.success).toBe(false);
    expect(prismaMock.userProgress.update).not.toHaveBeenCalled();
    const guard = prismaMock.practiceSession.updateMany.mock.calls.at(-1)?.[0] as {
      where: { id: string; completedAt: null };
    };
    expect(guard.where).toEqual({ id: SESSION_ID, completedAt: null });
  });
});

describe('PracticeSessionCompleteSchema', () => {
  it('takes accuracy as a percentage in [0, 100]', () => {
    const base = { sessionId: SESSION_ID, bestStreak: '0', totalTime: '0' };
    expect(PracticeSessionCompleteSchema.parse({ ...base, accuracy: '80' }).accuracy).toBe(80);
    expect(() => PracticeSessionCompleteSchema.parse({ ...base, accuracy: '100.5' })).toThrow();
    expect(() => PracticeSessionCompleteSchema.parse({ ...base, accuracy: '-1' })).toThrow();
  });
});

describe('savePracticeAttempt', () => {
  const problem = {
    points: 15,
    topics: [{ topicId: 'topic-1', topic: { slug: 'derivatives' } }],
    testCases: [{ expected: '2*x' }],
  };

  it('grades the answer on the server and ignores a client-asserted "correct"', async () => {
    prismaMock.problem.findUnique.mockResolvedValue(problem);
    prismaMock.practiceSession.findUnique.mockResolvedValue({
      userProgressId: PROGRESS_ID,
      completedAt: null,
    });

    const result = await savePracticeAttempt(
      { success: false },
      form({ sessionId: SESSION_ID, problemId: 'p1', answer: '3*x', correct: 'true' }),
    );

    expect(result.success).toBe(true);
    expect(result.data?.correct).toBe(false);
    expect(result.data?.pointsEarned).toBe(0);
    expect(prismaMock.topicProgress.upsert).not.toHaveBeenCalled();
  });

  it('accepts an equivalent form of the expected answer', async () => {
    prismaMock.problem.findUnique.mockResolvedValue(problem);
    prismaMock.practiceSession.findUnique.mockResolvedValue({
      userProgressId: PROGRESS_ID,
      completedAt: null,
    });

    const result = await savePracticeAttempt(
      { success: false },
      form({ sessionId: SESSION_ID, problemId: 'p1', answer: 'x + x' }),
    );

    expect(result.data?.correct).toBe(true);
    expect(result.data?.pointsEarned).toBe(15);
  });

  it('refuses to grade a problem without test cases instead of marking it correct', async () => {
    prismaMock.problem.findUnique.mockResolvedValue({ ...problem, testCases: [] });

    const result = await savePracticeAttempt(
      { success: false },
      form({ problemId: 'p1', answer: 'anything' }),
    );

    expect(result).toEqual({ success: false, error: 'This problem is not auto-graded' });
    expect(prismaMock.attempt.create).not.toHaveBeenCalled();
    const query = prismaMock.problem.findUnique.mock.calls[0]?.[0] as {
      select: { testCases: { where?: unknown } };
    };
    // Hidden test cases grade too
    expect(query.select.testCases.where).toBeUndefined();
  });

  it('credits a problem once per user', async () => {
    prismaMock.problem.findUnique.mockResolvedValue(problem);
    prismaMock.practiceSession.findUnique.mockResolvedValue({
      userProgressId: PROGRESS_ID,
      completedAt: null,
    });
    prismaMock.attempt.findFirst.mockResolvedValue({ id: 'earlier-correct' });

    const result = await savePracticeAttempt(
      { success: false },
      form({ sessionId: SESSION_ID, problemId: 'p1', answer: '2*x' }),
    );

    expect(result.data?.correct).toBe(true);
    expect(result.data?.pointsEarned).toBe(0);
    expect(prismaMock.topicProgress.upsert).not.toHaveBeenCalled();
    expect(prismaMock.attempt.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userProgressId: PROGRESS_ID, problemId: 'p1', correct: true },
      }),
    );
    const lockOrder = prismaMock.$queryRaw.mock.invocationCallOrder[0];
    const lookupOrder = prismaMock.attempt.findFirst.mock.invocationCallOrder[0];
    expect(lockOrder).toBeDefined();
    expect(lookupOrder).toBeDefined();
    expect(lockOrder ?? 0).toBeLessThan(lookupOrder ?? 0);
  });

  it('rejects an unknown problem id without awarding points', async () => {
    prismaMock.problem.findUnique.mockResolvedValue(null);
    prismaMock.practiceSession.findUnique.mockResolvedValue({
      userProgressId: PROGRESS_ID,
      completedAt: null,
    });

    const result = await savePracticeAttempt(
      { success: false },
      form({ sessionId: SESSION_ID, problemId: 'calc-deriv-001', answer: '2', correct: 'true' }),
    );

    expect(result.success).toBe(false);
    expect(prismaMock.attempt.create).not.toHaveBeenCalled();
  });

  it('rejects attempts on a completed session', async () => {
    prismaMock.problem.findUnique.mockResolvedValue(problem);
    prismaMock.practiceSession.findUnique.mockResolvedValue({
      userProgressId: PROGRESS_ID,
      completedAt: new Date(NOW.getTime() - 1_000),
    });

    const result = await savePracticeAttempt(
      { success: false },
      form({ sessionId: SESSION_ID, problemId: 'p1', answer: '2*x' }),
    );

    expect(result.success).toBe(false);
    expect(prismaMock.attempt.create).not.toHaveBeenCalled();
  });
});

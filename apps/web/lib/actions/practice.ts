'use server';

/**
 * Server Actions for Practice Mode Persistence
 *
 * - startPracticeSession: eagerly creates a PracticeSession when the user clicks Start
 * - savePracticeAttempt: grades and saves each answer during a session (lazy-creates the
 *   session); a problem earns points once per user, on its first correct answer
 * - completePracticeSession: finalises a session once and credits server-computed points
 */

import { prisma } from '@nextcalc/database';
import { auth } from '@/auth';
import type { ActionResult } from '@/lib/actions/types';
import { gradeProblemAnswer } from '@/lib/learning/grading';
import { getOrCreateUserProgress } from '@/lib/learning/user-progress';
import { PracticeAttemptSchema, PracticeSessionCompleteSchema } from '@/lib/validations/learning';

/**
 * Points per correct answer in a session without graded Attempt rows (drill
 * and the static-bank practice page), where correctness is self-reported.
 */
const SELF_REPORTED_POINTS_PER_CORRECT = 10;

// ---------------------------------------------------------------------------
// savePracticeAttempt
// ---------------------------------------------------------------------------

export interface PracticeAttemptResult {
  sessionId: string;
  attemptId: string;
  correct: boolean;
  pointsEarned: number;
}

export async function savePracticeAttempt(
  _prevState: ActionResult<PracticeAttemptResult>,
  formData: FormData,
): Promise<ActionResult<PracticeAttemptResult>> {
  try {
    const raw = Object.fromEntries(formData.entries());
    // Optional boolean fields need manual coercion from FormData strings
    const parsed = PracticeAttemptSchema.parse({
      ...raw,
      ...(raw['adaptive'] !== undefined ? { adaptive: raw['adaptive'] === 'true' } : {}),
    });

    const session = await auth();
    if (!session?.user?.id) {
      return { success: false, error: 'Sign in to save practice progress' };
    }

    // Grade against all of the stored problem's test cases, hidden ones
    // included; an unknown id or a problem without test cases earns nothing
    const problem = await prisma.problem.findUnique({
      where: { id: parsed.problemId },
      select: {
        points: true,
        testCases: { select: { expected: true } },
        topics: { select: { topicId: true, topic: { select: { slug: true } } } },
      },
    });
    if (!problem) {
      return { success: false, error: 'Problem not found' };
    }
    const correct = gradeProblemAnswer(parsed.answer, problem);
    if (correct === null) {
      return { success: false, error: 'This problem is not auto-graded' };
    }

    const userProgress = await getOrCreateUserProgress(session.user.id);

    // Lazy-create PracticeSession on first attempt
    let sessionId = parsed.sessionId;

    // Verify the session belongs to this user and is still open
    if (sessionId) {
      const existing = await prisma.practiceSession.findUnique({
        where: { id: sessionId },
        select: { userProgressId: true, completedAt: true },
      });
      if (
        !existing ||
        existing.userProgressId !== userProgress.id ||
        existing.completedAt !== null
      ) {
        return { success: false, error: 'Invalid session' };
      }
    }

    if (!sessionId) {
      const practiceSession = await prisma.practiceSession.create({
        data: {
          userProgressId: userProgress.id,
          ...(parsed.topic ? { topic: parsed.topic } : {}),
          ...(parsed.difficulty ? { difficulty: parsed.difficulty } : {}),
          questionCount: parsed.questionCount,
          ...(parsed.timeLimit !== undefined ? { timeLimit: parsed.timeLimit } : {}),
          adaptive: parsed.adaptive,
        },
      });
      sessionId = practiceSession.id;
    }

    // A problem earns points and topic credit once per user, on its first
    // correct answer ever (as submitAnswer does). The row lock on the user's
    // progress serialises concurrent submissions, so parallel correct answers
    // cannot each see "not yet credited".
    const practiceSessionId = sessionId;
    const { attempt, credited, pointsEarned } = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM user_progress WHERE id = ${userProgress.id} FOR UPDATE`;
      const previous = correct
        ? await tx.attempt.findFirst({
            where: { userProgressId: userProgress.id, problemId: parsed.problemId, correct: true },
            select: { id: true },
          })
        : null;
      const credited = correct && previous === null;
      const pointsEarned = credited ? problem.points : 0;
      const attempt = await tx.attempt.create({
        data: {
          userProgressId: userProgress.id,
          problemId: parsed.problemId,
          practiceSessionId,
          submission: parsed.answer,
          correct,
          timeSpent: parsed.timeSpent,
          hintsUsed: 0,
          pointsEarned,
        },
      });
      return { attempt, credited, pointsEarned };
    });

    if (credited) {
      for (const pt of problem.topics) {
        await prisma.topicProgress.upsert({
          where: {
            userProgressId_topicId: {
              userProgressId: userProgress.id,
              topicId: pt.topicId,
            },
          },
          update: {
            problemsSolved: { increment: 1 },
            timeSpent: { increment: parsed.timeSpent },
            lastPracticed: new Date(),
          },
          create: {
            userProgressId: userProgress.id,
            topicId: pt.topicId,
            problemsSolved: 1,
            timeSpent: parsed.timeSpent,
          },
        });
      }
    }

    return {
      success: true,
      data: {
        sessionId,
        attemptId: attempt.id,
        correct,
        pointsEarned,
      },
    };
  } catch (error) {
    console.error('savePracticeAttempt error:', error);
    return { success: false, error: 'Failed to save practice attempt' };
  }
}

// ---------------------------------------------------------------------------
// completePracticeSession
// ---------------------------------------------------------------------------

export interface PracticeSessionResult {
  sessionId: string;
  /** Points credited for the session, also stored as the session's score */
  score: number;
  /** Percentage in [0, 100] */
  accuracy: number;
  bestStreak: number;
  totalTime: number;
  pointsEarned: number;
}

export async function completePracticeSession(
  _prevState: ActionResult<PracticeSessionResult>,
  formData: FormData,
): Promise<ActionResult<PracticeSessionResult>> {
  try {
    const raw = Object.fromEntries(formData.entries());
    const data = PracticeSessionCompleteSchema.parse(raw);

    const session = await auth();
    if (!session?.user?.id) {
      return { success: false, error: 'Sign in to save practice results' };
    }

    const practiceSession = await prisma.practiceSession.findUnique({
      where: { id: data.sessionId },
      select: {
        userProgressId: true,
        createdAt: true,
        completedAt: true,
        userProgress: { select: { userId: true } },
      },
    });

    if (!practiceSession) {
      return { success: false, error: 'Practice session not found' };
    }

    if (practiceSession.userProgress.userId !== session.user.id) {
      return { success: false, error: 'Unauthorized' };
    }

    if (practiceSession.completedAt !== null) {
      return { success: false, error: 'Practice session already completed' };
    }

    const completedAt = new Date();
    // Every answer takes at least a second, so the session's wall-clock
    // duration bounds both the time and the count a client can report.
    const elapsedSeconds = Math.max(
      0,
      Math.floor((completedAt.getTime() - practiceSession.createdAt.getTime()) / 1000),
    );
    const totalTime = Math.min(data.totalTime, elapsedSeconds);

    const attempts = await prisma.attempt.aggregate({
      where: { practiceSessionId: data.sessionId },
      _sum: { pointsEarned: true },
      _count: { _all: true },
    });

    const selfReported = attempts._count._all === 0;
    let pointsEarned: number;
    let correctCount: number;
    let accuracy: number;
    if (selfReported) {
      correctCount = Math.min(data.correctCount ?? 0, elapsedSeconds);
      pointsEarned = correctCount * SELF_REPORTED_POINTS_PER_CORRECT;
      accuracy = data.accuracy;
    } else {
      // Graded attempts were credited one by one in savePracticeAttempt
      correctCount = await prisma.attempt.count({
        where: { practiceSessionId: data.sessionId, correct: true },
      });
      pointsEarned = attempts._sum.pointsEarned ?? 0;
      accuracy = (100 * correctCount) / attempts._count._all;
    }
    const bestStreak = Math.min(data.bestStreak, correctCount);

    // Atomic finalisation: of two racing completions only one sees
    // completedAt still null, so points are credited exactly once.
    const finalised = await prisma.practiceSession.updateMany({
      where: { id: data.sessionId, completedAt: null },
      data: {
        score: pointsEarned,
        accuracy,
        bestStreak,
        totalTime,
        pointsEarned,
        completedAt,
      },
    });
    if (finalised.count === 0) {
      return { success: false, error: 'Practice session already completed' };
    }

    await prisma.userProgress.update({
      where: { id: practiceSession.userProgressId },
      data: {
        totalPoints: { increment: pointsEarned },
        experience: { increment: pointsEarned },
        lastActive: completedAt,
      },
    });

    // Topic progress for self-reported sessions (graded attempts updated it
    // already). Best-effort: skipped when no Topic row matches the slug.
    if (selfReported && correctCount > 0 && data.topicSlug) {
      const topic = await prisma.topic.findUnique({
        where: { slug: data.topicSlug },
        select: { id: true },
      });
      if (topic) {
        await prisma.topicProgress.upsert({
          where: {
            userProgressId_topicId: {
              userProgressId: practiceSession.userProgressId,
              topicId: topic.id,
            },
          },
          update: {
            problemsSolved: { increment: correctCount },
            timeSpent: { increment: totalTime },
            lastPracticed: completedAt,
          },
          create: {
            userProgressId: practiceSession.userProgressId,
            topicId: topic.id,
            problemsSolved: correctCount,
            timeSpent: totalTime,
          },
        });
      }
    }

    return {
      success: true,
      data: {
        sessionId: data.sessionId,
        score: pointsEarned,
        accuracy,
        bestStreak,
        totalTime,
        pointsEarned,
      },
    };
  } catch (error) {
    console.error('completePracticeSession error:', error);
    return { success: false, error: 'Failed to save practice session' };
  }
}

// ---------------------------------------------------------------------------
// startPracticeSession
// ---------------------------------------------------------------------------

export interface StartSessionResult {
  sessionId: string;
}

export async function startPracticeSession(
  _prevState: ActionResult<StartSessionResult>,
  formData: FormData,
): Promise<ActionResult<StartSessionResult>> {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return { success: false, error: 'Sign in to save practice progress' };
    }

    const userProgress = await getOrCreateUserProgress(session.user.id);

    const raw = Object.fromEntries(formData.entries());
    const practiceSession = await prisma.practiceSession.create({
      data: {
        userProgressId: userProgress.id,
        ...(raw['topic'] && raw['topic'] !== 'all' ? { topic: raw['topic'] as string } : {}),
        ...(raw['difficulty'] && raw['difficulty'] !== 'all'
          ? { difficulty: raw['difficulty'] as string }
          : {}),
        questionCount: Number(raw['questionCount']) || 5,
        ...(raw['timeLimit'] && Number(raw['timeLimit']) > 0
          ? { timeLimit: Number(raw['timeLimit']) }
          : {}),
        adaptive: raw['adaptive'] === 'true',
      },
    });

    return {
      success: true,
      data: { sessionId: practiceSession.id },
    };
  } catch (error) {
    console.error('startPracticeSession error:', error);
    return { success: false, error: 'Failed to start practice session' };
  }
}

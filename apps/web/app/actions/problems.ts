'use server';

/**
 * Server Actions for Problem Submission, Hints, and Favorites
 *
 * Each action validates input via Zod, checks auth where it writes or reveals
 * protected content, and returns a typed result.
 */

import { prisma } from '@nextcalc/database';
import { getProblem as getBankProblem } from '@nextcalc/math-engine/problems';
import { revalidatePath } from 'next/cache';
import { auth } from '@/auth';
import type { ActionResult } from '@/lib/actions/types';
import { gradeBankProblemAnswer, gradeProblemAnswer } from '@/lib/learning/grading';
import { getOrCreateUserProgress } from '@/lib/learning/user-progress';
import {
  AnswerSubmissionSchema,
  FavoriteToggleSchema,
  HintRequestSchema,
} from '@/lib/validations/learning';

// ---------------------------------------------------------------------------
// Helper: resolve a solver problem id
// ---------------------------------------------------------------------------

/**
 * The live database row a solver id names: its row id, or its slug (a
 * static-bank id doubles as the slug when the bank problem is seeded).
 */
async function findStoredProblem(idOrSlug: string) {
  return prisma.problem.findFirst({
    where: { OR: [{ id: idOrSlug }, { slug: idOrSlug }], deletedAt: null },
    include: {
      // Grading uses every test case, hidden ones included
      testCases: { orderBy: { order: 'asc' } },
      topics: { include: { topic: { select: { slug: true } } } },
    },
  });
}

// ---------------------------------------------------------------------------
// submitAnswer
// ---------------------------------------------------------------------------

/** Failure codes of {@link submitAnswer}, mapped to translated messages by the solver. */
export type SubmitAnswerErrorCode = 'NOT_FOUND' | 'NOT_AUTO_GRADED' | 'FAILED';

export interface SubmitAnswerResult {
  correct: boolean;
  pointsEarned: number;
  feedback: string;
  /** Stored attempt id, or null when the answer was graded but not saved */
  attemptId: string | null;
  /**
   * Whether the attempt was recorded in the user's progress. False for
   * signed-out users and for static-bank problems without a database row.
   */
  saved: boolean;
}

function feedbackFor(correct: boolean): string {
  return correct ? 'Correct! Well done.' : 'Incorrect. Try again or use a hint.';
}

function notAutoGraded(): ActionResult<SubmitAnswerResult> {
  return {
    success: false,
    error: 'This problem is not auto-graded',
    code: 'NOT_AUTO_GRADED' satisfies SubmitAnswerErrorCode,
  };
}

/**
 * Grades an answer for the /problems/[id] solver. The id resolves against the
 * database first (row id or slug), then against the static problem bank.
 * Database problems are graded on all their test cases and the attempt is
 * stored for a signed-in user; bank problems are graded on their
 * `solution.answer` and never stored. A problem without a gradable answer is
 * refused with `NOT_AUTO_GRADED` instead of being marked correct.
 */
export async function submitAnswer(
  _prevState: ActionResult<SubmitAnswerResult>,
  formData: FormData,
): Promise<ActionResult<SubmitAnswerResult>> {
  try {
    // Parse and validate
    const raw = Object.fromEntries(formData.entries());
    const data = AnswerSubmissionSchema.parse(raw);

    const problem = await findStoredProblem(data.problemId);

    if (!problem) {
      const bankProblem = getBankProblem(data.problemId);
      if (!bankProblem) {
        return {
          success: false,
          error: 'Problem not found',
          code: 'NOT_FOUND' satisfies SubmitAnswerErrorCode,
        };
      }
      const bankCorrect = gradeBankProblemAnswer(data.answer, bankProblem);
      if (bankCorrect === null) return notAutoGraded();
      return {
        success: true,
        data: {
          correct: bankCorrect,
          pointsEarned: 0,
          feedback: feedbackFor(bankCorrect),
          attemptId: null,
          saved: false,
        },
      };
    }

    // Exact match or CAS-equivalent form; "+ C" only for indefinite integrals
    const isCorrect = gradeProblemAnswer(data.answer, problem);
    if (isCorrect === null) return notAutoGraded();

    const feedback = feedbackFor(isCorrect);

    // Signed-out users get the grade; only signed-in attempts are stored
    const session = await auth();
    if (!session?.user?.id) {
      return {
        success: true,
        data: { correct: isCorrect, pointsEarned: 0, feedback, attemptId: null, saved: false },
      };
    }

    // Get or create user progress
    const userProgress = await getOrCreateUserProgress(session.user.id);

    // The first-solve check, the attempt and the progress credit run in one
    // transaction behind a row lock on user_progress, so two concurrent
    // correct submissions cannot both (or neither) see "not yet solved".
    const { attempt, pointsEarned } = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM user_progress WHERE id = ${userProgress.id} FOR UPDATE`;

      // Hint penalty: the summed cost of the hints this user has revealed for
      // the problem, read from the reveals requestHint stores, never from a
      // client-reported count.
      const reveals = await tx.hintReveal.findMany({
        where: { userProgressId: userProgress.id, problemId: problem.id },
        select: { hint: { select: { pointCost: true } } },
      });
      const hintsUsed = reveals.length;
      const hintPenalty = reveals.reduce((sum, reveal) => sum + reveal.hint.pointCost, 0);
      const pointsEarned = isCorrect ? Math.max(0, problem.points - hintPenalty) : 0;

      const previousSuccess = isCorrect
        ? await tx.attempt.findFirst({
            where: { userProgressId: userProgress.id, problemId: problem.id, correct: true },
            select: { id: true },
          })
        : null;

      const created = await tx.attempt.create({
        data: {
          userProgressId: userProgress.id,
          problemId: problem.id,
          submission: data.answer,
          correct: isCorrect,
          timeSpent: data.timeSpent,
          hintsUsed,
          pointsEarned,
          feedback,
        },
      });

      // On the first correct answer: credit progress
      if (isCorrect && !previousSuccess) {
        await tx.userProgress.update({
          where: { id: userProgress.id },
          data: {
            problemsSolved: { increment: 1 },
            totalPoints: { increment: pointsEarned },
            experience: { increment: pointsEarned },
            lastActive: new Date(),
          },
        });

        for (const pt of problem.topics) {
          await tx.topicProgress.upsert({
            where: {
              userProgressId_topicId: {
                userProgressId: userProgress.id,
                topicId: pt.topicId,
              },
            },
            update: {
              problemsSolved: { increment: 1 },
              timeSpent: { increment: data.timeSpent },
              lastPracticed: new Date(),
              masteryLevel: { increment: 0.05 },
            },
            create: {
              userProgressId: userProgress.id,
              topicId: pt.topicId,
              problemsSolved: 1,
              timeSpent: data.timeSpent,
              masteryLevel: 0.1,
            },
          });
        }
      }

      return { attempt: created, pointsEarned };
    });

    // Update problem popularity
    await prisma.problem.update({
      where: { id: problem.id },
      data: { popularity: { increment: 1 } },
    });

    revalidatePath('/[locale]/problems/[id]', 'page');

    return {
      success: true,
      data: {
        correct: isCorrect,
        pointsEarned,
        feedback,
        attemptId: attempt.id,
        saved: true,
      },
    };
  } catch (error) {
    console.error('submitAnswer error:', error);
    return {
      success: false,
      error: 'Failed to submit answer',
      code: 'FAILED' satisfies SubmitAnswerErrorCode,
    };
  }
}

// ---------------------------------------------------------------------------
// requestHint
// ---------------------------------------------------------------------------

export interface RequestHintResult {
  content: string;
  pointCost: number;
  order: number;
}

/**
 * Reveals one hint to a signed-in user. The problem id resolves like
 * {@link submitAnswer}: database row id or slug first, then the static bank.
 * A database hint is recorded as a reveal, which prices the hint penalty of
 * the user's later attempts; bank hints carry no penalty and are not stored.
 */
export async function requestHint(
  _prevState: ActionResult<RequestHintResult>,
  formData: FormData,
): Promise<ActionResult<RequestHintResult>> {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return { success: false, error: 'Authentication required' };
    }

    const raw = Object.fromEntries(formData.entries());
    const data = HintRequestSchema.parse(raw);

    const stored = await prisma.problem.findFirst({
      where: { OR: [{ id: data.problemId }, { slug: data.problemId }], deletedAt: null },
      select: { id: true },
    });

    if (!stored) {
      const bankHint = getBankProblem(data.problemId)?.hints.find(
        (h) => h.order === data.hintOrder,
      );
      if (!bankHint) {
        return { success: false, error: 'Hint not found' };
      }
      return {
        success: true,
        data: { content: bankHint.text, pointCost: bankHint.cost, order: bankHint.order },
      };
    }

    const hint = await prisma.hint.findFirst({
      where: {
        problemId: stored.id,
        order: data.hintOrder,
      },
    });

    if (!hint) {
      return { success: false, error: 'Hint not found' };
    }

    // One reveal row per user and hint; submitAnswer prices the hint penalty from these
    const userProgress = await getOrCreateUserProgress(session.user.id);
    await prisma.hintReveal.upsert({
      where: { userProgressId_hintId: { userProgressId: userProgress.id, hintId: hint.id } },
      update: {},
      create: { userProgressId: userProgress.id, problemId: stored.id, hintId: hint.id },
    });

    return {
      success: true,
      data: {
        content: hint.content,
        pointCost: hint.pointCost,
        order: hint.order,
      },
    };
  } catch (error) {
    console.error('requestHint error:', error);
    return { success: false, error: 'Failed to load hint' };
  }
}

// ---------------------------------------------------------------------------
// toggleFavorite
// ---------------------------------------------------------------------------

export interface ToggleFavoriteResult {
  isFavorite: boolean;
}

export async function toggleFavorite(
  _prevState: ActionResult<ToggleFavoriteResult>,
  formData: FormData,
): Promise<ActionResult<ToggleFavoriteResult>> {
  try {
    const raw = Object.fromEntries(formData.entries());
    const data = FavoriteToggleSchema.parse(raw);

    const session = await auth();
    if (!session?.user?.id) {
      return { success: false, error: 'Sign in to save favorites' };
    }

    const userProgress = await getOrCreateUserProgress(session.user.id);

    // Check if already favorited
    const existing = await prisma.favorite.findUnique({
      where: {
        userProgressId_problemId: {
          userProgressId: userProgress.id,
          problemId: data.problemId,
        },
      },
    });

    if (existing) {
      await prisma.favorite.delete({ where: { id: existing.id } });
      revalidatePath('/[locale]/problems', 'page');
      return { success: true, data: { isFavorite: false } };
    }

    await prisma.favorite.create({
      data: {
        userProgressId: userProgress.id,
        resourceType: 'PROBLEM',
        problemId: data.problemId,
      },
    });

    revalidatePath('/[locale]/problems', 'page');
    return { success: true, data: { isFavorite: true } };
  } catch (error) {
    console.error('toggleFavorite error:', error);
    return { success: false, error: 'Failed to toggle favorite' };
  }
}

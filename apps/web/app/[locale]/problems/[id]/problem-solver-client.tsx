'use client';

import type { Problem } from '@nextcalc/math-engine/problems';
import { useTranslations } from 'next-intl';
import { startTransition, useActionState, useCallback, useEffect, useRef, useState } from 'react';
import type {
  ActionResult,
  RequestHintResult,
  SubmitAnswerErrorCode,
  SubmitAnswerResult,
} from '@/app/actions/problems';
import { requestHint, submitAnswer } from '@/app/actions/problems';
import { InteractiveSolver } from '@/components/math/interactive-solver';
import { useRouter } from '@/i18n/navigation';

interface ProblemSolverClientProps {
  problem: Problem;
  relatedProblemIds: ReadonlyArray<string>;
}

const initialAnswerState: ActionResult<SubmitAnswerResult> = { success: false };
const initialHintState: ActionResult<RequestHintResult> = { success: false };

/** Message key under `problems.solver` for each submitAnswer failure code. */
const SUBMIT_ERROR_KEYS = {
  NOT_FOUND: 'notFound',
  NOT_AUTO_GRADED: 'notAutoGraded',
  FAILED: 'submitFailed',
} as const satisfies Record<SubmitAnswerErrorCode, string>;

function isSubmitErrorCode(code: string | undefined): code is SubmitAnswerErrorCode {
  return code !== undefined && Object.hasOwn(SUBMIT_ERROR_KEYS, code);
}

export function ProblemSolverClient({ problem, relatedProblemIds }: ProblemSolverClientProps) {
  const t = useTranslations('problems.solver');
  const router = useRouter();
  const [answerState, submitAnswerAction, answerPending] = useActionState(
    submitAnswer,
    initialAnswerState,
  );
  // The solver reveals hint text from the problem itself; the action only
  // records the reveal on the server, so its result is not read here
  const [, requestHintAction, hintPending] = useActionState(requestHint, initialHintState);

  const [revealedHints, setRevealedHints] = useState<number[]>([]);
  const [timeSpent, setTimeSpent] = useState(0);
  const timerRef = useRef<ReturnType<typeof setInterval>>(null);

  useEffect(() => {
    const id = setInterval(() => setTimeSpent((s) => s + 1), 1000);
    timerRef.current = id;
    return () => clearInterval(id);
  }, []);

  const handleSubmitAnswer = useCallback(
    (answer: string) => {
      // One check at a time: a second submit while grading is ignored
      if (answerPending) return;
      const fd = new FormData();
      fd.set('problemId', problem.id);
      fd.set('answer', answer);
      fd.set('timeSpent', timeSpent.toString());
      fd.set('hintsUsed', revealedHints.length.toString());
      startTransition(() => submitAnswerAction(fd));

      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    },
    [answerPending, problem.id, timeSpent, revealedHints.length, submitAnswerAction],
  );

  const handleRequestHint = useCallback(
    (hintIndex: number) => {
      const fd = new FormData();
      fd.set('problemId', problem.id);
      fd.set('hintOrder', (hintIndex + 1).toString());
      startTransition(() => requestHintAction(fd));
      setRevealedHints((prev) => [...prev, hintIndex]);
    },
    [problem.id, requestHintAction],
  );

  const answerChecked = answerState.success && answerState.data !== undefined;
  const isCorrect = answerState.data?.correct ?? false;
  const currentScore = answerState.data?.pointsEarned ?? 0;
  const submitError = answerState.success
    ? null
    : isSubmitErrorCode(answerState.code)
      ? t(SUBMIT_ERROR_KEYS[answerState.code])
      : null;
  const notSaved = answerChecked && answerState.data?.saved === false;

  return (
    <>
      {submitError !== null && (
        <p
          role="alert"
          className="mb-4 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
        >
          {submitError}
        </p>
      )}
      <p role="status" className="mb-4 text-sm text-muted-foreground empty:hidden">
        {answerPending ? t('checking') : notSaved ? t('notSaved') : null}
      </p>
      <div aria-busy={answerPending || hintPending}>
        <InteractiveSolver
          problem={problem}
          userAnswer=""
          onSubmitAnswer={handleSubmitAnswer}
          onRequestHint={handleRequestHint}
          revealedHints={revealedHints}
          answerChecked={answerChecked}
          isCorrect={isCorrect}
          currentScore={currentScore}
          timeSpent={timeSpent}
          {...(relatedProblemIds.length > 0
            ? {
                onNextProblem: () => {
                  router.push(`/problems/${relatedProblemIds[0]}`);
                },
              }
            : {})}
        />
      </div>
    </>
  );
}

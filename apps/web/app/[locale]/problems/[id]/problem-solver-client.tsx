'use client';

import type { Problem } from '@nextcalc/math-engine/problems';
import { useTranslations } from 'next-intl';
import {
  startTransition,
  useActionState,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from 'react';
import { InteractiveSolver } from '@/components/math/interactive-solver';
import { useRouter } from '@/i18n/navigation';
import type {
  RequestHintResult,
  SubmitAnswerErrorCode,
  SubmitAnswerResult,
} from '@/lib/actions/problems';
import { requestHint, submitAnswer } from '@/lib/actions/problems';
import type { ActionResult } from '@/lib/actions/types';

interface ProblemSolverClientProps {
  /** The problem in the solver's shape; its `id` is the database slug or the bank id. */
  problem: Problem;
  /**
   * Where the problem lives. A bank problem carries its hint texts; a
   * database problem's hints arrive one at a time from requestHint. Defaults
   * to `'bank'`.
   */
  source?: 'db' | 'bank';
  /** `/problems/[id]` segments of related problems; the first is "next". */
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

export function ProblemSolverClient({
  problem,
  source = 'bank',
  relatedProblemIds,
}: ProblemSolverClientProps) {
  const t = useTranslations('problems.solver');
  const router = useRouter();
  const [answerState, submitAnswerAction, answerPending] = useActionState(
    submitAnswer,
    initialAnswerState,
  );
  const [hintPending, startHintTransition] = useTransition();

  const [revealedHints, setRevealedHints] = useState<number[]>([]);
  /** Hint texts served by requestHint, keyed by hint order (database problems). */
  const [hintTexts, setHintTexts] = useState<ReadonlyMap<number, string>>(() => new Map());
  const [hintFailed, setHintFailed] = useState(false);
  const [timeSpent, setTimeSpent] = useState(0);
  const timerRef = useRef<ReturnType<typeof setInterval>>(null);

  /** Set by a submit, which stops the clock; the next hide then restarts the clock from 0. */
  const submitted = useRef(false);
  /** Counts the hides: a hint failure that settles after one belongs to an earlier visit. */
  const visit = useRef(0);

  // A verdict, its score and a submit or hint error belong to the visit that made them: hiding the
  // page (Activity) clears them (preserving-ui-state.md, "Resetting stale status messages"). The
  // clock restarts from 0 only after a submit stopped it; an unsubmitted attempt keeps its time,
  // paused while hidden, because the draft answer and the revealed hints survive the hide.
  const [resultShown, setResultShown] = useState(false);
  useLayoutEffect(
    () => () => {
      visit.current += 1;
      setResultShown(false);
      setHintFailed(false);
      if (submitted.current) {
        submitted.current = false;
        setTimeSpent(0);
      }
    },
    [],
  );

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
      setResultShown(true);
      submitted.current = true;
      startTransition(() => submitAnswerAction(fd));

      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    },
    [answerPending, problem.id, timeSpent, submitAnswerAction],
  );

  const handleRequestHint = useCallback(
    (hintIndex: number) => {
      const hint = problem.hints[hintIndex];
      if (hint === undefined || revealedHints.includes(hintIndex)) return;
      const fd = new FormData();
      fd.set('problemId', problem.id);
      fd.set('hintOrder', hint.order.toString());

      if (source === 'bank') {
        // The bank problem carries the text; the action records the reveal
        setRevealedHints((prev) => [...prev, hintIndex]);
        startHintTransition(async () => {
          await requestHint(initialHintState, fd);
        });
        return;
      }

      // A database hint is shown once the server has served its text
      const dispatchVisit = visit.current;
      startHintTransition(async () => {
        const result = await requestHint(initialHintState, fd);
        startTransition(() => {
          if (result.success && result.data !== undefined) {
            const { order, content } = result.data;
            setHintTexts((prev) => new Map(prev).set(order, content));
            setRevealedHints((prev) => (prev.includes(hintIndex) ? prev : [...prev, hintIndex]));
            setHintFailed(false);
          } else if (dispatchVisit === visit.current) {
            setHintFailed(true);
          }
        });
      });
    },
    [problem.hints, problem.id, revealedHints, source],
  );

  const solverProblem = useMemo<Problem>(
    () =>
      source === 'db'
        ? {
            ...problem,
            hints: problem.hints.map((h) => ({ ...h, text: hintTexts.get(h.order) ?? '' })),
          }
        : problem,
    [hintTexts, problem, source],
  );

  const answerChecked = resultShown && answerState.success && answerState.data !== undefined;
  const isCorrect = answerChecked && (answerState.data?.correct ?? false);
  const currentScore = answerChecked ? (answerState.data?.pointsEarned ?? 0) : 0;
  const submitError =
    !resultShown || answerState.success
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
          className="mb-4 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-foreground"
        >
          {submitError}
        </p>
      )}
      {hintFailed && (
        <p
          role="alert"
          className="mb-4 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-foreground"
        >
          {t('hintUnavailable')}
        </p>
      )}
      <p role="status" className="mb-4 text-sm text-muted-foreground empty:hidden">
        {answerPending ? t('checking') : notSaved ? t('notSaved') : null}
      </p>
      <div aria-busy={answerPending || hintPending}>
        <InteractiveSolver
          problem={solverProblem}
          userAnswer=""
          onSubmitAnswer={handleSubmitAnswer}
          onRequestHint={handleRequestHint}
          revealedHints={revealedHints}
          answerChecked={answerChecked}
          isCorrect={isCorrect}
          currentScore={currentScore}
          timeSpent={timeSpent}
          isSubmitting={answerPending}
          hintPending={hintPending}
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

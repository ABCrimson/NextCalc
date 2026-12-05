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
  /** The failed requestHint result, or null after a hint is served; each request's result is a new object. */
  const [hintFailure, setHintFailure] = useState<ActionResult<RequestHintResult> | null>(null);
  const [timeSpent, setTimeSpent] = useState(0);
  const timerRef = useRef<ReturnType<typeof setInterval>>(null);

  /**
   * Set by a submit, which stops the clock; a hide after the grade has settled zeroes the time and
   * the show restarts the clock from 0.
   */
  const submitted = useRef(false);

  // A verdict, its score, a submit error and a hint failure belong to the visit that saw them:
  // hiding the page (Activity) dismisses the submit result and the hint failure on screen
  // (preserving-ui-state.md, "Resetting stale status messages"), and a result that arrives later is
  // a new object, so it shows, also one that settles while the page is hidden. Dismissal is by
  // result identity, so a resubmit in flight never brings the old verdict, score or error back.
  // Whether React holds the reveal until a request settles does not matter: the gate compares
  // identities, not the moment the result lands. In development, Strict Mode runs this cleanup
  // again when the page is shown (preserving-ui-state.md, "State updated while hidden"), so there a
  // result that settled while hidden is dismissed too. The clock restarts from 0 only after a
  // graded submit stopped it (a submit still pending at hide keeps its stopped time beside its
  // verdict); an unsubmitted attempt keeps its time, paused while hidden, because the draft answer
  // and the revealed hints survive the hide.
  const [dismissed, setDismissed] = useState<typeof answerState | null>(null);
  const [dismissedHintFailure, setDismissedHintFailure] = useState<typeof hintFailure>(null);
  const onScreenRef = useRef(answerState);
  const hintFailureOnScreenRef = useRef(hintFailure);
  useLayoutEffect(() => {
    onScreenRef.current = answerState;
    hintFailureOnScreenRef.current = hintFailure;
  }, [answerState, hintFailure]);
  // A submit still being graded when the page is hidden keeps its stopped clock on return.
  const pendingRef = useRef(false);
  useLayoutEffect(() => {
    pendingRef.current = answerPending;
  }, [answerPending]);
  useLayoutEffect(() => {
    return () => {
      setDismissed(onScreenRef.current);
      setDismissedHintFailure(hintFailureOnScreenRef.current);
      if (submitted.current && !pendingRef.current) {
        submitted.current = false;
        setTimeSpent(0);
      }
    };
  }, []);

  useEffect(() => {
    if (submitted.current) return; // a submit stopped the clock and no settled hide restarted it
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
      startHintTransition(async () => {
        const result = await requestHint(initialHintState, fd);
        startTransition(() => {
          if (result.success && result.data !== undefined) {
            const { order, content } = result.data;
            setHintTexts((prev) => new Map(prev).set(order, content));
            setRevealedHints((prev) => (prev.includes(hintIndex) ? prev : [...prev, hintIndex]));
            setHintFailure(null);
          } else {
            setHintFailure(result);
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

  const resultShown = answerState !== dismissed;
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
  const hintFailed = hintFailure !== null && hintFailure !== dismissedHintFailure;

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

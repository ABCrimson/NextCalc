import type { Problem } from '@nextcalc/math-engine/problems';
import { getProblem } from '@nextcalc/math-engine/problems';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Activity, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { requestHint, submitAnswer } from '@/lib/actions/problems';
import { ProblemSolverClient } from './problem-solver-client';

vi.mock('@/lib/actions/problems', () => ({
  submitAnswer: vi.fn(),
  requestHint: vi.fn(async () => ({ success: false })),
}));

// The solver UI is covered elsewhere; the stub exposes the submit path, the hint request, the clock,
// the verdict and the score.
vi.mock('@/components/math/interactive-solver', () => ({
  InteractiveSolver: (props: {
    onSubmitAnswer: (answer: string) => void;
    onRequestHint: (hintIndex: number) => void;
    timeSpent: number;
    answerChecked: boolean;
    isCorrect: boolean;
    currentScore: number;
  }) => (
    <div>
      <button type="button" onClick={() => props.onSubmitAnswer('42')}>
        submit
      </button>
      <button type="button" onClick={() => props.onRequestHint(0)}>
        hint
      </button>
      <span>{`time ${props.timeSpent}`}</span>
      {props.answerChecked && (
        <span>{`${props.isCorrect ? 'graded-correct' : 'graded-wrong'} ${props.currentScore}`}</span>
      )}
    </div>
  ),
}));

const fixture = getProblem('calc-deriv-001');
if (!fixture) throw new Error('fixture problem missing from the bank');
const problem: Problem = fixture;

/** The solver as a route renders it, inside the Activity boundary a client navigation toggles. */
function Route({ mode, source }: { mode: 'visible' | 'hidden'; source?: 'db' | 'bank' }) {
  return (
    <Activity mode={mode}>
      <ProblemSolverClient
        problem={problem}
        relatedProblemIds={[]}
        {...(source !== undefined ? { source } : {})}
      />
    </Activity>
  );
}

type SubmitResult = Awaited<ReturnType<typeof submitAnswer>>;

/** The next submit returns a promise the test settles. */
function pendingSubmit() {
  let resolveSubmit: (result: SubmitResult) => void = () => {};
  vi.mocked(submitAnswer).mockImplementationOnce(
    () =>
      new Promise<SubmitResult>((resolve) => {
        resolveSubmit = resolve;
      }),
  );
  return async (result: SubmitResult) => {
    await act(async () => {
      resolveSubmit(result);
    });
  };
}

describe('ProblemSolverClient under Activity (spec 6.6 A4, E9 A4 row 3)', () => {
  it('clears the verdict, the score and the submit error when hidden and shown again', async () => {
    const user = userEvent.setup();
    vi.mocked(submitAnswer).mockResolvedValueOnce({
      success: true,
      data: { correct: true, pointsEarned: 10, feedback: '', attemptId: null, saved: false },
    });
    const { rerender } = render(<Route mode="visible" />);
    await user.click(screen.getByRole('button', { name: 'submit' }));
    expect(await screen.findByText('graded-correct 10')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('notSaved');

    await act(async () => {
      rerender(<Route mode="hidden" />);
    });
    await act(async () => {
      rerender(<Route mode="visible" />);
    });
    expect(screen.queryByText(/graded-/)).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();

    vi.mocked(submitAnswer).mockResolvedValueOnce({
      success: false,
      error: 'This problem is not auto-graded',
      code: 'NOT_AUTO_GRADED',
    });
    await user.click(screen.getByRole('button', { name: 'submit' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('notAutoGraded');

    await act(async () => {
      rerender(<Route mode="hidden" />);
    });
    await act(async () => {
      rerender(<Route mode="visible" />);
    });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('clears the hint failure alert when hidden and shown again', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Route mode="visible" source="db" />);
    await user.click(screen.getByRole('button', { name: 'hint' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('hintUnavailable');

    await act(async () => {
      rerender(<Route mode="hidden" source="db" />);
    });
    await act(async () => {
      rerender(<Route mode="visible" source="db" />);
    });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  describe('a hint failure by result identity', () => {
    /** The next hint request returns a promise the test settles. */
    function pendingHint() {
      let resolveHint: (result: { success: false }) => void = () => {};
      vi.mocked(requestHint).mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveHint = resolve;
          }),
      );
      return async () => {
        await act(async () => {
          resolveHint({ success: false });
        });
      };
    }

    async function hideAndShow(rerender: (ui: ReactNode) => void) {
      await act(async () => {
        rerender(<Route mode="hidden" source="db" />);
      });
      await act(async () => {
        rerender(<Route mode="visible" source="db" />);
      });
    }

    it('shows a hint failure that settles while the page is hidden on return, once', async () => {
      const user = userEvent.setup();
      const settle = pendingHint();
      const { rerender } = render(<Route mode="visible" source="db" />);
      await user.click(screen.getByRole('button', { name: 'hint' }));

      await act(async () => {
        rerender(<Route mode="hidden" source="db" />);
      });
      await settle();
      await act(async () => {
        rerender(<Route mode="visible" source="db" />);
      });
      expect(screen.getByRole('alert')).toHaveTextContent('hintUnavailable');

      await hideAndShow(rerender);
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('does not show again a hint failure that was on screen before the hide', async () => {
      const user = userEvent.setup();
      const { rerender } = render(<Route mode="visible" source="db" />);
      await user.click(screen.getByRole('button', { name: 'hint' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('hintUnavailable');

      await hideAndShow(rerender);
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      await hideAndShow(rerender);
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('shows a hint failure that settles after the return, while the reveal waits for it', async () => {
      const user = userEvent.setup();
      const settle = pendingHint();
      const { rerender } = render(<Route mode="visible" source="db" />);
      await user.click(screen.getByRole('button', { name: 'hint' }));

      await hideAndShow(rerender);
      // React holds the reveal while the hint's transition is in flight: the subtree stays display: none
      expect(screen.queryByRole('button', { name: 'hint' })).toBeNull();
      await settle();
      expect(screen.getByRole('button', { name: 'hint' })).toBeVisible();
      expect(screen.getByRole('alert')).toHaveTextContent('hintUnavailable');
    });

    it('shows a new hint failure after a return dismissed the old one', async () => {
      const user = userEvent.setup();
      const { rerender } = render(<Route mode="visible" source="db" />);
      await user.click(screen.getByRole('button', { name: 'hint' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('hintUnavailable');

      await hideAndShow(rerender);
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'hint' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('hintUnavailable');
    });
  });

  describe('a submit result by result identity', () => {
    async function hideAndShow(rerender: (ui: ReactNode) => void) {
      await act(async () => {
        rerender(<Route mode="hidden" />);
      });
      await act(async () => {
        rerender(<Route mode="visible" />);
      });
    }

    it('does not bring back a dismissed verdict while the next submit is in flight, and shows the next verdict', async () => {
      const user = userEvent.setup();
      vi.mocked(submitAnswer).mockResolvedValueOnce({
        success: true,
        data: { correct: true, pointsEarned: 10, feedback: '', attemptId: null, saved: true },
      });
      const { rerender } = render(<Route mode="visible" />);
      await user.click(screen.getByRole('button', { name: 'submit' }));
      expect(await screen.findByText('graded-correct 10')).toBeInTheDocument();

      await hideAndShow(rerender);
      expect(screen.queryByText(/graded-/)).not.toBeInTheDocument();

      // The resubmit is in flight: its own grade is not in yet, so no verdict and no score show
      const settle = pendingSubmit();
      await user.click(screen.getByRole('button', { name: 'submit' }));
      expect(screen.getByRole('status')).toHaveTextContent('checking');
      expect(screen.queryByText(/graded-/)).not.toBeInTheDocument();

      await settle({
        success: true,
        data: { correct: false, pointsEarned: 0, feedback: '', attemptId: null, saved: true },
      });
      expect(screen.getByText('graded-wrong 0')).toBeInTheDocument();
    });

    it('shows a submit failure that settles while the page is hidden on return, once', async () => {
      const user = userEvent.setup();
      const settle = pendingSubmit();
      const { rerender } = render(<Route mode="visible" />);
      await user.click(screen.getByRole('button', { name: 'submit' }));

      await act(async () => {
        rerender(<Route mode="hidden" />);
      });
      await settle({
        success: false,
        error: 'This problem is not auto-graded',
        code: 'NOT_AUTO_GRADED',
      });
      await act(async () => {
        rerender(<Route mode="visible" />);
      });
      expect(screen.getByRole('alert')).toHaveTextContent('notAutoGraded');

      await hideAndShow(rerender);
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('shows a submit failure that settles after the return, while the reveal waits for it', async () => {
      const user = userEvent.setup();
      const settle = pendingSubmit();
      const { rerender } = render(<Route mode="visible" />);
      await user.click(screen.getByRole('button', { name: 'submit' }));

      await hideAndShow(rerender);
      // React holds the reveal while the submit's transition is in flight: the subtree stays display: none
      expect(screen.queryByRole('button', { name: 'submit' })).toBeNull();
      await settle({ success: false, error: 'Failed to submit answer', code: 'FAILED' });
      expect(screen.getByRole('button', { name: 'submit' })).toBeVisible();
      expect(screen.getByRole('alert')).toHaveTextContent('submitFailed');
    });
  });

  describe('the clock', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it('keeps an unsubmitted attempt its time, paused while hidden, and the next submit reports it', async () => {
      vi.useFakeTimers();

      vi.mocked(submitAnswer).mockResolvedValue({
        success: true,
        data: { correct: true, pointsEarned: 10, feedback: '', attemptId: null, saved: true },
      });
      const { rerender } = render(<Route mode="visible" />);
      await act(async () => {
        vi.advanceTimersByTime(5000);
      });
      expect(screen.getByText('time 5')).toBeInTheDocument();

      await act(async () => {
        rerender(<Route mode="hidden" />);
      });
      await act(async () => {
        vi.advanceTimersByTime(3000);
      });
      await act(async () => {
        rerender(<Route mode="visible" />);
      });
      expect(screen.getByText('time 5')).toBeInTheDocument();

      await act(async () => {
        vi.advanceTimersByTime(2000);
      });
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'submit' }));
      });
      const form = vi.mocked(submitAnswer).mock.calls.at(-1)?.[1];
      expect(form?.get('timeSpent')).toBe('7');
    });

    it('restarts from 0 after a submit stopped it, when hidden and shown again', async () => {
      vi.useFakeTimers();

      vi.mocked(submitAnswer).mockResolvedValue({
        success: true,
        data: { correct: true, pointsEarned: 10, feedback: '', attemptId: null, saved: true },
      });
      const { rerender } = render(<Route mode="visible" />);
      await act(async () => {
        vi.advanceTimersByTime(5000);
      });
      expect(screen.getByText('time 5')).toBeInTheDocument();
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'submit' }));
      });
      // The grade settled before the hide
      expect(screen.getByText('graded-correct 10')).toBeInTheDocument();

      await act(async () => {
        rerender(<Route mode="hidden" />);
      });
      await act(async () => {
        rerender(<Route mode="visible" />);
      });
      expect(screen.getByText('time 0')).toBeInTheDocument();

      await act(async () => {
        vi.advanceTimersByTime(2000);
      });
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'submit' }));
      });
      const form = vi.mocked(submitAnswer).mock.calls.at(-1)?.[1];
      expect(form?.get('timeSpent')).toBe('2');
    });

    it('keeps the stopped time beside the verdict of a submit still being graded when hidden', async () => {
      vi.useFakeTimers();

      const settle = pendingSubmit();
      const { rerender } = render(<Route mode="visible" />);
      await act(async () => {
        vi.advanceTimersByTime(5000);
      });
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'submit' }));
      });

      await act(async () => {
        rerender(<Route mode="hidden" />);
      });
      await act(async () => {
        rerender(<Route mode="visible" />);
      });
      await settle({
        success: true,
        data: { correct: true, pointsEarned: 10, feedback: '', attemptId: null, saved: true },
      });
      await act(async () => {
        vi.advanceTimersByTime(3000);
      });
      expect(screen.getByText('time 5')).toBeInTheDocument();
      expect(screen.getByText('graded-correct 10')).toBeInTheDocument();
    });
  });
});

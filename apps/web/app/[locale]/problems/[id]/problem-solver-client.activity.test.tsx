import type { Problem } from '@nextcalc/math-engine/problems';
import { getProblem } from '@nextcalc/math-engine/problems';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Activity } from 'react';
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

  it('does not bring back a hint failure that settled while the page was hidden', async () => {
    const user = userEvent.setup();
    let settle: (result: { success: false }) => void = () => {};
    vi.mocked(requestHint).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          settle = resolve;
        }),
    );
    const { rerender } = render(<Route mode="visible" source="db" />);
    await user.click(screen.getByRole('button', { name: 'hint' }));

    await act(async () => {
      rerender(<Route mode="hidden" source="db" />);
    });
    await act(async () => {
      settle({ success: false });
    });
    await act(async () => {
      rerender(<Route mode="visible" source="db" />);
    });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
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
  });
});

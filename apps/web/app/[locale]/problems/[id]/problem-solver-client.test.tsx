import { getProblem } from '@nextcalc/math-engine/problems';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { requestHint, submitAnswer } from '@/app/actions/problems';
import { ProblemSolverClient } from './problem-solver-client';

vi.mock('@/app/actions/problems', () => ({
  submitAnswer: vi.fn(),
  requestHint: vi.fn(async () => ({ success: false })),
}));

// The solver UI itself is covered elsewhere; a stub exposes the submit path
vi.mock('@/components/math/interactive-solver', () => ({
  InteractiveSolver: (props: {
    onSubmitAnswer: (answer: string) => void;
    answerChecked: boolean;
    isCorrect: boolean;
    isSubmitting?: boolean;
    onRequestHint: (index: number) => void;
    hintPending?: boolean;
  }) => (
    <div>
      <button type="button" onClick={() => props.onSubmitAnswer('42')}>
        submit
      </button>
      <button type="button" onClick={() => props.onRequestHint(0)}>
        hint
      </button>
      {props.hintPending && <span>hint-pending</span>}
      {props.isSubmitting && <span>submitting</span>}
      {props.answerChecked && <span>{props.isCorrect ? 'graded-correct' : 'graded-wrong'}</span>}
    </div>
  ),
}));

const problem = getProblem('calc-deriv-001');
if (!problem) throw new Error('fixture problem missing from the bank');

describe('ProblemSolverClient', () => {
  it('shows a translated error when the answer cannot be graded', async () => {
    const user = userEvent.setup();
    vi.mocked(submitAnswer).mockResolvedValue({
      success: false,
      error: 'This problem is not auto-graded',
      code: 'NOT_AUTO_GRADED',
    });

    render(<ProblemSolverClient problem={problem} relatedProblemIds={[]} />);
    await user.click(screen.getByRole('button', { name: 'submit' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('notAutoGraded');
  });

  it('grades and says the attempt was not saved', async () => {
    const user = userEvent.setup();
    vi.mocked(submitAnswer).mockResolvedValue({
      success: true,
      data: { correct: true, pointsEarned: 0, feedback: '', attemptId: null, saved: false },
    });

    render(<ProblemSolverClient problem={problem} relatedProblemIds={[]} />);
    await user.click(screen.getByRole('button', { name: 'submit' }));

    expect(await screen.findByText('graded-correct')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('notSaved');
  });

  it('sends the problem, the answer and the time spent, never a hint count', async () => {
    const user = userEvent.setup();
    vi.mocked(submitAnswer).mockResolvedValue({
      success: true,
      data: { correct: true, pointsEarned: 0, feedback: '', attemptId: null, saved: false },
    });

    render(<ProblemSolverClient problem={problem} relatedProblemIds={[]} />);
    await user.click(screen.getByRole('button', { name: 'submit' }));

    await waitFor(() => expect(submitAnswer).toHaveBeenCalled());
    const sent = vi.mocked(submitAnswer).mock.lastCall?.[1];
    expect(sent).toBeInstanceOf(FormData);
    expect([...(sent?.keys() ?? [])].sort()).toEqual(['answer', 'problemId', 'timeSpent']);
  });

  it('announces the check in progress and ignores a second submit until it settles', async () => {
    const user = userEvent.setup();
    let settle: (value: Awaited<ReturnType<typeof submitAnswer>>) => void = () => {};
    vi.mocked(submitAnswer).mockReset();
    vi.mocked(submitAnswer).mockImplementation(
      () =>
        new Promise((resolve) => {
          settle = resolve;
        }),
    );

    render(<ProblemSolverClient problem={problem} relatedProblemIds={[]} />);
    await user.click(screen.getByRole('button', { name: 'submit' }));

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('checking'));
    // The solver is told the check is pending, so it disables its own submit button
    expect(screen.getByText('submitting')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'submit' }));
    expect(submitAnswer).toHaveBeenCalledTimes(1);

    settle({
      success: true,
      data: { correct: false, pointsEarned: 0, feedback: '', attemptId: 'a1', saved: true },
    });
    expect(await screen.findByText('graded-wrong')).toBeInTheDocument();
    expect(screen.queryByText('submitting')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('tells the solver a hint request is pending until it settles', async () => {
    const user = userEvent.setup();
    let settle: (v: Awaited<ReturnType<typeof requestHint>>) => void = () => {};
    vi.mocked(requestHint).mockImplementation(
      () =>
        new Promise((r) => {
          settle = r;
        }),
    );

    render(<ProblemSolverClient problem={problem} relatedProblemIds={[]} />);
    await user.click(screen.getByRole('button', { name: 'hint' }));
    expect(await screen.findByText('hint-pending')).toBeInTheDocument();

    settle({ success: true, data: { content: 'x', pointCost: 0, order: 1 } });
    await waitFor(() => expect(screen.queryByText('hint-pending')).not.toBeInTheDocument());
  });
});

import { getProblemById } from '@nextcalc/math-engine/problems';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { submitAnswer } from '@/app/actions/problems';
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
  }) => (
    <div>
      <button type="button" onClick={() => props.onSubmitAnswer('42')}>
        submit
      </button>
      {props.answerChecked && <span>{props.isCorrect ? 'graded-correct' : 'graded-wrong'}</span>}
    </div>
  ),
}));

const problem = getProblemById('calc-deriv-001');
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
    await user.click(screen.getByRole('button', { name: 'submit' }));
    expect(submitAnswer).toHaveBeenCalledTimes(1);

    settle({
      success: true,
      data: { correct: false, pointsEarned: 0, feedback: '', attemptId: 'a1', saved: true },
    });
    expect(await screen.findByText('graded-wrong')).toBeInTheDocument();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });
});

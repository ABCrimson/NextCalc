import type { Problem } from '@nextcalc/math-engine/problems';
import { getProblem } from '@nextcalc/math-engine/problems';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Activity } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { submitAnswer } from '@/lib/actions/problems';
import { ProblemSolverClient } from './problem-solver-client';

vi.mock('@/lib/actions/problems', () => ({
  submitAnswer: vi.fn(),
  requestHint: vi.fn(async () => ({ success: false })),
}));

// The solver UI is covered elsewhere; the stub exposes the submit path, the verdict and the score.
vi.mock('@/components/math/interactive-solver', () => ({
  InteractiveSolver: (props: {
    onSubmitAnswer: (answer: string) => void;
    answerChecked: boolean;
    isCorrect: boolean;
    currentScore: number;
  }) => (
    <div>
      <button type="button" onClick={() => props.onSubmitAnswer('42')}>
        submit
      </button>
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
function Route({ mode }: { mode: 'visible' | 'hidden' }) {
  return (
    <Activity mode={mode}>
      <ProblemSolverClient problem={problem} relatedProblemIds={[]} />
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
});

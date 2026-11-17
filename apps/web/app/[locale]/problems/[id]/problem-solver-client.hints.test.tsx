import type { Problem } from '@nextcalc/math-engine/problems';
import { getProblem } from '@nextcalc/math-engine/problems';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { requestHint, submitAnswer } from '@/app/actions/problems';
import { HintRequestSchema } from '@/lib/validations/learning';
import { ProblemSolverClient } from './problem-solver-client';
import { toSolverProblem } from './resolve-problem';

vi.mock('@/app/actions/problems', () => ({
  submitAnswer: vi.fn(),
  requestHint: vi.fn(),
}));

// A stub solver: one button per hint, and the text of each revealed hint
vi.mock('@/components/math/interactive-solver', () => ({
  InteractiveSolver: (props: {
    problem: Problem;
    revealedHints: number[];
    onRequestHint: (index: number) => void;
    onSubmitAnswer: (answer: string) => void;
  }) => (
    <div>
      {props.problem.hints.map((hint, index) => (
        <button key={hint.order} type="button" onClick={() => props.onRequestHint(index)}>
          {`hint ${index}`}
        </button>
      ))}
      <button type="button" onClick={() => props.onSubmitAnswer('3')}>
        submit
      </button>
      <ul>
        {props.revealedHints.map((index) => (
          <li key={index}>{`revealed ${index}: ${props.problem.hints[index]?.text ?? ''}`}</li>
        ))}
      </ul>
    </div>
  ),
}));

const dbProblem = toSolverProblem({
  id: 'cm1row',
  slug: 'limits-of-sequences',
  title: 'Limits of Sequences',
  description: 'Find the limit.',
  content: 'Compute the limit of (2n + 1) / n.',
  difficulty: 'INTERMEDIATE',
  points: 20,
  estimatedTime: 10,
  topics: [{ topic: { id: 't1', name: 'Calculus', slug: 'calculus', category: 'CALCULUS' } }],
  hints: [
    { order: 0, pointCost: 3 },
    { order: 1, pointCost: 5 },
  ],
});

const formOf = (call: number) => {
  const fd = vi.mocked(requestHint).mock.calls[call]?.[1];
  return fd === undefined ? {} : Object.fromEntries(fd.entries());
};

beforeEach(() => {
  vi.mocked(requestHint).mockReset();
  vi.mocked(submitAnswer).mockReset();
});

describe('ProblemSolverClient hints', () => {
  it('shows a database hint with the text requestHint serves, asked for by slug and order', async () => {
    const user = userEvent.setup();
    vi.mocked(requestHint).mockResolvedValue({
      success: true,
      data: { content: 'Divide numerator and denominator by n.', pointCost: 3, order: 0 },
    });

    render(<ProblemSolverClient problem={dbProblem} source="db" relatedProblemIds={[]} />);
    await user.click(screen.getByRole('button', { name: 'hint 0' }));

    expect(
      await screen.findByText('revealed 0: Divide numerator and denominator by n.'),
    ).toBeInTheDocument();
    expect(formOf(0)).toEqual({ problemId: 'limits-of-sequences', hintOrder: '0' });
    // The server action must accept the stored order 0 the client sends
    expect(HintRequestSchema.safeParse(formOf(0)).success).toBe(true);
  });

  it('submits a database problem by its slug', async () => {
    const user = userEvent.setup();
    vi.mocked(submitAnswer).mockResolvedValue({ success: false, code: 'FAILED' });

    render(<ProblemSolverClient problem={dbProblem} source="db" relatedProblemIds={[]} />);
    await user.click(screen.getByRole('button', { name: 'submit' }));

    const fd = vi.mocked(submitAnswer).mock.calls[0]?.[1];
    expect(fd?.get('problemId')).toBe('limits-of-sequences');
  });

  it('keeps a database hint hidden and says so when requestHint refuses it', async () => {
    const user = userEvent.setup();
    vi.mocked(requestHint).mockResolvedValue({ success: false, error: 'Authentication required' });

    render(<ProblemSolverClient problem={dbProblem} source="db" relatedProblemIds={[]} />);
    await user.click(screen.getByRole('button', { name: 'hint 0' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('hintUnavailable');
    expect(screen.queryByText(/revealed 0/)).not.toBeInTheDocument();
  });

  it('reveals a bank hint from the bank text and records it by its own order', async () => {
    const user = userEvent.setup();
    vi.mocked(requestHint).mockResolvedValue({ success: false, error: 'Authentication required' });
    const bank = getProblem('calc-deriv-001');
    if (!bank) throw new Error('fixture problem missing from the bank');
    const first = bank.hints[0];
    if (!first) throw new Error('fixture problem has no hints');

    render(<ProblemSolverClient problem={bank} relatedProblemIds={[]} />);
    await user.click(screen.getByRole('button', { name: 'hint 0' }));

    expect(await screen.findByText(`revealed 0: ${first.text}`)).toBeInTheDocument();
    expect(formOf(0)).toEqual({ problemId: 'calc-deriv-001', hintOrder: String(first.order) });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

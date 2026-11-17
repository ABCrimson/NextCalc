import { MathTopic } from '@nextcalc/math-engine/knowledge';
import { DifficultyLevel, type Problem, ProblemType } from '@nextcalc/math-engine/problems';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { type PracticeMetrics, PracticeMode } from './practice-mode';

// KaTeX renders async in happy-dom: render the raw expression instead
vi.mock('@/components/ui/math-renderer', () => ({
  MathRenderer: ({ expression }: { expression: string }) => <span>{expression}</span>,
}));

// The locale-aware Link marks its anchor so a plain <a href> is distinguishable.
vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href} data-locale-link="true">
      {children}
    </a>
  ),
}));

// Warm the dynamically imported engine modules so the first grading is not
// slowed by a cold transform.
beforeAll(async () => {
  await import('@nextcalc/math-engine/equivalence');
  await import('@nextcalc/math-engine/parser');
});

afterEach(() => {
  vi.useRealTimers();
});

function makeProblem(id: string, answer: string, statement = `Solve ${id}`): Problem {
  return {
    id,
    title: `Problem ${id}`,
    topic: MathTopic.Algebra,
    difficulty: DifficultyLevel.Beginner,
    type: ProblemType.Computation,
    statement,
    solution: { answer, explanation: '', steps: [], insights: [] },
    hints: [],
    prerequisites: [],
    related: [],
    tags: [],
    estimatedTime: 1,
    points: 100,
  };
}

async function startSession() {
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: /start practice session/i }));
  return user;
}

async function answer(user: ReturnType<typeof userEvent.setup>, text: string) {
  await user.type(screen.getByPlaceholderText('Enter your answer...'), text);
  await user.click(screen.getByRole('button', { name: /submit answer/i }));
}

describe('PracticeMode grading', () => {
  it.each([
    ['1/2', '0.5'],
    ['2*x', 'x*2'],
    ['2', 'x = 2'],
    ['x = 3, y = 1', 'x = 3, y = 1'],
    ['x = 8 or x = -2', 'x = 8 or x = -2'],
  ])('accepts an equivalent answer: %s as %s', async (canonical, typed) => {
    const onComplete = vi.fn<(metrics: PracticeMetrics) => void>();
    render(
      <PracticeMode
        problems={[makeProblem('a', canonical)]}
        config={{ questionCount: 1 }}
        onComplete={onComplete}
      />,
    );
    const user = await startSession();
    await answer(user, typed);

    await waitFor(() => expect(onComplete).toHaveBeenCalledTimes(1));
    expect(onComplete.mock.calls[0]![0].correctAnswers).toBe(1);
  });

  it('rejects a mathematically different answer', async () => {
    const onComplete = vi.fn<(metrics: PracticeMetrics) => void>();
    render(
      <PracticeMode
        problems={[makeProblem('a', '1/2')]}
        config={{ questionCount: 1 }}
        onComplete={onComplete}
      />,
    );
    const user = await startSession();
    await answer(user, '0.6');

    await waitFor(() => expect(onComplete).toHaveBeenCalledTimes(1));
    expect(onComplete.mock.calls[0]![0].correctAnswers).toBe(0);
  });

  it('falls back to a case-insensitive string match for a non-expression answer', async () => {
    const onComplete = vi.fn<(metrics: PracticeMetrics) => void>();
    render(
      <PracticeMode
        problems={[makeProblem('a', 'Yes, it converges')]}
        config={{ questionCount: 1 }}
        onComplete={onComplete}
      />,
    );
    const user = await startSession();
    await answer(user, 'yes, it converges');

    await waitFor(() => expect(onComplete).toHaveBeenCalledTimes(1));
    expect(onComplete.mock.calls[0]![0].correctAnswers).toBe(1);
  });
});

describe('PracticeMode reporting', () => {
  it('reports the same score and best streak the user saw', async () => {
    const onComplete = vi.fn<(metrics: PracticeMetrics) => void>();
    render(
      <PracticeMode
        problems={[makeProblem('a', '1'), makeProblem('b', '2')]}
        config={{ questionCount: 2 }}
        onComplete={onComplete}
      />,
    );
    const user = await startSession();
    await answer(user, '1');
    await waitFor(() => expect(screen.getByText('2 / 2')).toBeInTheDocument());
    await answer(user, '2');

    await waitFor(() => expect(onComplete).toHaveBeenCalledTimes(1));
    const metrics = onComplete.mock.calls[0]![0];
    // 100 * (1 + 0.1) = 110 (floor 110.00000000000001) then 100 * (1 + 0.2) = 120
    expect(metrics.score).toBe(110 + 120);
    expect(metrics.streak).toBe(2);
    expect(metrics.bestStreak).toBe(2);
    expect(await screen.findByText('230')).toBeInTheDocument();
  });

  it('renders embedded LaTeX in the statement through the math renderer', async () => {
    render(
      <PracticeMode
        problems={[makeProblem('a', '1', 'Evaluate $x^2$ now')]}
        config={{ questionCount: 1 }}
      />,
    );
    await startSession();
    expect(screen.getByText('x^2')).toBeInTheDocument();
    expect(screen.queryByText(/\$x\^2\$/)).not.toBeInTheDocument();
  });

  it('hides the question while paused', async () => {
    render(<PracticeMode problems={[makeProblem('a', '1')]} config={{ questionCount: 1 }} />);
    const user = await startSession();
    expect(screen.getByText('Solve a')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /pause session/i }));
    expect(screen.queryByText('Solve a')).not.toBeInTheDocument();
  });

  it('restarts in place without reloading the page', async () => {
    const user = userEvent.setup();
    render(<PracticeMode problems={[makeProblem('a', '1')]} config={{ questionCount: 1 }} />);
    await user.click(screen.getByRole('button', { name: /start practice session/i }));
    await answer(user, '1');
    await user.click(await screen.findByRole('button', { name: /try again/i }));
    expect(screen.getByRole('button', { name: /start practice session/i })).toBeInTheDocument();
  });
});

describe('PracticeMode summary', () => {
  it('links "New Session" through the locale-aware Link', async () => {
    render(<PracticeMode problems={[makeProblem('a', '1')]} config={{ questionCount: 1 }} />);
    const user = await startSession();
    await answer(user, '1');
    const link = await screen.findByRole('link', { name: /new session/i });
    expect(link).toHaveAttribute('href', '/practice');
    expect(link).toHaveAttribute('data-locale-link', 'true');
  });

  it('renders the difficulty through DifficultyBadge, not an English label', async () => {
    render(<PracticeMode problems={[makeProblem('a', '1')]} config={{ questionCount: 1 }} />);
    await startSession();
    expect(screen.getByText('beginner')).toBeInTheDocument();
    expect(screen.queryByText('Beginner')).not.toBeInTheDocument();
  });
});

describe('PracticeMode timeout', () => {
  it('auto-submits exactly one wrong answer per timeout under StrictMode', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
    const onComplete = vi.fn<(metrics: PracticeMetrics) => void>();
    render(
      <StrictMode>
        <PracticeMode
          problems={[makeProblem('a', '1'), makeProblem('b', '2')]}
          config={{ questionCount: 2, timeLimit: 2 }}
          onComplete={onComplete}
        />
      </StrictMode>,
    );
    act(() => {
      screen.getByRole('button', { name: /start practice session/i }).click();
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    // One timeout moved to question 2 (a duplicate would have completed the session)
    expect(screen.getByText('2 / 2')).toBeInTheDocument();
    expect(onComplete).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onComplete.mock.calls[0]![0].totalQuestions).toBe(2);
    expect(onComplete.mock.calls[0]![0].correctAnswers).toBe(0);
  });
});

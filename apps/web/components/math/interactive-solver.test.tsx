import type { Problem } from '@nextcalc/math-engine/problems';
import { fireEvent, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import en from '@/messages/en.json';
import { renderWithIntl } from '@/test/renderWithIntl';
import { InteractiveSolver } from './interactive-solver';

vi.unmock('next-intl');

// The locale-aware Link marks its anchor so a plain <a href> is distinguishable.
vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href} data-locale-link="true">
      {children}
    </a>
  ),
}));

// Strings of problems.solver that the catalogue gains when the i18n request for
// this item is merged; the test supplies them itself until then.
const solverStrings = {
  ariaLabel: 'Interactive problem solver',
  time: 'Time: {time}',
  points: 'Points: {score} / {potential}',
  workAreaTitle: 'Your Work Area',
  workAreaDescription:
    'Enter your solution below. You can use LaTeX notation for mathematical expressions.',
  answerPlaceholder: 'Type your answer here...',
  answerAriaLabel: 'Answer input area',
  correctTitle: 'Correct!',
  correctMessage: 'Excellent work! You earned {points, plural, one {# point} other {# points}}.',
  incorrectTitle: 'Not quite right',
  incorrectMessage: 'Review your work and try again. Consider requesting a hint if you are stuck.',
  checkAnswer: 'Check Answer',
  checkAnswerAria: 'Check answer',
  clear: 'Clear',
  clearAria: 'Clear answer',
  solutionSteps: 'Solution Steps',
  showSolution: 'Show Solution',
  hideSolution: 'Hide Solution',
  showSolutionAria: 'Show solution',
  hideSolutionAria: 'Hide solution',
  primaryMethod: 'Primary Method',
  showSolutionPrompt: 'Click "Show Solution" to reveal the step-by-step solution.',
  tryFirst: 'Try solving it yourself first!',
  keyInsights: 'Key Insights',
  hints: 'Hints',
  hintsDescription: 'Hints reduce your potential score. Use them wisely!',
  noHints: 'No hints available for this problem.',
  navigation: 'Navigation',
  previousProblem: 'Previous Problem',
  nextProblem: 'Next Problem',
  relatedProblems: 'Related Problems',
  relatedProblem: 'Problem {id}',
  hintNumber: 'Hint {number}',
  hintCost: '-{cost} pts',
  revealHint: 'Reveal Hint',
  revealHintAria: 'Reveal hint {number}',
};
const messages = {
  ...en,
  problems: { ...en.problems, solver: { ...en.problems.solver, ...solverStrings } },
};
const render = (ui: ReactElement) => renderWithIntl(ui, { messages });

vi.mock('@/components/math/check-work-panel', () => ({ CheckWorkPanel: () => null }));

// KaTeX renders async in happy-dom: the stub exposes the expression it was given.
vi.mock('@/components/ui/math-renderer', () => ({
  DisplayMath: ({ expression }: { expression: string }) => (
    <span data-testid="display-math">{expression}</span>
  ),
}));

const problem = {
  id: 'p1',
  title: 'Derivative',
  topic: 'calculus',
  difficulty: 1,
  type: 'computation',
  statement: 'Differentiate x^2',
  latex: 'x^{2}',
  solution: {
    answer: '2*x',
    steps: [
      {
        stepNumber: 1,
        description: 'Apply the power rule',
        expression: 'd/dx x^2',
        latex: '\frac{d}{dx}x^{2}',
        explanation: 'Bring down the exponent.',
      },
    ],
    insights: [],
  },
  hints: [{ order: 1, text: 'Think power rule', cost: 1, reveals: 'approach' }],
  prerequisites: [],
  related: [],
  tags: [],
  points: 10,
} as unknown as Problem;

describe('InteractiveSolver keyboard shortcuts', () => {
  it('scopes shortcuts to the section: window-level keys do nothing', () => {
    const onRequestHint = vi.fn();
    render(<InteractiveSolver problem={problem} onRequestHint={onRequestHint} />);
    fireEvent.keyDown(window, { code: 'KeyH', altKey: true });
    fireEvent.keyDown(document.body, { code: 'KeyH', altKey: true });
    expect(onRequestHint).not.toHaveBeenCalled();
  });

  it('leaves Ctrl+H and Ctrl+S to the browser', () => {
    const onRequestHint = vi.fn();
    render(<InteractiveSolver problem={problem} onRequestHint={onRequestHint} />);
    const area = screen.getByLabelText('Answer input area');
    const hEvent = fireEvent.keyDown(area, { key: 'h', code: 'KeyH', ctrlKey: true });
    const sEvent = fireEvent.keyDown(area, { key: 's', code: 'KeyS', ctrlKey: true });
    expect(hEvent).toBe(true);
    expect(sEvent).toBe(true);
    expect(onRequestHint).not.toHaveBeenCalled();
  });

  it('Alt+H requests the next hint and Alt+S toggles the solution', () => {
    const onRequestHint = vi.fn();
    render(<InteractiveSolver problem={problem} onRequestHint={onRequestHint} />);
    const area = screen.getByLabelText('Answer input area');
    fireEvent.keyDown(area, { key: '˙', code: 'KeyH', altKey: true });
    expect(onRequestHint).toHaveBeenCalledWith(0);

    expect(screen.getByText(/Click "Show Solution"/)).toBeInTheDocument();
    fireEvent.keyDown(area, { key: 'ß', code: 'KeyS', altKey: true });
    expect(screen.queryByText(/Click "Show Solution"/)).not.toBeInTheDocument();
    fireEvent.keyDown(area, { key: 'Escape' });
    expect(screen.getByText(/Click "Show Solution"/)).toBeInTheDocument();
  });

  it('Ctrl+Enter submits the typed answer from the work area', () => {
    const onSubmitAnswer = vi.fn();
    render(<InteractiveSolver problem={problem} onSubmitAnswer={onSubmitAnswer} />);
    const area = screen.getByLabelText('Answer input area');
    fireEvent.change(area, { target: { value: '2x' } });
    fireEvent.keyDown(area, { key: 'Enter', ctrlKey: true });
    expect(onSubmitAnswer).toHaveBeenCalledWith('2x');
  });
});

describe('InteractiveSolver LaTeX', () => {
  it('routes problem and step LaTeX through DisplayMath instead of raw text', () => {
    render(<InteractiveSolver problem={problem} />);
    expect(screen.getAllByTestId('display-math').map((n) => n.textContent)).toEqual(['x^{2}']);
    fireEvent.keyDown(screen.getByLabelText('Answer input area'), {
      code: 'KeyS',
      altKey: true,
    });
    fireEvent.click(screen.getByRole('button', { name: /Apply the power rule/ }));
    expect(screen.getAllByTestId('display-math').map((n) => n.textContent)).toEqual([
      'x^{2}',
      '\frac{d}{dx}x^{2}',
    ]);
  });
});

describe('InteractiveSolver submission and hint state', () => {
  it('disables and marks busy the submit button while isSubmitting', () => {
    const onSubmitAnswer = vi.fn();
    render(<InteractiveSolver problem={problem} onSubmitAnswer={onSubmitAnswer} isSubmitting />);
    const area = screen.getByLabelText('Answer input area');
    fireEvent.change(area, { target: { value: '2x' } });
    const submit = screen.getByRole('button', { name: /checking/i });
    expect(submit).toBeDisabled();
    expect(submit).toHaveAttribute('aria-busy', 'true');
    fireEvent.click(submit);
    fireEvent.keyDown(area, { key: 'Enter', ctrlKey: true });
    expect(onSubmitAnswer).not.toHaveBeenCalled();
  });

  it('enables the submit button when not submitting', () => {
    render(<InteractiveSolver problem={problem} />);
    fireEvent.change(screen.getByLabelText('Answer input area'), { target: { value: '2x' } });
    expect(screen.getByRole('button', { name: /Check Answer/ })).toBeEnabled();
  });

  it('disables every hint button and Alt+H while hintPending', () => {
    const onRequestHint = vi.fn();
    render(<InteractiveSolver problem={problem} onRequestHint={onRequestHint} hintPending />);
    expect(screen.getByRole('button', { name: 'Reveal Hint' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Reveal Hint' })).toHaveAccessibleDescription(
      'Reveal hint 1',
    );
    fireEvent.keyDown(screen.getByLabelText('Answer input area'), { code: 'KeyH', altKey: true });
    expect(onRequestHint).not.toHaveBeenCalled();
  });
});

describe('InteractiveSolver feedback', () => {
  it('reports the awarded score, not the potential points, for a correct answer', () => {
    // 10 potential points, 1 spent on a hint: the server awarded 7.
    render(
      <InteractiveSolver
        problem={problem}
        answerChecked
        isCorrect
        revealedHints={[0]}
        currentScore={7}
      />,
    );
    expect(screen.getByText('Excellent work! You earned 7 points.')).toBeInTheDocument();
    expect(screen.queryByText(/earned 9 points/)).not.toBeInTheDocument();
  });

  it('shows the not-quite-right message for a wrong answer', () => {
    render(<InteractiveSolver problem={problem} answerChecked isCorrect={false} />);
    expect(screen.getByText('Not quite right')).toBeInTheDocument();
  });
});

describe('InteractiveSolver related problems and difficulty', () => {
  it('links related problems through the locale-aware Link', () => {
    const withRelated = { ...problem, related: ['p2'] } as unknown as Problem;
    render(<InteractiveSolver problem={withRelated} />);
    const link = screen.getByRole('link', { name: /Problem p2/ });
    expect(link).toHaveAttribute('href', '/problems/p2');
    expect(link).toHaveAttribute('data-locale-link', 'true');
  });

  it('labels the difficulty rank through the shared badge', () => {
    const hard = { ...problem, difficulty: 5 } as unknown as Problem;
    render(<InteractiveSolver problem={hard} />);
    expect(screen.getByText('Master')).toBeInTheDocument();
  });
});

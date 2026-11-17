import type { Problem } from '@nextcalc/math-engine/problems';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { InteractiveSolver } from './interactive-solver';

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

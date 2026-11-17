import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Problem } from '@/types/problems';
import { ProblemBrowser } from './problem-browser';

vi.mock('@/components/ui/progress-ring', () => ({
  ProgressRing: ({ value }: { value: number }) => <span>{value}%</span>,
}));

function makeProblem(overrides: Partial<Problem> = {}): Problem {
  return {
    id: 'p1',
    title: 'Quadratic roots',
    description: 'Solve a quadratic equation',
    difficulty: 'beginner',
    topics: ['algebra'],
    createdAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-02'),
    ...overrides,
  };
}

describe('ProblemBrowser', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('keyboard activation of the favourite button does not select the problem', async () => {
    const onProblemSelect = vi.fn();
    const onToggleFavorite = vi.fn();
    render(
      <ProblemBrowser
        problems={[makeProblem()]}
        onProblemSelect={onProblemSelect}
        onToggleFavorite={onToggleFavorite}
      />,
    );
    const heart = screen.getByRole('button', { name: 'Add to favorites' });
    heart.focus();
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.keyboard('{Enter}');
    await user.keyboard(' ');
    expect(onToggleFavorite).toHaveBeenCalledTimes(2);
    expect(onProblemSelect).not.toHaveBeenCalled();
  });

  it('Enter on the focused card still selects the problem', async () => {
    const onProblemSelect = vi.fn();
    render(<ProblemBrowser problems={[makeProblem()]} onProblemSelect={onProblemSelect} />);
    const card = screen.getByRole('article');
    card.focus();
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.keyboard('{Enter}');
    expect(onProblemSelect).toHaveBeenCalledTimes(1);
  });

  it('clear filters empties the search input and cancels a pending debounced search', () => {
    render(<ProblemBrowser problems={[makeProblem()]} onProblemSelect={vi.fn()} />);
    const input = screen.getByLabelText('Search problems') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'zzzz' } });
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(screen.getByText('No problems found matching your filters.')).toBeTruthy();

    fireEvent.change(input, { target: { value: 'yyyy' } });
    fireEvent.click(screen.getAllByRole('button', { name: /clear/i })[0] as HTMLElement);
    expect(input.value).toBe('');
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(input.value).toBe('');
    expect(screen.queryByText('No problems found matching your filters.')).toBeNull();
    expect(screen.getByText('Quadratic roots')).toBeTruthy();
  });

  it('renders no stray 0 when attempts is 0', () => {
    render(
      <ProblemBrowser
        problems={[makeProblem({ successRate: 50, attempts: 0 })]}
        onProblemSelect={vi.fn()}
      />,
    );
    expect(screen.getByText('0 attempts')).toBeTruthy();
  });
});

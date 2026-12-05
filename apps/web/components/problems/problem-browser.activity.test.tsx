import { act, fireEvent, render, screen } from '@testing-library/react';
import { Activity } from 'react';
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

const problems = [
  makeProblem(),
  makeProblem({ id: 'p2', title: 'Derivative rules', description: 'Differentiate' }),
];

function tree(mode: 'visible' | 'hidden') {
  return (
    <Activity mode={mode}>
      <ProblemBrowser problems={problems} onProblemSelect={vi.fn()} />
    </Activity>
  );
}

describe('ProblemBrowser under Activity', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('applies a search typed just before a hide once the page is shown again', () => {
    const { rerender } = render(tree('visible'));
    fireEvent.change(screen.getByLabelText('Search problems'), { target: { value: 'deriv' } });
    act(() => {
      vi.advanceTimersByTime(100);
    });
    rerender(tree('hidden'));
    rerender(tree('visible'));
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(screen.queryByText('Quadratic roots')).toBeNull();
    expect(screen.getByText('Derivative rules')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Clear all' })).toBeTruthy();
  });
});

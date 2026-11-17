/**
 * AStarVisualizer: a found path is reported in moves (edges) and its cost,
 * not in the number of nodes it visits.
 */

import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('./UnifiedGraphRenderer', () => ({
  UnifiedGraphRenderer: () => null,
}));

const { AStarVisualizer } = await import('./AStarVisualizer');

describe('AStarVisualizer', () => {
  it('reports the Simple Maze path as 14 moves of cost 14', () => {
    render(<AStarVisualizer />);

    // Jump the progress slider (the second slider) to the final step.
    const progress = screen.getAllByRole('slider')[1]!;
    fireEvent.keyDown(progress, { key: 'End' });

    // (1,1) → (6,10) on a 4-connected unit grid: the obstacles leave a
    // monotone route open, so the optimum is the Manhattan distance 5 + 9 = 14.
    expect(screen.getByText('astar.pathFound:{"moves":14,"cost":14}')).toBeTruthy();
    const badge = screen.getByText('Path Length').nextElementSibling;
    expect(badge?.textContent).toBe('14');
  });
});

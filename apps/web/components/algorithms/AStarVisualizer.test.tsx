/**
 * AStarVisualizer: a found path is reported in moves (edges) and its cost,
 * not in the number of nodes it visits; controls carry accessible names and
 * step changes reach a polite live region.
 */

import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { GraphNode } from './UnifiedGraphRenderer';

const rendererProps: {
  current: { nodes: GraphNode[]; ariaLabel?: string; ariaDescribedBy?: string } | null;
} = {
  current: null,
};

vi.mock('./UnifiedGraphRenderer', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./UnifiedGraphRenderer')>()),
  UnifiedGraphRenderer: (props: {
    nodes: GraphNode[];
    ariaLabel?: string;
    ariaDescribedBy?: string;
  }) => {
    rendererProps.current = props;
    return null;
  },
}));

const { AStarVisualizer } = await import('./AStarVisualizer');

describe('AStarVisualizer', () => {
  it('reports the Simple Maze path as 14 moves of cost 14', () => {
    render(<AStarVisualizer />);

    const progress = screen.getByRole('slider', { name: 'player.progress' });
    fireEvent.keyDown(progress, { key: 'End' });

    // (1,1) → (6,10) on a 4-connected unit grid: the obstacles leave a
    // monotone route open, so the optimum is the Manhattan distance 5 + 9 = 14.
    expect(screen.getByRole('status').textContent).toBe('astar.pathFound:{"moves":14,"cost":14}');
    // The visible card description shows the same line as the live region.
    expect(screen.getAllByText('astar.pathFound:{"moves":14,"cost":14}')).toHaveLength(2);
    const badge = screen.getByText('astar.viz.pathLength').nextElementSibling;
    expect(badge?.textContent).toBe('14');
  });

  it('names every slider, select and preset radio', () => {
    render(<AStarVisualizer />);

    expect(screen.getByRole('slider', { name: 'player.stepDelay' })).toBeTruthy();
    expect(screen.getByRole('slider', { name: 'player.progress' })).toBeTruthy();
    expect(screen.getByRole('combobox', { name: 'astar.viz.heuristic' })).toBeTruthy();
    expect(screen.getByRole('radiogroup', { name: 'astar.viz.scenario' })).toBeTruthy();
    const names = screen.getAllByRole('radio').map((radio) => radio.getAttribute('aria-label'));
    expect(names).toEqual([
      'astar.viz.presets.simpleMaze',
      'astar.viz.presets.complexMaze',
      'astar.viz.presets.openField',
    ]);
    // A preset picker controls no panel: no aria-controls pointing at an unmounted id
    for (const radio of screen.getAllByRole('radio')) {
      expect(radio).not.toHaveAttribute('aria-controls');
    }
  });

  it('announces the step in a polite status region after Step forward', () => {
    render(<AStarVisualizer />);
    const status = screen.getByRole('status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    const before = status.textContent;

    fireEvent.click(screen.getByRole('button', { name: 'controls.stepForward' }));

    expect(status.textContent).not.toBe(before);
    expect(status.textContent).toMatch(/^player\.stepOf:\{"current":2,/);
  });

  it('paints open-set nodes as frontier, never as the node being expanded', () => {
    render(<AStarVisualizer />);
    fireEvent.click(screen.getByRole('button', { name: 'controls.stepForward' }));

    const states = rendererProps.current?.nodes.map((n) => n.state) ?? [];
    expect(states).toContain('frontier');
    expect(states.filter((s) => s === 'current').length).toBeLessThanOrEqual(1);
    expect(screen.getByRole('list', { name: 'legend.label' })).toBeTruthy();
  });

  it('gives the canvas a name and points its description at the instructions', () => {
    render(<AStarVisualizer />);
    expect(rendererProps.current?.ariaLabel).toBe('astar.viz.canvasLabel');
    const describedBy = rendererProps.current?.ariaDescribedBy;
    expect(describedBy).toBeTruthy();
    expect(document.getElementById(describedBy ?? '')?.textContent).toBe('astar.viz.instructions');
  });
});

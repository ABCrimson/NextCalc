/**
 * GraphTraversalVisualizer: controls carry accessible names, the canvas is
 * described by the visible instructions, and step changes reach a polite live
 * region.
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

const { GraphTraversalVisualizer } = await import('./GraphTraversalVisualizer');

describe('GraphTraversalVisualizer', () => {
  it('names its sliders and every radio', () => {
    render(<GraphTraversalVisualizer />);

    expect(screen.getByRole('slider', { name: 'player.stepDelay' })).toBeTruthy();
    expect(screen.getByRole('slider', { name: 'player.progress' })).toBeTruthy();
    expect(screen.getByRole('radiogroup', { name: 'graphTraversal.viz.structure' })).toBeTruthy();
    for (const radio of screen.getAllByRole('radio')) {
      // A preset picker controls no panel: no aria-controls pointing at an unmounted id
      expect(radio).not.toHaveAttribute('aria-controls');
      expect(radio.textContent || radio.getAttribute('aria-label')).toBeTruthy();
    }
    expect(
      screen.getByRole('radio', { name: 'graphTraversal.viz.presets.cyclicGraph.name' }),
    ).toBeTruthy();
  });

  it('announces the step after Step forward and reports the finished traversal', () => {
    render(<GraphTraversalVisualizer />);
    const status = screen.getByRole('status');
    const before = status.textContent;
    const stepForward = screen.getByRole('button', { name: 'controls.stepForward' });

    fireEvent.click(stepForward);
    expect(status.textContent).not.toBe(before);

    // The binary tree has 7 nodes, all reachable from the root.
    for (let i = 0; i < 20; i++) fireEvent.click(stepForward);
    expect(status.textContent).toBe('graphTraversal.viz.complete:{"count":7}');
  });

  it('paints queued nodes as frontier, keeping the path colour for found paths', () => {
    render(<GraphTraversalVisualizer />);
    fireEvent.click(screen.getByRole('button', { name: 'controls.stepForward' }));

    // Binary tree, BFS, step 2: node 1 is visited, node 2 is expanded, node 3 waits in the queue.
    const byId = new Map(rendererProps.current?.nodes.map((n) => [n.id, n.state]));
    expect(byId.get('2')).toBe('current');
    expect(byId.get('3')).toBe('frontier');
    expect([...byId.values()]).not.toContain('path');
    expect(screen.getByRole('list', { name: 'legend.label' })).toBeTruthy();
  });

  it('gives the canvas a name and points its description at the instructions', () => {
    render(<GraphTraversalVisualizer />);
    expect(rendererProps.current?.ariaLabel).toBe('graphTraversal.viz.canvasLabel');
    expect(document.getElementById(rendererProps.current?.ariaDescribedBy ?? '')?.textContent).toBe(
      'graphTraversal.viz.instructions',
    );
  });
});

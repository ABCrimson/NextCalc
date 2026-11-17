/**
 * GraphTraversalVisualizer: controls carry accessible names, the canvas is
 * described by the visible instructions, and step changes reach a polite live
 * region.
 */

import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const rendererProps: { current: { ariaLabel?: string; ariaDescribedBy?: string } | null } = {
  current: null,
};

vi.mock('./UnifiedGraphRenderer', () => ({
  UnifiedGraphRenderer: (props: { ariaLabel?: string; ariaDescribedBy?: string }) => {
    rendererProps.current = props;
    return null;
  },
}));

const { GraphTraversalVisualizer } = await import('./GraphTraversalVisualizer');

describe('GraphTraversalVisualizer', () => {
  it('names its sliders and every tab', () => {
    render(<GraphTraversalVisualizer />);

    expect(screen.getByRole('slider', { name: 'player.speed' })).toBeTruthy();
    expect(screen.getByRole('slider', { name: 'player.progress' })).toBeTruthy();
    expect(screen.getByRole('tablist', { name: 'graphTraversal.viz.structure' })).toBeTruthy();
    for (const tab of screen.getAllByRole('tab')) {
      expect(tab.textContent || tab.getAttribute('aria-label')).toBeTruthy();
    }
    expect(
      screen.getByRole('tab', { name: 'graphTraversal.viz.presets.cyclicGraph.name' }),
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

  it('gives the canvas a name and points its description at the instructions', () => {
    render(<GraphTraversalVisualizer />);
    expect(rendererProps.current?.ariaLabel).toBe('graphTraversal.viz.canvasLabel');
    expect(document.getElementById(rendererProps.current?.ariaDescribedBy ?? '')?.textContent).toBe(
      'graphTraversal.viz.instructions',
    );
  });
});

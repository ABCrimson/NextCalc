/**
 * MSTVisualizer: controls carry accessible names, the canvas is described by
 * the visible instructions, and step changes reach a polite live region.
 */

import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { GraphEdge } from './UnifiedGraphRenderer';

const rendererProps: {
  current: { edges: GraphEdge[]; ariaLabel?: string; ariaDescribedBy?: string } | null;
} = { current: null };

vi.mock('./UnifiedGraphRenderer', () => ({
  UnifiedGraphRenderer: (props: {
    edges: GraphEdge[];
    ariaLabel?: string;
    ariaDescribedBy?: string;
  }) => {
    rendererProps.current = props;
    return null;
  },
}));

const { MSTVisualizer } = await import('./MSTVisualizer');

describe('MSTVisualizer', () => {
  it('names its sliders and every preset radio', () => {
    render(<MSTVisualizer />);

    expect(screen.getByRole('slider', { name: 'player.stepDelay' })).toBeTruthy();
    expect(screen.getByRole('slider', { name: 'player.progress' })).toBeTruthy();
    expect(screen.getByRole('radiogroup', { name: 'player.graphPreset' })).toBeTruthy();
    const names = screen.getAllByRole('radio').map((radio) => radio.getAttribute('aria-label'));
    expect(names).toEqual([
      'mst.viz.presets.simpleNetwork.name',
      'mst.viz.presets.complexNetwork.name',
      'mst.viz.presets.denseGraph.name',
    ]);
    // A preset picker controls no panel: no aria-controls pointing at an unmounted id
    for (const radio of screen.getAllByRole('radio')) {
      expect(radio).not.toHaveAttribute('aria-controls');
    }
  });

  it('announces the step after Step forward and reports the finished tree', () => {
    render(<MSTVisualizer />);
    const status = screen.getByRole('status');
    const before = status.textContent;
    const stepForward = screen.getByRole('button', { name: 'controls.stepForward' });

    fireEvent.click(stepForward);
    expect(status.textContent).not.toBe(before);

    // Simple network: D-E 1, A-D 2, B-C 3, A-B 4, C-F 6 → 16.
    for (let i = 0; i < 40; i++) fireEvent.click(stepForward);
    expect(status.textContent).toBe('mst.viz.complete:{"weight":16}');
    // The renderer receives no per-edge animation values from the parent.
    expect(rendererProps.current?.edges.every((e) => !('flow' in e))).toBe(true);
  });

  it('gives the canvas a name and points its description at the instructions', () => {
    render(<MSTVisualizer />);
    expect(rendererProps.current?.ariaLabel).toBe('mst.viz.canvasLabel');
    expect(document.getElementById(rendererProps.current?.ariaDescribedBy ?? '')?.textContent).toBe(
      'mst.viz.instructions',
    );
  });
});

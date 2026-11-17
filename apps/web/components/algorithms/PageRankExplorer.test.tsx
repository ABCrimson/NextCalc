/**
 * PageRankExplorer: the animated computation ends on the instant result, and a
 * running animation cannot be left writing ranks for a graph that changed.
 */

import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ANIMATION_DURATIONS, createEdgeId, createNodeId, createPageRankScore } from './types';

/** Props of the most recent renderer render, so tests can drive its callbacks. */
const rendererProps: { current: Record<string, unknown> | null } = { current: null };

vi.mock('./PageRankGraphRenderer', () => ({
  PageRankGraphRenderer: (props: Record<string, unknown>) => {
    rendererProps.current = props;
    return null;
  },
}));

const { PageRankExplorer } = await import('./PageRankExplorer');

/** A→B→C→D: D is dangling, so a step without redistribution leaks rank. */
const LINEAR = (() => {
  const nodes = ['A', 'B', 'C', 'D'].map((label, i) => ({
    id: createNodeId(`node-${i}`),
    label,
    rank: createPageRankScore(0.25),
    position: { x: 100 * i, y: 100 },
  }));
  const edges = [0, 1, 2].map((i) => ({
    id: createEdgeId(`edge-${i}`),
    source: nodes[i]!.id,
    target: nodes[i + 1]!.id,
    weight: 1,
  }));
  return { nodes, edges, dampingFactor: 0.85 };
})();

function statValue(label: string): string {
  const row = screen.getByText(label).parentElement;
  return row?.querySelector('.font-mono')?.textContent ?? '';
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('PageRankExplorer animation', () => {
  it('ends the animation on the same ranks as the instant computation', () => {
    render(<PageRankExplorer initialGraph={LINEAR} showExplanations={false} />);
    const instant = {
      max: statValue('Max Rank:'),
      min: statValue('Min Rank:'),
      avg: statValue('Avg Rank:'),
    };
    expect(instant.avg).toBe('0.2500');

    fireEvent.click(screen.getByRole('button', { name: /animate/i }));
    act(() => {
      vi.advanceTimersByTime(ANIMATION_DURATIONS.normal * 25);
    });

    expect(screen.getByRole('button', { name: /animate/i })).toBeInTheDocument();
    expect({
      max: statValue('Max Rank:'),
      min: statValue('Min Rank:'),
      avg: statValue('Avg Rank:'),
    }).toEqual(instant);
  });

  it('disables graph editing while animating', () => {
    render(<PageRankExplorer initialGraph={LINEAR} showExplanations={false} />);
    fireEvent.click(screen.getByRole('button', { name: /animate/i }));

    expect(screen.getByRole('button', { name: /add node/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /linear/i })).toBeDisabled();
  });

  it('stopping the animation leaves no timer that later overwrites the ranks', () => {
    render(<PageRankExplorer initialGraph={LINEAR} showExplanations={false} />);
    const instantMax = statValue('Max Rank:');

    fireEvent.click(screen.getByRole('button', { name: /animate/i }));
    act(() => {
      vi.advanceTimersByTime(ANIMATION_DURATIONS.normal * 2);
    });
    fireEvent.click(screen.getByRole('button', { name: /stop/i }));
    expect(statValue('Max Rank:')).toBe(instantMax);

    act(() => {
      vi.advanceTimersByTime(ANIMATION_DURATIONS.normal * 25);
    });
    expect(statValue('Max Rank:')).toBe(instantMax);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('a graph change during the animation stops it instead of leaving it running', () => {
    render(<PageRankExplorer initialGraph={LINEAR} showExplanations={false} />);
    const instantMax = statValue('Max Rank:');

    fireEvent.click(screen.getByRole('button', { name: /animate/i }));
    act(() => {
      vi.advanceTimersByTime(ANIMATION_DURATIONS.normal * 2);
    });

    // Dragging a node in the renderer updates the graph.
    const onMove = rendererProps.current?.['onNodePositionUpdate'] as (
      id: string,
      position: { x: number; y: number },
    ) => void;
    act(() => {
      onMove(LINEAR.nodes[0]!.id, { x: 42, y: 42 });
    });
    act(() => {
      vi.advanceTimersByTime(ANIMATION_DURATIONS.normal * 25);
    });

    expect(statValue('Max Rank:')).toBe(instantMax);
    expect(screen.getByRole('button', { name: /animate/i })).toBeInTheDocument();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('PageRankExplorer graph editing', () => {
  const renderedNodes = () =>
    rendererProps.current?.['nodes'] as Array<{ id: string; label: string }>;

  it('adding a node after a deletion keeps node ids and labels unique', () => {
    render(<PageRankExplorer initialGraph={LINEAR} showExplanations={false} />);

    // Remove B, then add two nodes: the old length-derived ids reused node-3.
    const rowB = screen.getByText('B', { selector: '.w-12' }).parentElement;
    fireEvent.click(rowB!.querySelector('button')!);
    fireEvent.click(screen.getByRole('button', { name: /add node/i }));
    fireEvent.click(screen.getByRole('button', { name: /add node/i }));

    const nodes = renderedNodes();
    expect(nodes).toHaveLength(5);
    expect(new Set(nodes.map((n) => n.id)).size).toBe(5);
    expect(new Set(nodes.map((n) => n.label)).size).toBe(5);
  });
});

describe('PageRankExplorer renderer', () => {
  it('has no fake WebGL/SVG renderer toggle and always uses the one renderer', () => {
    render(<PageRankExplorer initialGraph={LINEAR} showExplanations={false} />);
    expect(screen.queryByText('WebGL')).toBeNull();
    expect(screen.queryByTitle(/renderer/i)).toBeNull();
    expect(rendererProps.current).not.toBeNull();
  });
});

describe('PageRankExplorer accessible names', () => {
  it('names every icon-only remove button after its node', () => {
    render(<PageRankExplorer initialGraph={LINEAR} showExplanations={false} />);
    for (const label of ['A', 'B', 'C', 'D']) {
      const row = screen.getByText(label, { selector: '.w-12' }).parentElement;
      const button = row?.querySelector('button');
      expect(button?.getAttribute('aria-label')).toContain(`"label":"${label}"`);
    }
  });

  it('names the icon-only recompute button and leaves no button unnamed', () => {
    render(<PageRankExplorer initialGraph={LINEAR} showExplanations={false} />);
    expect(screen.getByRole('button', { name: 'recompute' })).toBeInTheDocument();
    for (const button of screen.getAllByRole('button')) {
      expect((button.textContent ?? '').trim() || button.getAttribute('aria-label')).toBeTruthy();
    }
  });
});

describe('PageRankExplorer slider names', () => {
  it('names every slider thumb after its visible label', () => {
    render(<PageRankExplorer initialGraph={LINEAR} showExplanations={false} />);
    expect(screen.getByRole('slider', { name: 'Damping Factor' })).toBeInTheDocument();
    expect(screen.getByRole('slider', { name: 'Iterations' })).toBeInTheDocument();
  });
});

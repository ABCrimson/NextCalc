/**
 * PageRankExplorer: the animated computation ends on the instant result, and a
 * running animation cannot be left writing ranks for a graph that changed.
 */

import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { Activity, type ReactNode } from 'react';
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

// Radix Select portals its listbox and needs pointer events happy-dom lacks;
// a native <select> drives the same onValueChange contract.
vi.mock('@/components/ui/select', () => ({
  Select: ({
    value,
    onValueChange,
    children,
  }: {
    value: string;
    onValueChange: (value: string) => void;
    children: ReactNode;
  }) => (
    <select aria-label="linkTarget" value={value} onChange={(e) => onValueChange(e.target.value)}>
      <option value="" />
      {children}
    </select>
  ),
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectContent: ({ children }: { children: ReactNode }) => <>{children}</>,
  SelectItem: ({ value, children }: { value: string; children: ReactNode }) => (
    <option value={value}>{children}</option>
  ),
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

/** Edges the renderer received on its latest render. */
function rendererEdges(): Array<{ source: string; target: string }> {
  return (rendererProps.current?.['edges'] ?? []) as Array<{ source: string; target: string }>;
}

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

describe('PageRankExplorer under Activity', () => {
  const explorer = (mode: 'visible' | 'hidden') => (
    <Activity mode={mode}>
      <PageRankExplorer initialGraph={LINEAR} showExplanations={false} />
    </Activity>
  );

  it('keeps the finished convergence chart after a hide and a show', () => {
    const { rerender } = render(explorer('visible'));
    fireEvent.click(screen.getByRole('button', { name: /animate/i }));
    act(() => {
      vi.advanceTimersByTime(ANIMATION_DURATIONS.normal * 25);
    });
    expect(screen.getByText('Convergence')).toBeInTheDocument();

    act(() => {
      rerender(explorer('hidden'));
    });
    act(() => {
      rerender(explorer('visible'));
    });

    expect(screen.getByText('Convergence')).toBeInTheDocument();
  });

  it('ends an animation a hide cut off on the instant ranks when shown again', () => {
    const { rerender } = render(explorer('visible'));
    const instantMax = statValue('Max Rank:');
    fireEvent.click(screen.getByRole('button', { name: /animate/i }));
    act(() => {
      vi.advanceTimersByTime(ANIMATION_DURATIONS.normal * 2);
    });

    act(() => {
      rerender(explorer('hidden'));
    });
    act(() => {
      rerender(explorer('visible'));
    });

    expect(screen.getByRole('button', { name: /animate/i })).toBeInTheDocument();
    expect(statValue('Max Rank:')).toBe(instantMax);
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

describe('PageRankExplorer link editing', () => {
  const select = (id: string) => {
    const onInteraction = rendererProps.current?.['onInteraction'] as (i: {
      type: 'click';
      nodeId: string;
    }) => void;
    act(() => onInteraction({ type: 'click', nodeId: id }));
  };
  const edgeCount = () => rendererEdges().length;

  it('shows one picker and the outgoing list for a large graph, not one button per node', () => {
    render(<PageRankExplorer initialGraph={LINEAR} showExplanations={false} />);
    fireEvent.click(screen.getByRole('button', { name: /large \(100 nodes\)/i }));
    select('node-0');

    expect(screen.getAllByRole('combobox')).toHaveLength(1);
    expect(screen.queryAllByRole('button', { name: /^Link to/ })).toHaveLength(0);
    expect(screen.getByText('outgoingLinks')).toBeInTheDocument();
    expect(screen.getAllByRole('button').length).toBeLessThan(150);
  });

  it('adds a link through the picker and removes it with the row button', () => {
    render(<PageRankExplorer initialGraph={LINEAR} showExplanations={false} />);
    select('node-0');
    expect(edgeCount()).toBe(3);

    // A already links to B: B is not offered, D is.
    const picker = screen.getByRole('combobox');
    expect(within(picker).queryByRole('option', { name: 'B' })).toBeNull();
    fireEvent.change(picker, { target: { value: 'node-3' } });
    fireEvent.click(screen.getByRole('button', { name: 'addLink' }));
    expect(edgeCount()).toBe(4);

    const maxWithLink = statValue('Max Rank:');
    fireEvent.click(screen.getByRole('button', { name: /removeLink.*"label":"D"/ }));
    expect(edgeCount()).toBe(3);
    expect(statValue('Max Rank:')).not.toBe(maxWithLink);
    expect(screen.getByRole('button', { name: /removeLink.*"label":"B"/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /removeLink.*"label":"D"/ })).toBeNull();
  });

  it('ignores a picked target that stops being a candidate after a preset load', () => {
    render(<PageRankExplorer initialGraph={LINEAR} showExplanations={false} />);
    select('node-0');
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'node-3' } });
    // The web preset reuses ids and already links node-0 to node-3.
    fireEvent.click(screen.getByRole('button', { name: /web/i }));
    const before = edgeCount();
    const add = screen.getByRole('button', { name: 'addLink' });
    expect(add).toBeDisabled();
    fireEvent.click(add);
    expect(edgeCount()).toBe(before);
    expect(before).toBe(9);
  });

  it('shows the empty state for a node without outgoing links', () => {
    render(<PageRankExplorer initialGraph={LINEAR} showExplanations={false} />);
    select('node-3');
    expect(screen.getByText('noOutgoingLinks')).toBeInTheDocument();
  });
});

describe('PageRankExplorer presets', () => {
  const loadLarge = () => {
    fireEvent.click(screen.getByRole('button', { name: /large \(50 nodes\)/i }));
    return rendererEdges().map((e) => `${e.source}>${e.target}`);
  };

  it('builds large50 deterministically on every load', () => {
    render(<PageRankExplorer initialGraph={LINEAR} showExplanations={false} />);
    const first = loadLarge();
    fireEvent.click(screen.getByRole('button', { name: /linear/i }));
    expect(loadLarge()).toEqual(first);
    expect(first.length).toBeGreaterThan(50);
  });

  it('builds large50 identically in a fresh module instance', async () => {
    const { unmount } = render(<PageRankExplorer initialGraph={LINEAR} showExplanations={false} />);
    const first = loadLarge();
    unmount();

    vi.resetModules();
    const fresh = await import('./PageRankExplorer');
    render(<fresh.PageRankExplorer initialGraph={LINEAR} showExplanations={false} />);
    expect(loadLarge()).toEqual(first);
  });

  it('caps the damping slider below 1', () => {
    render(<PageRankExplorer initialGraph={LINEAR} showExplanations={false} />);
    expect(screen.getByRole('slider', { name: 'Damping Factor' })).toHaveAttribute(
      'aria-valuemax',
      '0.99',
    );
  });

  it('clamps an initial damping factor of 1 to 0.99', () => {
    render(
      <PageRankExplorer initialGraph={{ ...LINEAR, dampingFactor: 1 }} showExplanations={false} />,
    );
    expect(screen.getByText('0.99')).toBeInTheDocument();
  });
});

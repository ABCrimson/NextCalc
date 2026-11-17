/**
 * TransformerVisualizer: attention follows the user's tokens, the heatmap is a
 * valid ARIA grid (grid -> row -> gridcell) reachable by keyboard.
 */

import { act, fireEvent, render, screen } from '@testing-library/react';
import { axe } from 'jest-axe';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TransformerVisualizer } from './TransformerVisualizer';
import type { AttentionHead } from './types';

const rm = vi.hoisted(() => ({ v: false }));
vi.mock('motion/react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('motion/react')>()),
  useReducedMotion: () => rm.v,
}));

afterEach(() => {
  rm.v = false;
  vi.restoreAllMocks();
});

describe('TransformerVisualizer', () => {
  it('computes different attention for different tokens', () => {
    const seen: ReadonlyArray<AttentionHead>[] = [];
    const cb = (h: ReadonlyArray<AttentionHead>) => seen.push(h);
    render(
      <TransformerVisualizer
        initialConfig={{ sequenceLength: 4, tokens: ['a', 'b', 'c', 'd'] }}
        onAttentionComputed={cb}
      />,
    );
    render(
      <TransformerVisualizer
        initialConfig={{ sequenceLength: 4, tokens: ['w', 'x', 'y', 'z'] }}
        onAttentionComputed={cb}
      />,
    );
    const first = seen[0]?.[0]?.scores;
    const second = seen[seen.length - 1]?.[0]?.scores;
    expect(first).toBeDefined();
    expect(first).not.toEqual(second);
  });

  it('renders the heatmap as grid > row > gridcell with no axe violations', async () => {
    const { container } = render(
      <TransformerVisualizer initialConfig={{ sequenceLength: 4, tokens: ['a', 'b', 'c', 'd'] }} />,
    );
    const grid = screen.getByRole('grid', { name: 'Attention scores heatmap' });
    const cells = screen.getAllByRole('gridcell');
    expect(cells).toHaveLength(16);
    for (const cell of cells) expect(cell.parentElement?.getAttribute('role')).toBe('row');
    for (const row of screen.getAllByRole('row')) expect(row.parentElement).toBe(grid);
    expect(container.querySelector('table')).toBeNull();
    // Scoped to the heatmap: the configuration sliders are a separate surface.
    expect(await axe(grid)).toHaveNoViolations();
  });

  it('shows the flow for a focused cell and supports arrow-key navigation', () => {
    render(
      <TransformerVisualizer initialConfig={{ sequenceLength: 4, tokens: ['a', 'b', 'c', 'd'] }} />,
    );
    const cells = screen.getAllByRole('gridcell');
    expect(cells.filter((c) => c.tabIndex === 0)).toHaveLength(1);
    act(() => cells[0]?.focus());
    expect(screen.getByText(/Showing flows from/)).toBeTruthy();
    fireEvent.keyDown(cells[0] as HTMLElement, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(cells[1]);
    fireEvent.keyDown(cells[1] as HTMLElement, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(cells[5]);
    fireEvent.blur(cells[5] as HTMLElement);
    expect(screen.queryByText(/Showing flows from/)).toBeNull();
  });

  it('does not inject keyframes through a style element', () => {
    const { container } = render(<TransformerVisualizer />);
    expect(container.innerHTML).not.toContain('transformer-pulse');
  });

  it('does not run the animation frame loop under reduced motion', () => {
    rm.v = true;
    const raf = vi.spyOn(window, 'requestAnimationFrame');
    render(<TransformerVisualizer />);
    // motion schedules its own frames; the component's loop is the `tick` callback.
    const ticks = raf.mock.calls.filter(([cb]) => cb.name === 'tick');
    expect(ticks).toHaveLength(0);
  });

  it('keeps one observer across hover changes', () => {
    rm.v = false;
    const io = vi.spyOn(globalThis, 'IntersectionObserver');
    render(
      <TransformerVisualizer initialConfig={{ sequenceLength: 4, tokens: ['a', 'b', 'c', 'd'] }} />,
    );
    const cells = screen.getAllByRole('gridcell');
    for (const i of [0, 5, 10]) fireEvent.mouseEnter(cells[i] as HTMLElement);
    expect(io).toHaveBeenCalledTimes(1);
  });
});

/**
 * TransformerVisualizer: attention follows the user's tokens, the heatmap is a
 * valid ARIA grid (grid -> row -> gridcell) reachable by keyboard.
 */

import { act, fireEvent, screen } from '@testing-library/react';
import { axe } from 'jest-axe';
import type { ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import en from '@/messages/en.json';
import { renderWithIntl } from '@/test/renderWithIntl';
import { TransformerVisualizer } from './TransformerVisualizer';
import { transformerMessages } from './TransformerVisualizer.messages';
import { ANIMATION_DURATIONS, type AttentionHead } from './types';

// The component reads `algorithms.transformer`; the real provider renders the English strings.
vi.unmock('next-intl');

const messages = {
  ...en,
  algorithms: { ...en.algorithms, transformer: transformerMessages },
};
const render = (ui: ReactElement) => renderWithIntl(ui, { messages });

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

  it('Pause stops head cycling: the selected head stays put', () => {
    vi.useFakeTimers();
    try {
      render(
        <TransformerVisualizer
          animationSpeed="normal"
          initialConfig={{ numHeads: 4, sequenceLength: 4, tokens: ['a', 'b', 'c', 'd'] }}
        />,
      );
      const head = (n: number) =>
        screen.getByRole('button', { name: `Select attention head ${n}` });
      fireEvent.click(screen.getByRole('button', { name: 'Play animation' }));
      act(() => {
        vi.advanceTimersByTime(ANIMATION_DURATIONS.normal);
      });
      expect(head(2).getAttribute('aria-pressed')).toBe('true');

      fireEvent.click(screen.getByRole('button', { name: 'Pause animation' }));
      act(() => {
        vi.advanceTimersByTime(ANIMATION_DURATIONS.normal * 10);
      });
      expect(head(2).getAttribute('aria-pressed')).toBe('true');
    } finally {
      vi.useRealTimers();
    }
  });

  it('renders the sentence description with an ICU plural for the token count', () => {
    render(
      <TransformerVisualizer
        initialConfig={{ numHeads: 2, sequenceLength: 4, tokens: ['a', 'b', 'c', 'd'] }}
      />,
    );
    expect(screen.getByText(/The first 4 tokens will be used./)).toBeTruthy();
  });

  it('cycles from the head where Play started and stops back at it', () => {
    vi.useFakeTimers();
    try {
      render(
        <TransformerVisualizer
          initialConfig={{ numHeads: 3, sequenceLength: 4, tokens: ['a', 'b', 'c', 'd'] }}
        />,
      );
      fireEvent.click(screen.getByRole('button', { name: 'Select attention head 3' }));
      fireEvent.click(screen.getByRole('button', { name: 'Play animation' }));
      for (let tick = 0; tick < 3; tick++) {
        act(() => {
          vi.advanceTimersByTime(ANIMATION_DURATIONS.normal);
        });
      }
      expect(screen.getByRole('button', { name: 'Play animation' })).toBeTruthy();
      expect(
        screen
          .getByRole('button', { name: 'Select attention head 3' })
          .getAttribute('aria-pressed'),
      ).toBe('true');
    } finally {
      vi.useRealTimers();
    }
  });

  it('cycles through every head once and stops after wrapping to head 1', () => {
    vi.useFakeTimers();
    try {
      render(
        <TransformerVisualizer
          initialConfig={{ numHeads: 3, sequenceLength: 4, tokens: ['a', 'b', 'c', 'd'] }}
        />,
      );
      fireEvent.click(screen.getByRole('button', { name: 'Play animation' }));
      // One act per tick: each tick reads the head committed by the previous render.
      for (let tick = 0; tick < 3; tick++) {
        act(() => {
          vi.advanceTimersByTime(ANIMATION_DURATIONS.normal);
        });
      }
      expect(screen.getByRole('button', { name: 'Play animation' })).toBeTruthy();
      expect(
        screen
          .getByRole('button', { name: 'Select attention head 1' })
          .getAttribute('aria-pressed'),
      ).toBe('true');
    } finally {
      vi.useRealTimers();
    }
  });

  it('clamps the selected head when the head count shrinks so a cycle still ends', () => {
    vi.useFakeTimers();
    try {
      render(
        <TransformerVisualizer
          initialConfig={{ numHeads: 8, sequenceLength: 4, tokens: ['a', 'b', 'c', 'd'] }}
        />,
      );
      fireEvent.click(screen.getByRole('button', { name: 'Select attention head 8' }));
      fireEvent.keyDown(screen.getByRole('slider', { name: 'Number of attention heads' }), {
        key: 'Home',
      });
      fireEvent.click(screen.getByRole('button', { name: 'Play animation' }));
      for (let tick = 0; tick < 3; tick++) {
        act(() => {
          vi.advanceTimersByTime(ANIMATION_DURATIONS.normal);
        });
      }
      expect(screen.getByRole('button', { name: 'Play animation' })).toBeTruthy();
      expect(
        screen
          .getByRole('button', { name: 'Select attention head 1' })
          .getAttribute('aria-pressed'),
      ).toBe('true');
    } finally {
      vi.useRealTimers();
    }
  });
});

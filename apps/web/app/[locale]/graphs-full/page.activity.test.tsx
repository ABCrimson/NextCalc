import { act, fireEvent, render, screen } from '@testing-library/react';
import { Activity, createElement, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { queueFrames, trackListeners } from '@/test/activity-kit';

// The module's own test file mocks motion/react this way (page.test.tsx:7-28): any m.<tag> renders the plain
// element without motion props.
vi.mock('motion/react', () => {
  const motionProps = new Set(['initial', 'animate', 'exit', 'transition', 'variants', 'layout']);
  const tags = new Proxy(
    {},
    {
      get:
        (_target, tag: string) =>
        ({ children, ...props }: { children?: ReactNode; [key: string]: unknown }) =>
          createElement(
            tag,
            Object.fromEntries(Object.entries(props).filter(([k]) => !motionProps.has(k))),
            children,
          ),
    },
  );
  return {
    m: tags,
    motion: tags,
    AnimatePresence: ({ children }: { children?: ReactNode }) => children,
    useReducedMotion: () => true,
  };
});

import GraphAlgorithmsPage from './page';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('graphs-full page under Activity (E9 A2 row 1)', () => {
  it('releases what it started when hidden under Activity', () => {
    const frames = queueFrames();
    const listeners = trackListeners(document);
    // happy-dom has no 2D canvas; the particle loop returns before drawing and still queues its next frame.
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const page = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <GraphAlgorithmsPage />
      </Activity>
    );
    const { rerender } = render(page('visible'));

    // The node context menu adds its document listeners while it is open (page.tsx:743-758).
    fireEvent.contextMenu(screen.getByRole('button', { name: 'canvas.node:{"id":"A"}' }));
    expect(listeners.count('mousedown')).toBe(1);
    expect(listeners.count('keydown')).toBe(1);
    // One frame of the particle loop runs and queues the next one, as in the browser.
    act(() => {
      frames.step();
    });
    expect(frames.queued()).toBe(1);

    act(() => {
      rerender(page('hidden'));
    });

    expect(listeners.count('mousedown')).toBe(0);
    expect(listeners.count('keydown')).toBe(0);
    expect(frames.queued()).toBe(0);
  });

  it('closes the node context menu on hide, so it is not open on return', () => {
    queueFrames();
    const listeners = trackListeners(document);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const page = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <GraphAlgorithmsPage />
      </Activity>
    );
    const { rerender } = render(page('visible'));

    fireEvent.contextMenu(screen.getByRole('button', { name: 'canvas.node:{"id":"A"}' }));
    expect(screen.getByRole('menu')).toBeTruthy();

    act(() => {
      rerender(page('hidden'));
    });
    act(() => {
      rerender(page('visible'));
    });

    expect(screen.queryByRole('menu')).toBeNull();
    expect(listeners.count('mousedown')).toBe(0);
  });
});

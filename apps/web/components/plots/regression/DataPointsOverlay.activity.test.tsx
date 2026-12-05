/**
 * DataPointsOverlay under Activity: the overlay's ResizeObserver is released on hide and observes again once on
 * show, the points are still drawn after a return, and a drag the hide cut off does not move a point on return.
 */

import { act, fireEvent, render, screen } from '@testing-library/react';
import { Activity } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DataPointsOverlay, type OverlayPoint } from './DataPointsOverlay';

const VIEWPORT = { xMin: -10, xMax: 10, yMin: -10, yMax: 10 };
const POINTS: OverlayPoint[] = [
  { x: 1, y: 2, row: 0 },
  { x: -3, y: 4, row: 1 },
];

/** Every observer the overlay made, with whether it still observes a target. */
const observers: Array<{ live: boolean }> = [];

/** Fires its callback with a 600x400 content rect on observe (the setup.ts mock never fires), and records release. */
class RecordedResizeObserver {
  readonly #callback: ResizeObserverCallback;
  readonly #record = { live: false };

  constructor(callback: ResizeObserverCallback) {
    this.#callback = callback;
    observers.push(this.#record);
  }

  observe(target: Element) {
    this.#record.live = true;
    // Casts: the overlay reads only contentRect's width and height, and this stub is not a full ResizeObserver.
    this.#callback(
      [{ target, contentRect: { width: 600, height: 400 } } as unknown as ResizeObserverEntry],
      this as unknown as ResizeObserver,
    );
  }

  unobserve() {
    this.#record.live = false;
  }

  disconnect() {
    this.#record.live = false;
  }
}

const liveObservers = () => observers.filter((observer) => observer.live).length;

function overlay(
  mode: 'visible' | 'hidden',
  onPointMove: (row: number, x: number, y: number) => void,
) {
  return (
    <Activity mode={mode}>
      <DataPointsOverlay
        points={POINTS}
        viewport={VIEWPORT}
        label="Data & fitted curve"
        color="#0891b2"
        showResiduals={false}
        onPointMove={onPointMove}
        pointLabel={(x, y) => `Data point (${x}, ${y})`}
      />
    </Activity>
  );
}

describe('DataPointsOverlay under Activity', () => {
  beforeEach(() => {
    observers.length = 0;
    vi.stubGlobal('ResizeObserver', RecordedResizeObserver);
    // toMath() reads the live rect; match the observer's 600x400 (cast: a DOMRect literal without its class).
    vi.spyOn(SVGElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 600,
      height: 400,
      top: 0,
      left: 0,
      right: 600,
      bottom: 400,
      x: 0,
      y: 0,
      toJSON: () => {},
    } as DOMRect);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('releases its ResizeObserver on hide and observes again once on show, the points still drawn', () => {
    const onPointMove = vi.fn();
    const { rerender } = render(overlay('visible', onPointMove));
    expect(liveObservers()).toBe(1);
    expect(screen.getAllByRole('button')).toHaveLength(2);

    act(() => {
      rerender(overlay('hidden', onPointMove));
    });
    expect(liveObservers()).toBe(0);

    act(() => {
      rerender(overlay('visible', onPointMove));
    });
    expect(liveObservers()).toBe(1);
    expect(screen.getAllByRole('button')).toHaveLength(2);
  });

  it('drops a drag the hide cut off, so moving over the point after a return does not move it', () => {
    const onPointMove = vi.fn();
    const { rerender } = render(overlay('visible', onPointMove));
    const point = screen.getByRole('button', { name: 'Data point (1, 2)' });
    fireEvent.pointerDown(point, { clientX: 330, clientY: 160, pointerId: 1 });

    // The hide takes the pointer capture with it, so the pointerup lands elsewhere and never reaches the point.
    act(() => {
      rerender(overlay('hidden', onPointMove));
    });
    act(() => {
      rerender(overlay('visible', onPointMove));
    });

    fireEvent.pointerMove(screen.getByRole('button', { name: 'Data point (1, 2)' }), {
      clientX: 400,
      clientY: 100,
      pointerId: 1,
    });
    expect(onPointMove).not.toHaveBeenCalled();
  });
});

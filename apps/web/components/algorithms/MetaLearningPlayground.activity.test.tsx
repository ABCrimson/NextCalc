/**
 * MetaLearningPlayground under Activity: the canvas wrapper's ResizeObserver (and the sliders' own observers) and
 * the training interval are released on hide and acquired again once on show, and what the visitor set (the
 * selected task, the zoom, a hyperparameter, the outer steps taken, a running training) survives the return.
 */

import { act, fireEvent, render, screen } from '@testing-library/react';
import { Activity } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MetaLearningPlayground } from './MetaLearningPlayground';

// The shared mock keeps one component per tag, so a re-render does not remount the subtree under test.
vi.mock('motion/react', async () => (await import('@/test/mocks/motion')).motionMock);

/** Each observer records whether it still observes a target (Radix's useSize releases with unobserve). */
function recordObservers() {
  const records: Array<{ live: boolean }> = [];
  const Recorded = class extends ResizeObserver {
    private readonly record = { live: false };
    private readonly observed = new Set<Element>();
    constructor(...args: ConstructorParameters<typeof ResizeObserver>) {
      super(...args);
      records.push(this.record);
    }
    override observe(target: Element, options?: ResizeObserverOptions) {
      this.observed.add(target);
      this.record.live = true;
      super.observe(target, options);
    }
    override unobserve(target: Element) {
      this.observed.delete(target);
      if (this.observed.size === 0) this.record.live = false;
      super.unobserve(target);
    }
    override disconnect() {
      this.observed.clear();
      this.record.live = false;
      super.disconnect();
    }
  };
  vi.stubGlobal('ResizeObserver', Recorded);
  return () => records.filter((record) => record.live).length;
}

function playground(mode: 'visible' | 'hidden') {
  return (
    <Activity mode={mode}>
      <MetaLearningPlayground animationSpeed="fast" showExplanations={false} />
    </Activity>
  );
}

describe('MetaLearningPlayground under Activity', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // happy-dom has no 2D context; the drawing effect returns early without one.
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('releases its observers on hide and observes again once on show, keeping what the visitor set', () => {
    const liveObservers = recordObservers();
    const { rerender } = render(playground('visible'));

    fireEvent.click(screen.getByRole('button', { name: /^Task 1 / }));
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    fireEvent.keyDown(screen.getByRole('slider', { name: 'Inner Steps' }), { key: 'ArrowRight' });
    fireEvent.click(screen.getByRole('button', { name: /Single Outer Step/ }));
    const observing = liveObservers();
    expect(observing).toBeGreaterThan(0);

    act(() => {
      rerender(playground('hidden'));
    });
    expect(liveObservers()).toBe(0);

    act(() => {
      rerender(playground('visible'));
    });
    expect(liveObservers()).toBe(observing);
    expect(screen.getByText('125%')).toBeInTheDocument();
    expect(screen.getByRole('slider', { name: 'Inner Steps' })).toHaveAttribute(
      'aria-valuenow',
      '6',
    );
    expect(screen.getByText('Step 1/10')).toBeInTheDocument();
    expect(screen.getByText(/^Task 1 /, { selector: '.truncate' })).toBeInTheDocument();
  });

  it('stops training ticks while hidden and resumes them with one interval on show', () => {
    const { rerender } = render(playground('visible'));
    const idle = vi.getTimerCount();
    fireEvent.click(screen.getByRole('button', { name: /Start Training/ }));
    expect(vi.getTimerCount()).toBe(idle + 1);
    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(screen.getByText('Step 1/10')).toBeInTheDocument();

    act(() => {
      rerender(playground('hidden'));
    });
    expect(vi.getTimerCount()).toBe(idle);
    act(() => {
      vi.advanceTimersByTime(1000);
    });

    act(() => {
      rerender(playground('visible'));
    });
    expect(screen.getByText('Step 1/10')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Pause/ })).toBeInTheDocument();
    expect(vi.getTimerCount()).toBe(idle + 1);
    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(screen.getByText('Step 2/10')).toBeInTheDocument();
  });
});

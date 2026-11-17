/**
 * useInterval: one timer per delay, null pauses, the latest callback runs
 * without restarting the timer, unmount leaves nothing scheduled.
 */

import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useInterval } from './use-interval';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useInterval', () => {
  it('calls the callback once per interval', () => {
    const callback = vi.fn();
    renderHook(() => useInterval(callback, 100));
    expect(callback).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(350);
    });
    expect(callback).toHaveBeenCalledTimes(3);
  });

  it('a null delay installs no timer', () => {
    const callback = vi.fn();
    renderHook(() => useInterval(callback, null));
    expect(vi.getTimerCount()).toBe(0);
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(callback).not.toHaveBeenCalled();
  });

  it('switching the delay to null stops the timer, switching back resumes it', () => {
    const callback = vi.fn();
    const { rerender } = renderHook(({ delay }) => useInterval(callback, delay), {
      initialProps: { delay: 100 as number | null },
    });
    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(callback).toHaveBeenCalledTimes(1);

    rerender({ delay: null });
    expect(vi.getTimerCount()).toBe(0);
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(callback).toHaveBeenCalledTimes(1);

    rerender({ delay: 100 });
    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(callback).toHaveBeenCalledTimes(2);
  });

  it('a changed delay replaces the timer instead of adding a second one', () => {
    const callback = vi.fn();
    const { rerender } = renderHook(({ delay }) => useInterval(callback, delay), {
      initialProps: { delay: 100 },
    });
    rerender({ delay: 250 });
    expect(vi.getTimerCount()).toBe(1);
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(callback).toHaveBeenCalledTimes(2);
  });

  it('unmount leaves no timers', () => {
    const { unmount } = renderHook(() => useInterval(() => {}, 100));
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('runs the newest callback without restarting the timer', () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = renderHook(({ cb }) => useInterval(cb, 100), {
      initialProps: { cb: first },
    });
    act(() => {
      vi.advanceTimersByTime(50);
    });
    rerender({ cb: second });
    // 50 ms into the interval: a restarted timer would fire at 150, the kept one at 100.
    act(() => {
      vi.advanceTimersByTime(50);
    });
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(1);
  });
});

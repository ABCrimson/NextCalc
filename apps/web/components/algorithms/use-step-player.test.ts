/**
 * useStepPlayer: one interval while playing, one step per tick, auto-stop at
 * the last step, and no timer left behind on pause or unmount.
 */

import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useStepPlayer } from './use-step-player';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useStepPlayer', () => {
  it('advances one step per interval while playing', () => {
    const { result } = renderHook(() => useStepPlayer({ total: 10, intervalMs: 100 }));
    act(() => result.current.play());
    expect(result.current.isPlaying).toBe(true);

    act(() => vi.advanceTimersByTime(100));
    expect(result.current.step).toBe(1);
    act(() => vi.advanceTimersByTime(300));
    expect(result.current.step).toBe(4);
  });

  it('stops at total - 1 with isPlaying false and clears its timer', () => {
    const { result } = renderHook(() => useStepPlayer({ total: 4, intervalMs: 50 }));
    act(() => result.current.play());
    act(() => vi.advanceTimersByTime(1000));

    expect(result.current.step).toBe(3);
    expect(result.current.isPlaying).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('stops ticking on pause', () => {
    const { result } = renderHook(() => useStepPlayer({ total: 10, intervalMs: 100 }));
    act(() => result.current.play());
    act(() => vi.advanceTimersByTime(200));
    act(() => result.current.pause());
    act(() => vi.advanceTimersByTime(1000));

    expect(result.current.step).toBe(2);
    expect(result.current.isPlaying).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('clears the interval on unmount', () => {
    const { result, unmount } = renderHook(() => useStepPlayer({ total: 10, intervalMs: 100 }));
    act(() => result.current.play());
    expect(vi.getTimerCount()).toBe(1);

    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('keeps one step per interval after toggling play twice', () => {
    const { result } = renderHook(() => useStepPlayer({ total: 20, intervalMs: 100 }));
    act(() => result.current.toggle());
    act(() => result.current.toggle());
    act(() => result.current.toggle());
    expect(result.current.isPlaying).toBe(true);
    expect(vi.getTimerCount()).toBe(1);

    act(() => vi.advanceTimersByTime(500));
    expect(result.current.step).toBe(5);
  });

  it('restarts the interval when intervalMs changes', () => {
    const { result, rerender } = renderHook(
      ({ intervalMs }) => useStepPlayer({ total: 20, intervalMs }),
      { initialProps: { intervalMs: 100 } },
    );
    act(() => result.current.play());
    act(() => vi.advanceTimersByTime(200));
    rerender({ intervalMs: 500 });
    expect(vi.getTimerCount()).toBe(1);

    act(() => vi.advanceTimersByTime(499));
    expect(result.current.step).toBe(2);
    act(() => vi.advanceTimersByTime(1));
    expect(result.current.step).toBe(3);
  });

  it('rewinds to the first step when play is pressed at the end', () => {
    const { result } = renderHook(() => useStepPlayer({ total: 3, intervalMs: 100 }));
    act(() => result.current.seek(2));
    act(() => result.current.play());

    expect(result.current.step).toBe(0);
    expect(result.current.isPlaying).toBe(true);
  });

  it('clamps stepping and seeking to the valid range', () => {
    const { result, rerender } = renderHook(
      ({ total }) => useStepPlayer({ total, intervalMs: 100 }),
      {
        initialProps: { total: 5 },
      },
    );
    act(() => result.current.stepBack());
    expect(result.current.step).toBe(0);
    act(() => result.current.seek(99));
    expect(result.current.step).toBe(4);
    act(() => result.current.stepForward());
    expect(result.current.step).toBe(4);

    rerender({ total: 3 });
    expect(result.current.step).toBe(2);

    act(() => result.current.reset());
    expect(result.current.step).toBe(0);
    expect(result.current.isPlaying).toBe(false);
  });
});

import { useEffect, useEffectEvent } from 'react';

/**
 * Calls `callback` every `delayMs` milliseconds while the component is mounted and visible.
 *
 * The interval effect depends on `delayMs` alone, so it is installed once per delay. It is
 * cleared when the delay changes, when Activity hides the component (preserving-ui-state.md,
 * "Effect and media cleanup": cleanups run on hide) and on unmount. On show the effect runs
 * again and starts a fresh interval, so a hidden page gets no ticks and its callers' state
 * (playing, step) resumes ticking on return. `null` pauses it. The callback runs through
 * `useEffectEvent`, so every tick sees the state of the latest render without restarting the timer.
 */
export function useInterval(callback: () => void, delayMs: number | null): void {
  const onTick = useEffectEvent(callback);

  useEffect(() => {
    if (delayMs === null) return;
    const id = setInterval(onTick, delayMs);
    return () => clearInterval(id);
  }, [delayMs]);
}

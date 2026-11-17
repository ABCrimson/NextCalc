import { useEffect, useEffectEvent } from 'react';

/**
 * Calls `callback` every `delayMs` milliseconds while mounted.
 *
 * The interval effect depends on `delayMs` alone, so it is installed once per
 * delay and cleared when the delay changes or the component unmounts. `null`
 * pauses it. The callback runs through `useEffectEvent`, so every tick sees the
 * state of the latest render without restarting the timer.
 */
export function useInterval(callback: () => void, delayMs: number | null): void {
  const onTick = useEffectEvent(callback);

  useEffect(() => {
    if (delayMs === null) return;
    const id = setInterval(onTick, delayMs);
    return () => clearInterval(id);
  }, [delayMs]);
}

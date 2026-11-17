import { useEffect, useEffectEvent, useRef, useState } from 'react';

export interface StepPlayerOptions {
  /** Number of steps; the player moves over `0 … total - 1`. */
  total: number;
  /** Milliseconds between automatic steps while playing. */
  intervalMs: number;
}

export interface StepPlayer {
  /** Current step, always within `0 … max(total - 1, 0)`. */
  step: number;
  isPlaying: boolean;
  /** Starts playback; at the last step it rewinds to the first one before playing. */
  play: () => void;
  pause: () => void;
  toggle: () => void;
  stepForward: () => void;
  stepBack: () => void;
  /** Pauses and returns to the first step. */
  reset: () => void;
  /** Jumps to step `n`, clamped to the valid range. */
  seek: (n: number) => void;
}

/**
 * Step-through playback for an algorithm visualizer.
 *
 * One `setInterval` runs while playing, owned by an effect keyed on
 * `isPlaying` and `intervalMs`: pausing, changing the interval or unmounting
 * clears it. The tick advances one step and stops playback itself once the
 * last step is reached, so no state updater carries a side effect.
 */
export function useStepPlayer({ total, intervalMs }: StepPlayerOptions): StepPlayer {
  const last = Math.max(total - 1, 0);
  const [rawStep, setRawStep] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  // Mirrors the stored step for callbacks that run before React re-renders,
  // such as several ticks inside one batch; written only by the setters below.
  const stepRef = useRef(0);
  // A shorter run (new preset or options) clamps the stored step on read.
  const step = Math.min(rawStep, last);

  const clamp = (n: number) => Math.min(Math.max(Math.trunc(n), 0), last);
  const goTo = (n: number) => {
    stepRef.current = n;
    setRawStep(n);
  };

  const onTick = useEffectEvent(() => {
    const next = clamp(stepRef.current + 1);
    goTo(next);
    if (next >= last) setIsPlaying(false);
  });

  useEffect(() => {
    if (!isPlaying) return;
    const id = setInterval(onTick, intervalMs);
    return () => clearInterval(id);
  }, [isPlaying, intervalMs]);

  const play = () => {
    if (last === 0) return;
    if (clamp(stepRef.current) >= last) goTo(0);
    setIsPlaying(true);
  };
  const pause = () => setIsPlaying(false);

  return {
    step,
    isPlaying,
    play,
    pause,
    toggle: () => (isPlaying ? pause() : play()),
    stepForward: () => goTo(clamp(clamp(stepRef.current) + 1)),
    stepBack: () => goTo(clamp(clamp(stepRef.current) - 1)),
    reset: () => {
      setIsPlaying(false);
      goTo(0);
    },
    seek: (n: number) => goTo(clamp(n)),
  };
}

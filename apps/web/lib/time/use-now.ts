'use client';
/**
 * The browser's clock as an external store: `null` on the server and during
 * hydration, then the current time, ticking once a minute while anything
 * subscribes. One timer for the whole page. getSnapshot returns the stored
 * Date object unchanged between ticks (a new Date on every call never
 * settles). When the last subscriber leaves, the timer stops and the stored
 * time stays, so a page that Activity shows again renders that time, never
 * the absolute date. The first subscriber after a pause refreshes the stored
 * time, and React's snapshot check after subscribing (on mount, and when
 * Activity reconnects the effects) re-renders with it.
 */
import { useSyncExternalStore } from 'react';

/** How often the shared timer refreshes the stored time, in milliseconds. */
export const NOW_TICK_MS = 60_000;

const listeners = new Set<() => void>();
let current: Date | null = null;
let timer: ReturnType<typeof setInterval> | undefined;

function tick(): void {
  current = new Date();
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  if (listeners.size === 0) {
    current = new Date();
    timer = setInterval(tick, NOW_TICK_MS);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      clearInterval(timer);
      timer = undefined;
    }
  };
}

function getSnapshot(): Date | null {
  return current;
}

function getServerSnapshot(): null {
  return null;
}

/** The browser's current time, or `null` before the first subscription (server, hydration). */
export function useNow(): Date | null {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

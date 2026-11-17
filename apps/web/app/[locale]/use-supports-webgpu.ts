import { useSyncExternalStore } from 'react';

const subscribeNoop = () => () => {};

/**
 * WebGPU availability for rendering: false on the server and during hydration, so the
 * hydration render matches the server HTML, then the browser's value on the next render.
 * Code outside render (device acquisition in effects and callbacks) reads `navigator`
 * directly.
 */
export function useSupportsWebGPU(): boolean {
  return useSyncExternalStore(
    subscribeNoop,
    () => 'gpu' in navigator,
    () => false,
  );
}

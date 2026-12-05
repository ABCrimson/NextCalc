import { useLayoutEffect, useState } from 'react';

/**
 * A `key` for an `AnimatePresence` whose child a hide closes: each time Activity hides the page, the key changes.
 *
 * With Cache Components on, a client navigation hides a page under React Activity and keeps its state.
 * preserving-ui-state.md, "Expandable UI", closes transient UI in a `useLayoutEffect` cleanup, which runs on hide.
 * Motion starts an exit animation from a layout effect (`visualElement.updateFeatures()`, framer-motion 15.0.1
 * dist/es/motion/utils/use-visual-element.mjs:103-112), and a hidden Activity runs none, so an `AnimatePresence`
 * keeps the closed child mounted through the hidden render and plays its exit when the page is shown again. This
 * hook's own `useLayoutEffect` cleanup bumps the key on the same hide, so the keyed `AnimatePresence` remounts in
 * the hidden render and the closed child is gone, not fading out, on show. The component still resets its gate
 * state in its own cleanup, a layout-effect or a passive one (both run on the same hide, ahead of the hidden
 * render); the key only drops the exit.
 */
export function useHidePresenceKey(): number {
  const [key, setKey] = useState(0);
  useLayoutEffect(() => () => setKey((n) => n + 1), []);
  return key;
}

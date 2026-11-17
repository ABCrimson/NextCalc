'use client';

/**
 * Motion Provider
 *
 * Wraps the application in Motion's LazyMotion provider so that components can
 * use the lightweight `m` component instead of `motion`.
 *
 * The `motion` component bundles all animation features. The `m` component
 * loads only what's needed at render time and defers the rest to the
 * LazyMotion provider, enabling code-splitting of the animation runtime.
 *
 * - `domAnimation` includes: animate, exit, variants, transition, whileHover,
 *   whileTap, whileFocus, whileInView.
 * - `domMax` adds: drag, pan and layout animations.
 *
 * We use `domAnimation` since the app primarily uses animate/exit/variants.
 * `LazyMotion` runs in `strict` mode, so in development rendering the full
 * `motion` component throws (Motion skips the check in production builds);
 * every component uses `m`. A component that needs drag or layout animations
 * wraps itself in a nested `LazyMotion` with `domMax` and still uses `m`.
 *
 * `MotionConfig reducedMotion="user"` makes every motion component honour the
 * OS `prefers-reduced-motion` setting: transform and layout animations are
 * skipped, while opacity and colour still fade. Components that animate other
 * values (such as an SVG stroke) read `useReducedMotionConfig()` themselves.
 *
 * @see https://motion.dev/docs/react-lazy-motion
 * @see https://motion.dev/docs/react-motion-config#reducedmotion
 */

import { domAnimation, LazyMotion, MotionConfig } from 'motion/react';
import type { ReactNode } from 'react';

export function MotionProvider({ children }: { children: ReactNode }) {
  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </LazyMotion>
  );
}

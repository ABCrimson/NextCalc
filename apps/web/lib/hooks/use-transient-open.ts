import { useLayoutEffect, useState } from 'react';

/** The open-state props a Radix overlay root takes (DropdownMenu, Select, Tooltip, Dialog). */
export type OpenStateProps = {
  open?: boolean | undefined;
  defaultOpen?: boolean | undefined;
  onOpenChange?: ((open: boolean) => void) | undefined;
};

/**
 * The open state of a shared overlay wrapper (components/ui), closed when Activity hides the page.
 *
 * With Cache Components on, a client navigation hides a page under React Activity and keeps its state, so an
 * overlay the visitor left open comes back open. preserving-ui-state.md, "Expandable UI", resets such transient
 * UI in a `useLayoutEffect` cleanup, which runs when Activity hides the component and when it unmounts.
 *
 * - Uncontrolled (no `open`): the wrapper holds the state, starting from `defaultOpen`, forwards every change to
 *   `onOpenChange`, and the cleanup closes it. The cleanup sets the state only and calls no `onOpenChange`.
 *   Under React StrictMode in development (reactStrictMode in next.config.ts) the simulated
 *   unmount runs this cleanup once after mount, so a `defaultOpen` root shows closed in
 *   development.
 * - Controlled (`open` given; Radix also reads `open !== undefined` as controlled): `open` and `onOpenChange` pass
 *   through unchanged and the hide resets nothing, because the caller owns the state and its reset.
 *
 * Returns the `open` and `onOpenChange` to hand to the Radix root.
 */
export function useTransientOpen({ open, defaultOpen, onOpenChange }: OpenStateProps): {
  open: boolean | undefined;
  onOpenChange: ((open: boolean) => void) | undefined;
} {
  const [ownOpen, setOwnOpen] = useState(defaultOpen ?? false);
  useLayoutEffect(() => () => setOwnOpen(false), []);
  if (open !== undefined) return { open, onOpenChange };
  return {
    open: ownOpen,
    onOpenChange: (next) => {
      setOwnOpen(next);
      onOpenChange?.(next);
    },
  };
}

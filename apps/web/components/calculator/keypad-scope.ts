import { createContext, type RefObject } from 'react';

/**
 * The element the keypad's document key handlers are confined to; null (the default) means
 * no scope: act as today.
 */
export const KeypadScopeContext = createContext<RefObject<HTMLElement | null> | null>(null);

/**
 * True when a scope is provided and the event target is not inside its element (an unattached
 * ref counts as outside).
 */
export function isOutsideKeypadScope(
  scope: RefObject<HTMLElement | null> | null,
  target: EventTarget | null,
): boolean {
  if (scope === null) return false;
  return !(target instanceof Node && scope.current?.contains(target) === true);
}

'use client';

/**
 * The home Keypad disclosure (ruling 92). Closed above 40rem and open below on a first visit; a user's toggle is
 * stored and wins on later visits. The calculator mounts only while open. The <details> is the keypad's key scope
 * (ruling 106): the keypad's document-level key handlers act only on keys typed inside it.
 */
import {
  type ReactElement,
  type ReactNode,
  type ToggleEvent,
  useEffect,
  useRef,
  useState,
} from 'react';
import { KeypadScopeContext } from '@/components/calculator/keypad-scope';

export const KEYPAD_OPEN_STORAGE_KEY = 'nextcalc-keypad-open';
/** Open by default below 40rem (ruling 92; a viewport query, judgment call I8 and hazard H11). */
export const KEYPAD_NARROW_QUERY = '(width < 40rem)';

export interface KeypadDisclosureProps {
  /** The server-translated `home.keypad.summary`. */
  readonly summary: string;
  /** The HomeCalculator island; mounted only while open. */
  readonly children: ReactNode;
}

function readStoredOpen(): boolean | null {
  try {
    const stored = localStorage.getItem(KEYPAD_OPEN_STORAGE_KEY);
    return stored === null ? null : stored === 'true';
  } catch {
    return null; // storage blocked: fall back to the viewport default
  }
}

export function KeypadDisclosure({ summary, children }: KeypadDisclosureProps): ReactElement {
  const detailsRef = useRef<HTMLDetailsElement>(null);
  // Closed on the server and in the first client render, so hydration matches; the effect applies the rule.
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setOpen(readStoredOpen() ?? window.matchMedia(KEYPAD_NARROW_QUERY).matches);
  }, []);

  // The browser fires `toggle` for user clicks and for React setting `open`; only a change the state has not seen
  // yet is the user's, and only that is stored.
  const onToggle = (event: ToggleEvent<HTMLDetailsElement>) => {
    const next = event.currentTarget.open;
    if (next === open) return;
    try {
      localStorage.setItem(KEYPAD_OPEN_STORAGE_KEY, String(next));
    } catch {
      // storage blocked: the choice lasts for this page view only
    }
    setOpen(next);
  };

  // overflow-x-clip: below about 400 px the calculator's two quick-action links (calculator.tsx,
  // not edited here, ruling 92) are wider than the column; the home wrapper's overflow-hidden used
  // to clip them, and it is gone (ruling 91), so a wrapper around the keypad alone clips them on the
  // x axis, never the summary, whose focus ring is never clipped (spec 4.5). `clip` makes no scroll
  // container, so the y axis and the keypad's portalled overlays are untouched.
  return (
    <details
      ref={detailsRef}
      id="keypad-disclosure"
      data-testid="keypad-disclosure"
      open={open}
      onToggle={onToggle}
      className="border-t border-border pt-4 mb-12"
    >
      <summary className="cursor-pointer rounded-sm font-semibold text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
        {summary}
      </summary>
      <KeypadScopeContext value={detailsRef}>
        {open ? <div className="overflow-x-clip">{children}</div> : null}
      </KeypadScopeContext>
    </details>
  );
}

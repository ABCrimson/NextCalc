'use client';

/**
 * ShortcutsModal — Keyboard Shortcuts Reference Dialog
 *
 * Opens on `?` or `Shift+/` key press, or via the floating `?` trigger button, which shows
 * from the lg breakpoint up (below it the button would sit over keypad keys). Where a keypad
 * key scope is provided (the home Keypad disclosure, ruling 106), the key opens it only when
 * typed inside that scope.
 * Shows all keyboard shortcuts organized by category.
 * Includes a first-visit onboarding tooltip above the button, shown from the xl breakpoint up
 * (between lg and xl it would cover keypad keys), that auto-dismisses after 6 seconds.
 *
 * Accessibility:
 *  - Dialog role with aria-labelledby / aria-describedby wired through Radix Dialog
 *  - Key caps render as native <kbd> elements; key names stay literal, descriptions come from calc.shortcuts.*
 *  - Focus is trapped inside the dialog while open (Radix built-in)
 *  - Escape closes the dialog (Radix built-in)
 *  - Onboarding tooltip is aria-live="polite" so screen readers surface it without interruption
 *  - Respects prefers-reduced-motion: the app-wide MotionConfig reducedMotion="user" makes the
 *    button's hover and tap transforms instant instead of animated, and the tooltip reads
 *    useReducedMotion (motion/react) to fade without moving
 *
 * Keyboard shortcuts handled here:
 *  - `?` or `Shift+/`  — open the dialog
 *  - `Escape`          — close the dialog (Radix built-in)
 */

import { Keyboard, X } from 'lucide-react';
import { AnimatePresence, m, useReducedMotion } from 'motion/react';
import { type Messages, useTranslations } from 'next-intl';
import { use, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import { useHidePresenceKey } from '@/lib/hooks/use-hide-presence-key';
import { cn } from '@/lib/utils';
import { isOutsideKeypadScope, KeypadScopeContext } from './keypad-scope';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** A message key under `calc.shortcuts`. */
type ShortcutMessageKey = keyof Messages['calc']['shortcuts'];

/** A single shortcut entry within a category. */
interface ShortcutEntry {
  /** Message key (under `calc.shortcuts`) of the description of what the shortcut does. */
  readonly id: ShortcutMessageKey;
  /**
   * Key combination parts shown in the UI.
   * Each string becomes its own <kbd> element.
   * e.g. ['Shift', '/'] renders two separated kbd tags.
   */
  readonly keys: readonly string[];
}

/** A logical grouping of related shortcuts. */
interface ShortcutCategory {
  readonly id: string;
  /** Message key (under `calc.shortcuts`) of the category heading. */
  readonly titleKey: ShortcutMessageKey;
  readonly shortcuts: readonly ShortcutEntry[];
}

// ---------------------------------------------------------------------------
// Shortcut definitions
// ---------------------------------------------------------------------------

const SHORTCUT_CATEGORIES: readonly ShortcutCategory[] = [
  {
    id: 'calculator',
    titleKey: 'categoryCalculator',
    shortcuts: [
      { id: 'calcDigits', keys: ['0–9', '+', '-', '*', '/'] },
      { id: 'calcEvaluate', keys: ['Enter'] },
      { id: 'calcClear', keys: ['Esc'] },
      { id: 'calcBackspace', keys: ['Backspace'] },
      { id: 'calcOpenParen', keys: ['('] },
      { id: 'calcCloseParen', keys: [')'] },
      { id: 'calcPower', keys: ['^'] },
      { id: 'calcDecimal', keys: ['.'] },
    ],
  },
  {
    id: 'navigation',
    titleKey: 'categoryNavigation',
    shortcuts: [
      { id: 'navTab', keys: ['Tab'] },
      { id: 'navShiftTab', keys: ['Shift', 'Tab'] },
      { id: 'navSpace', keys: ['Space'] },
      { id: 'navEnter', keys: ['Enter'] },
      { id: 'navEscape', keys: ['Esc'] },
    ],
  },
  {
    id: 'general',
    titleKey: 'categoryGeneral',
    shortcuts: [
      { id: 'genOpen', keys: ['?'] },
      { id: 'genOpenAlt', keys: ['Shift', '/'] },
      { id: 'genPlot', keys: ['Alt', 'P'] },
      { id: 'genSymbolic', keys: ['Alt', 'S'] },
      { id: 'genMatrix', keys: ['Alt', 'M'] },
      { id: 'genSolver', keys: ['Alt', 'E'] },
    ],
  },
] as const satisfies readonly ShortcutCategory[];

// ---------------------------------------------------------------------------
// Local-storage key for first-visit detection
// ---------------------------------------------------------------------------

const ONBOARDING_SEEN_KEY = 'nextcalc:shortcuts-hint-seen';

// Placeholder substituted into a message that embeds a key cap, so the translated
// word order decides where the <kbd> element lands.
const KEY_TOKEN = '␞';

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

interface KbdProps {
  children: string;
}

/** Renders a single key as a styled <kbd> element. */
function Kbd({ children }: KbdProps) {
  return (
    <kbd
      className={cn(
        'inline-flex items-center justify-center',
        'min-w-[1.75rem] h-7 px-1.5',
        'rounded-md border border-border',
        'bg-muted text-muted-foreground',
        'font-mono text-xs font-medium',
        'select-none',
      )}
    >
      {children}
    </kbd>
  );
}

interface MessageWithKeyProps {
  /** A translated message in which {@link KEY_TOKEN} marks where the key cap goes. */
  message: string;
  /** The literal key shown on the cap. */
  keyLabel: string;
  /** Classes of an inline cap; the standard {@link Kbd} is used when omitted. */
  keyClassName?: string;
}

/** Renders a message with one key cap embedded at the position the translation chose. */
function MessageWithKey({ message, keyLabel, keyClassName }: MessageWithKeyProps) {
  const [before = '', after = ''] = message.split(KEY_TOKEN);
  return (
    <>
      {before}
      {keyClassName ? <kbd className={keyClassName}>{keyLabel}</kbd> : <Kbd>{keyLabel}</Kbd>}
      {after}
    </>
  );
}

interface ShortcutRowProps {
  entry: ShortcutEntry;
}

/** A single row: label on the left, key badges on the right. */
function ShortcutRow({ entry }: ShortcutRowProps) {
  const t = useTranslations('calc.shortcuts');

  return (
    <li className="flex items-center justify-between gap-4 py-2.5 border-b border-border/40 last:border-b-0">
      <span className="text-sm text-foreground">{t(entry.id)}</span>
      <span className="flex items-center gap-1 shrink-0">
        {entry.keys.map((key, i) => (
          <span key={key} className="flex items-center gap-1">
            {i > 0 && (
              <span
                className="text-muted-foreground text-xs font-mono select-none"
                aria-hidden="true"
              >
                +
              </span>
            )}
            <Kbd>{key}</Kbd>
          </span>
        ))}
      </span>
    </li>
  );
}

interface CategorySectionProps {
  category: ShortcutCategory;
}

/** Renders one category heading followed by its shortcut rows. */
function CategorySection({ category }: CategorySectionProps) {
  const t = useTranslations('calc.shortcuts');

  return (
    <section aria-labelledby={`shortcut-cat-${category.id}`} className="mb-6 last:mb-0">
      <h3
        id={`shortcut-cat-${category.id}`}
        className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-2 px-1"
      >
        {t(category.titleKey)}
      </h3>
      <ul className="rounded-xl border border-border/60 bg-muted/30 px-4 divide-y-0">
        {category.shortcuts.map((entry) => (
          <ShortcutRow key={entry.id} entry={entry} />
        ))}
      </ul>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Onboarding tooltip
// ---------------------------------------------------------------------------

interface OnboardingTooltipProps {
  visible: boolean;
  onDismiss: () => void;
}

function OnboardingTooltip({ visible, onDismiss }: OnboardingTooltipProps) {
  const t = useTranslations('calc.shortcuts');
  const prefersReduced = useReducedMotion();
  // The hide that closes the tip (ShortcutsModal's cleanup) remounts this AnimatePresence, so the tip does not
  // fade out on show.
  const presenceKey = useHidePresenceKey();

  return (
    <AnimatePresence key={presenceKey}>
      {visible && (
        <m.div
          role="status"
          aria-live="polite"
          aria-label={t('tipLabel')}
          initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.95 }}
          animate={prefersReduced ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
          exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.95 }}
          transition={{ duration: prefersReduced ? 0.15 : 0.3, ease: [0.4, 0, 0.2, 1] }}
          className={cn(
            // Hidden below xl: between lg and xl it would cover keypad keys (ruling 85)
            'absolute bottom-full mb-2 right-0 max-xl:hidden',
            'z-50 pointer-events-none',
            // Sized to its text and capped at 16rem; longer copy (ja) wraps to a second line
            'w-max max-w-[16rem]',
          )}
        >
          <div
            className={cn(
              'relative flex items-center gap-2',
              'rounded-xl border border-border/60',
              'bg-popover',
              'px-3 py-2 shadow-overlay',
              'text-sm text-popover-foreground',
            )}
          >
            <Keyboard className="size-3.5 text-primary shrink-0" aria-hidden="true" />
            <span>
              <MessageWithKey
                message={t('tipText', { key: KEY_TOKEN })}
                keyClassName="inline-flex items-center px-1.5 h-5 rounded border border-border bg-muted text-xs font-mono font-medium mx-0.5"
                keyLabel="?"
              />
            </span>
            {/* Tooltip caret */}
            <span
              aria-hidden="true"
              className="absolute top-full right-3.5 -mt-px"
              style={{
                width: 0,
                height: 0,
                borderLeft: '6px solid transparent',
                borderRight: '6px solid transparent',
                borderTop: '6px solid var(--color-border)',
              }}
            />
          </div>

          {/* Dismiss button — pointer-events re-enabled on just this element */}
          <button
            type="button"
            onClick={onDismiss}
            aria-label={t('dismissTip')}
            className={cn(
              'absolute -top-2 -right-2',
              'pointer-events-auto',
              'flex items-center justify-center size-5',
              'rounded-full border border-border bg-background',
              'text-muted-foreground hover:text-foreground',
              'transition-colors duration-150',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
            )}
          >
            <X className="size-3" aria-hidden="true" />
          </button>
        </m.div>
      )}
    </AnimatePresence>
  );
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export interface ShortcutsModalProps {
  /**
   * When true, the component also registers a global keydown listener
   * for `?` / `Shift+/` to open the dialog.  Pass false if a parent
   * component already handles this.  Defaults to true.
   */
  registerGlobalHotkey?: boolean;
}

export function ShortcutsModal({ registerGlobalHotkey = true }: ShortcutsModalProps) {
  const t = useTranslations('calc.shortcuts');
  const [isOpen, setIsOpen] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);
  // The dialog and the tip belong to the visit that opened them: hiding the page (Activity) closes
  // both (preserving-ui-state.md, "Dialog and initialization logic").
  useLayoutEffect(
    () => () => {
      setIsOpen(false);
      setShowOnboarding(false);
    },
    [],
  );

  // Track whether the auto-dismiss timer has fired to avoid calling setState
  // after unmount.
  const onboardingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // -----------------------------------------------------------------------
  // First-visit onboarding logic
  // -----------------------------------------------------------------------
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const alreadySeen = window.localStorage.getItem(ONBOARDING_SEEN_KEY);
    if (!alreadySeen) {
      // Small delay so the page has settled before the tip appears.
      const showTimer = setTimeout(() => setShowOnboarding(true), 1500);

      // Auto-dismiss after 6 seconds.
      onboardingTimerRef.current = setTimeout(() => {
        setShowOnboarding(false);
        window.localStorage.setItem(ONBOARDING_SEEN_KEY, '1');
      }, 7500);

      return () => {
        clearTimeout(showTimer);
        if (onboardingTimerRef.current !== null) {
          clearTimeout(onboardingTimerRef.current);
        }
      };
    }
    return undefined;
  }, []);

  const dismissOnboarding = useCallback(() => {
    setShowOnboarding(false);
    if (onboardingTimerRef.current !== null) {
      clearTimeout(onboardingTimerRef.current);
    }
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(ONBOARDING_SEEN_KEY, '1');
    }
  }, []);

  // -----------------------------------------------------------------------
  // Global hotkey: `?` or `Shift+/`
  // -----------------------------------------------------------------------
  const scope = use(KeypadScopeContext);
  const handleGlobalKeydown = useCallback(
    (event: KeyboardEvent) => {
      if (isOutsideKeypadScope(scope, event.target)) return;
      // Ignore when focus is inside a text input so we don't hijack typing.
      if (
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLTextAreaElement ||
        (event.target instanceof HTMLElement && event.target.isContentEditable)
      ) {
        return;
      }

      // `?` is Shift+/ on most layouts — handle both forms.
      const isQuestionMark = event.key === '?' || (event.key === '/' && event.shiftKey);

      if (isQuestionMark) {
        event.preventDefault();
        setIsOpen((prev) => !prev);
        // Hide onboarding once the user has interacted with the shortcut.
        dismissOnboarding();
      }
    },
    [dismissOnboarding, scope],
  );

  useEffect(() => {
    if (!registerGlobalHotkey) return;
    if (typeof document === 'undefined') return;

    document.addEventListener('keydown', handleGlobalKeydown);
    return () => document.removeEventListener('keydown', handleGlobalKeydown);
  }, [registerGlobalHotkey, handleGlobalKeydown]);

  // -----------------------------------------------------------------------
  // Open handler (also dismisses onboarding)
  // -----------------------------------------------------------------------
  const openModal = useCallback(() => {
    setIsOpen(true);
    dismissOnboarding();
  }, [dismissOnboarding]);

  // -----------------------------------------------------------------------
  // Render
  // -----------------------------------------------------------------------
  return (
    <>
      {/* Floating trigger button, fixed to the bottom-right of the viewport; hidden below lg,
          where it covers keypad keys (the `?` key still opens the dialog) */}
      <div className="fixed bottom-6 right-6 z-40 max-lg:hidden">
        {/* Onboarding tooltip above the button, its right edge on the button's, so it stays in the
            viewport; it shows from xl up, where it clears the keypad */}
        <div className="relative">
          <OnboardingTooltip visible={showOnboarding} onDismiss={dismissOnboarding} />

          <m.button
            type="button"
            onClick={openModal}
            aria-label={t('openLabel')}
            aria-haspopup="dialog"
            aria-expanded={isOpen}
            whileHover={{ scale: 1.08, y: -2 }}
            whileTap={{ scale: 0.95 }}
            transition={{ duration: 0.2, ease: [0.4, 0, 0.2, 1] }}
            className={cn(
              'flex items-center justify-center',
              'size-10 rounded-full',
              'border border-border/60',
              'bg-background',
              'text-muted-foreground hover:text-foreground',
              'hover:border-primary/40',
              'transition-colors duration-200',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
            )}
          >
            <span className="font-semibold text-sm leading-none select-none" aria-hidden="true">
              ?
            </span>
          </m.button>
        </div>
      </div>

      {/* Keyboard shortcuts dialog */}
      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent
          className={cn(
            // Override max-width to accommodate all three categories
            'max-w-xl w-full',
            // Opaque paper surface
            'bg-background',
            'border-border/60',
            'p-0 overflow-hidden',
          )}
          aria-describedby="shortcuts-dialog-desc"
        >
          {/* --- Header --- */}
          <DialogHeader className="px-6 pt-6 pb-4 border-b border-border/40">
            <div className="flex items-center gap-3">
              <div
                className={cn(
                  'flex items-center justify-center',
                  'size-8 rounded-lg',
                  'bg-primary/10 border border-primary/20',
                )}
                aria-hidden="true"
              >
                <Keyboard className="size-4 text-primary" />
              </div>
              <div>
                <DialogTitle className="text-base font-semibold text-foreground">
                  {t('title')}
                </DialogTitle>
                <DialogDescription
                  id="shortcuts-dialog-desc"
                  className="text-xs text-muted-foreground mt-0.5"
                >
                  <MessageWithKey
                    message={t('description', { key: KEY_TOKEN })}
                    keyClassName="inline-flex items-center px-1 h-4 rounded border border-border bg-muted text-[10px] font-mono font-medium mx-0.5"
                    keyLabel="Esc"
                  />
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          {/* --- Scrollable shortcut list --- */}
          <ScrollArea className="max-h-[70vh]">
            <div className="px-6 py-5">
              {SHORTCUT_CATEGORIES.map((category) => (
                <CategorySection key={category.id} category={category} />
              ))}

              {/* Footer hint */}
              <p className="mt-4 text-xs text-center text-muted-foreground">
                <MessageWithKey message={t('footer', { key: KEY_TOKEN })} keyLabel="?" />
              </p>
            </div>
          </ScrollArea>
        </DialogContent>
      </Dialog>
    </>
  );
}

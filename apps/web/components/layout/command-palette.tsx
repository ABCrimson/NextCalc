'use client';

/**
 * Command Palette (modern-cmdk)
 *
 * Ctrl/Cmd+K command palette built on `modern-cmdk` (the `Command.Dialog`
 * compound components). The library owns the search/filter state machine,
 * fuzzy matching + ranking, keyboard navigation, list virtualization, and
 * WCAG combobox semantics (aria-activedescendant, live regions) — so this file
 * only declares the action commands, the trigger button, and the global shortcut.
 * Page entries come from the shared `NAV_ROUTES` registry (`@/lib/nav/routes`).
 *
 * Labels come from the message catalogs and navigation goes through the
 * locale-aware router; search keywords stay English so they match in every
 * locale.
 *
 * Sections: Pages (static navigation), Actions (calculator dispatch), and
 * Recent (calculator history). Mount once at the root layout level.
 *
 * Keyboard:
 * - Ctrl+K / Cmd+K   Toggle the palette
 * - ArrowUp/Down     Move highlight (looping)
 * - Enter            Activate the highlighted item
 * - Escape           Close
 */

import { Clock, FlipHorizontal, Search, Trash2, Zap } from 'lucide-react';
import { Command } from 'modern-cmdk/react';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useRouter } from '@/i18n/navigation';
import { NAV_ROUTES } from '@/lib/nav/routes';
import { useCalculatorDispatch, useCalculatorHistory } from '@/lib/stores/calculator-store';
import { cn } from '@/lib/utils';

// ---------------------------------------------------------------------------
// Platform modifier key
// ---------------------------------------------------------------------------

/** `navigator.userAgentData` (Chromium); absent from the DOM typings. */
interface NavigatorWithUserAgentData extends Navigator {
  userAgentData?: { platform?: string };
}

/** Whether the shortcut modifier is the Command key (macOS, iOS, iPadOS). */
function detectApplePlatform(): boolean {
  const nav = navigator as NavigatorWithUserAgentData;
  const platform = nav.userAgentData?.platform || nav.platform || '';
  return /mac|iphone|ipad|ipod/i.test(platform);
}

const subscribeNever = () => () => {};

/** Command-key platform flag: false on the server and during hydration, then measured. */
function useIsApplePlatform(): boolean {
  return useSyncExternalStore(subscribeNever, detectApplePlatform, () => false);
}

// ---------------------------------------------------------------------------
// Shared class names
// ---------------------------------------------------------------------------

/**
 * Item styling. `modern-cmdk` flags the highlighted item with `[data-active]`
 * and disabled items with `[data-disabled]`; we theme both via arbitrary
 * variants rather than importing the library's default stylesheet. The
 * highlighted item is outlined in ink (an outline survives forced colours);
 * the accent fill is a secondary cue.
 */
const ITEM_CLASS = cn(
  'flex items-center gap-3 px-3 py-2.5 rounded-lg cursor-pointer select-none',
  'text-sm text-foreground transition-colors duration-150',
  '[&[data-active]]:bg-accent/70 [&[data-active]]:text-foreground',
  '[&[data-active]]:outline-2 [&[data-active]]:-outline-offset-2 [&[data-active]]:outline-ring',
  'data-[disabled]:opacity-40 data-[disabled]:pointer-events-none',
);

/** Group wrapper styling — themes the library's `[data-command-group-heading]`. */
const GROUP_CLASS = cn(
  'mb-1',
  '[&_[data-command-group-heading]]:px-3 [&_[data-command-group-heading]]:pb-1 [&_[data-command-group-heading]]:pt-2',
  '[&_[data-command-group-heading]]:text-[11px] [&_[data-command-group-heading]]:font-semibold',
  '[&_[data-command-group-heading]]:uppercase [&_[data-command-group-heading]]:tracking-wide',
  '[&_[data-command-group-heading]]:text-muted-foreground',
);

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

/** Props for CommandPalette — a stateless trigger surface kept minimal. */
interface CommandPaletteProps {
  /** Additional class names for the trigger button rendered inside the nav. */
  className?: string;
}

/**
 * CommandPalette
 *
 * Self-contained: registers the global Ctrl+K shortcut internally and renders
 * both the nav trigger button and the modern-cmdk dialog. Mount once at the
 * root layout level.
 */
export function CommandPalette({ className }: CommandPaletteProps) {
  const [open, setOpen] = useState(false);
  const isApple = useIsApplePlatform();

  const t = useTranslations();
  const router = useRouter();
  const history = useCalculatorHistory();
  const dispatch = useCalculatorDispatch();

  // Global keyboard shortcut: Ctrl+K / Cmd+K toggles the palette.
  useEffect(() => {
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  // Calculator action commands (depend on the dispatch closure).
  const actions = useMemo(
    () =>
      [
        {
          id: 'action-clear',
          labelKey: 'commandPalette.actions.clear',
          descKey: 'commandPalette.actions.clearDescription',
          icon: Trash2,
          keywords: ['reset', 'wipe', 'erase', 'ac', 'all clear'],
          run: () => dispatch({ type: 'CLEAR' }),
        },
        {
          id: 'action-mode-exact',
          labelKey: 'commandPalette.actions.modeExact',
          descKey: 'commandPalette.actions.modeExactDescription',
          icon: FlipHorizontal,
          keywords: ['exact', 'symbolic', 'fraction', 'rational'],
          run: () => dispatch({ type: 'SET_MODE', payload: 'exact' }),
        },
        {
          id: 'action-mode-approximate',
          labelKey: 'commandPalette.actions.modeApproximate',
          descKey: 'commandPalette.actions.modeApproximateDescription',
          icon: Zap,
          keywords: ['decimal', 'float', 'numeric', 'approximate'],
          run: () => dispatch({ type: 'SET_MODE', payload: 'approximate' }),
        },
        // `as const` keeps the message keys literal, so `t` checks them against the catalogue.
      ] as const,
    [dispatch],
  );

  // Most-recent calculator history entries.
  const recent = useMemo(() => history.slice(0, 8), [history]);

  // Run an item's effect, then close the palette.
  const runAndClose = useCallback((effect: () => void) => {
    effect();
    setOpen(false);
  }, []);

  return (
    <>
      {/* Trigger button — surfaced inside the Navigation bar via props.className. Its
          accessible name is its visible text (WCAG 2.5.3); aria-keyshortcuts carries the shortcut. */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          'hidden md:flex items-center gap-2 px-3 py-1.5 rounded-lg',
          'text-sm text-muted-foreground bg-muted/50 border border-border/50',
          'hover:bg-accent/60 hover:text-foreground hover:border-border',
          'transition-all duration-200',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
          className,
        )}
        aria-haspopup="dialog"
        aria-keyshortcuts="Control+K Meta+K"
      >
        <Search className="size-3.5 shrink-0" aria-hidden="true" />
        <span className="flex-1 text-left">{t('commandPalette.triggerLabel')}</span>
        <kbd
          className="hidden lg:inline-flex items-center gap-0.5 rounded border border-border/70 bg-background px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground"
          aria-hidden="true"
          tabIndex={-1}
        >
          {isApple ? <span className="text-[11px]">⌘</span> : 'Ctrl+'}K
        </kbd>
      </button>

      {/* modern-cmdk dialog — Radix-backed (portal, focus trap, overlay). `className`
          styles the role="dialog" element (Dialog.Content) itself. */}
      <Command.Dialog
        open={open}
        onOpenChange={setOpen}
        label={t('commandPalette.title')}
        description={t('commandPalette.description')}
        loop
        overlayClassName="fixed inset-0 z-[100] bg-background/60 backdrop-blur-sm pop"
        className={cn(
          'fixed left-1/2 top-[15vh] z-[101] w-[92vw] max-w-xl -translate-x-1/2',
          'overflow-hidden rounded-2xl border border-border/60',
          'overlay shadow-overlay pop',
        )}
      >
        {/* Search input */}
        <div className="flex items-center gap-2 border-b border-border/50 px-4">
          <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <Command.Input
            placeholder={t('commandPalette.placeholder')}
            className="w-full bg-transparent py-4 text-sm text-foreground outline-none placeholder:text-muted-foreground"
          />
        </div>

        {/* Results */}
        <Command.List className="max-h-[55vh] overflow-y-auto overflow-x-hidden p-2">
          <Command.Empty className="py-10 text-center text-sm text-muted-foreground">
            {t('commandPalette.empty')}
          </Command.Empty>

          {/* Pages */}
          <Command.Group heading={t('commandPalette.groups.pages')} className={GROUP_CLASS}>
            {NAV_ROUTES.map((page) => {
              const label = t(page.labelKey);
              const description = t(page.descKey);
              return (
                <Command.Item
                  key={page.href}
                  value={label}
                  keywords={[...page.keywords, description]}
                  onSelect={() => runAndClose(() => router.push(page.href))}
                  className={ITEM_CLASS}
                >
                  <page.icon className="size-4 shrink-0 text-primary" aria-hidden="true" />
                  <span className="font-medium">{label}</span>
                  <span className="ml-auto truncate pl-3 text-xs text-muted-foreground">
                    {description}
                  </span>
                </Command.Item>
              );
            })}
          </Command.Group>

          {/* Actions */}
          <Command.Group heading={t('commandPalette.groups.actions')} className={GROUP_CLASS}>
            {actions.map((action) => {
              const label = t(action.labelKey);
              const description = t(action.descKey);
              return (
                <Command.Item
                  key={action.id}
                  value={label}
                  keywords={[...action.keywords, description]}
                  onSelect={() => runAndClose(action.run)}
                  className={ITEM_CLASS}
                >
                  <action.icon
                    className="size-4 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <span className="font-medium">{label}</span>
                  <span className="ml-auto truncate pl-3 text-xs text-muted-foreground">
                    {description}
                  </span>
                </Command.Item>
              );
            })}
          </Command.Group>

          {/* Recent calculations */}
          {recent.length > 0 && (
            <Command.Group heading={t('commandPalette.groups.recent')} className={GROUP_CLASS}>
              {recent.map((entry) => (
                <Command.Item
                  key={`recent-${entry.id}`}
                  value={entry.expression}
                  keywords={[String(entry.result)]}
                  onSelect={() =>
                    runAndClose(() => {
                      dispatch({ type: 'LOAD_HISTORY', payload: entry });
                      router.push('/');
                    })
                  }
                  className={ITEM_CLASS}
                >
                  <Clock className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="truncate font-mono">{entry.expression}</span>
                  <span className="ml-auto shrink-0 pl-3 font-mono text-xs text-muted-foreground">
                    = {entry.result}
                  </span>
                </Command.Item>
              ))}
            </Command.Group>
          )}
        </Command.List>
      </Command.Dialog>
    </>
  );
}

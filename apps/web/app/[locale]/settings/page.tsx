'use client';

import type { AngleMode } from '@nextcalc/types';
import {
  Calculator,
  Download,
  Keyboard,
  Monitor,
  Moon,
  Palette,
  Settings,
  Sun,
  Trash2,
} from 'lucide-react';
import { m } from 'motion/react';
import { useTranslations } from 'next-intl';
import { AlertDialog } from 'radix-ui';
import type { ComponentType, ReactNode } from 'react';
import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import {
  useCalculatorAngleMode,
  useCalculatorClearHistory,
  useCalculatorDispatch,
  useCalculatorHistory,
  useCalculatorMode,
} from '@/lib/stores/calculator-store';
import { useSetThousandsSeparator, useThousandsSeparator } from '@/lib/stores/settings-store';
import { cn } from '@/lib/utils';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type ThemeValue = 'dark' | 'light' | 'system';
type ComputeMode = 'exact' | 'approximate';

interface KeyboardShortcut {
  keys: string[];
  description: string;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const THEME_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

const KEYBOARD_SHORTCUTS: KeyboardShortcut[] = [
  { keys: ['Ctrl', 'K'], description: 'Open command palette' },
  { keys: ['Ctrl', '/'], description: 'Show keyboard shortcuts help' },
  { keys: ['Escape'], description: 'Clear current input / close modal' },
  { keys: ['Enter'], description: 'Evaluate expression' },
  { keys: ['Backspace'], description: 'Delete last character' },
  { keys: ['Ctrl', 'Z'], description: 'Undo last action' },
  { keys: ['Ctrl', 'H'], description: 'Toggle history panel' },
  { keys: ['Alt', '1'], description: 'Switch to Calculator tab' },
  { keys: ['Alt', '2'], description: 'Switch to Solver tab' },
  { keys: ['Alt', '3'], description: 'Switch to Statistics tab' },
];

// ---------------------------------------------------------------------------
// Theme helpers
// ---------------------------------------------------------------------------

/**
 * Writes the `theme` cookie the root layout reads to pick `data-theme` on the
 * server, or removes it for `system` so the layout script resolves the theme.
 */
function writeThemeCookie(theme: ThemeValue): void {
  const attributes = `path=/;SameSite=Lax`;
  // biome-ignore lint/suspicious/noDocumentCookie: synchronous write; the async Cookie Store API cannot finish before a following navigation
  document.cookie =
    theme === 'system'
      ? `theme=;${attributes};max-age=0`
      : `theme=${theme};${attributes};max-age=${THEME_COOKIE_MAX_AGE}`;
}

function applyTheme(theme: ThemeValue): void {
  const root = document.documentElement;
  writeThemeCookie(theme);
  if (theme === 'system') {
    // Detect actual system preference and apply it
    localStorage.removeItem('theme');
    const systemTheme = window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light';
    root.setAttribute('data-theme', systemTheme);
  } else {
    // Sync with the 'theme' key used by ThemeToggle and the layout script
    localStorage.setItem('theme', theme);
    root.setAttribute('data-theme', theme);
  }
}

/** The theme last chosen here or in ThemeToggle (`localStorage.theme`); none means system. */
function storedTheme(): ThemeValue {
  const theme = localStorage.getItem('theme');
  return theme === 'dark' || theme === 'light' ? theme : 'system';
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

/** Animated section card that slides in from below. */
function SettingsSection({ children, delay = 0 }: { children: ReactNode; delay?: number }) {
  return (
    <m.div
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay, ease: 'easeOut' }}
    >
      {children}
    </m.div>
  );
}

/** Pill-shaped keyboard key badge. */
function KeyBadge({ label }: { label: string }) {
  return (
    <kbd
      className={cn(
        'inline-flex items-center justify-center rounded px-2 py-0.5',
        'text-xs font-mono font-medium',
        'bg-muted border border-border text-muted-foreground',
        'shadow-[inset_0_-1px_0_oklch(0_0_0_/_0.2)]',
      )}
    >
      {label}
    </kbd>
  );
}

/** Row in the keyboard shortcuts reference card (rendered inside a &lt;dl&gt;). */
function ShortcutRow({ keys, description }: KeyboardShortcut) {
  return (
    <div className="flex items-center justify-between gap-4 py-2 border-b border-border/40 last:border-0">
      <dt className="text-sm text-muted-foreground">{description}</dt>
      <dd className="flex items-center gap-1 shrink-0 m-0">
        {keys.map((k, i) => (
          <span key={k} className="flex items-center gap-1">
            {i > 0 && <span className="text-muted-foreground/50 text-xs select-none">+</span>}
            <KeyBadge label={k} />
          </span>
        ))}
      </dd>
    </div>
  );
}

/** Theme option button. */
function ThemeOption({
  value,
  current,
  icon: Icon,
  label,
  onSelect,
}: {
  value: ThemeValue;
  current: ThemeValue;
  icon: ComponentType<{ className?: string }>;
  label: string;
  onSelect: (v: ThemeValue) => void;
}) {
  const isActive = value === current;
  return (
    <button
      type="button"
      onClick={() => onSelect(value)}
      aria-pressed={isActive}
      className={cn(
        'flex flex-col items-center gap-2 rounded-xl p-4 border transition-all duration-200',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
        isActive
          ? 'border-primary bg-primary/10 text-primary shadow-[0_0_12px_0] shadow-primary/20'
          : 'border-border bg-background/50 text-muted-foreground hover:border-border/80 hover:bg-accent/30 hover:text-foreground',
      )}
    >
      <Icon className="size-5" aria-hidden="true" />
      <span className="text-xs font-medium">{label}</span>
    </button>
  );
}

/** Confirmation dialog for clearing the calculation history; mounted by the portal only while open. */
function ClearHistoryDialogContent({ onConfirm }: { onConfirm: () => void }) {
  const t = useTranslations('settings');
  return (
    <>
      <AlertDialog.Overlay className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
      <AlertDialog.Content className="fixed left-1/2 top-1/2 z-50 grid w-full max-w-md -translate-x-1/2 -translate-y-1/2 gap-4 border border-border bg-background p-6 shadow-lg rounded-xl data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95">
        <AlertDialog.Title className="text-lg font-semibold text-foreground">
          {t('clearHistoryDialogTitle')}
        </AlertDialog.Title>
        <AlertDialog.Description className="text-sm text-muted-foreground">
          {t('clearHistoryDialogDescription')}
        </AlertDialog.Description>
        <div className="flex justify-end gap-3 mt-2">
          <AlertDialog.Cancel asChild>
            <Button variant="outline">{t('clearHistoryCancel')}</Button>
          </AlertDialog.Cancel>
          <AlertDialog.Action asChild>
            <Button variant="destructive" onClick={onConfirm}>
              {t('clearHistory')}
            </Button>
          </AlertDialog.Action>
        </div>
      </AlertDialog.Content>
    </>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

/**
 * Settings page for NextCalc Pro.
 *
 * Every control saves as it changes. Sections:
 *  - Appearance (theme, stored in `localStorage.theme` like ThemeToggle)
 *  - Calculator defaults (angle mode and compute mode, read and written
 *    through the calculator store; thousands separator through the settings
 *    store)
 *  - Data (export history JSON, clear history)
 *  - Keyboard shortcuts reference
 *
 * Accessibility:
 *  - All interactive controls have explicit labels
 *  - Focus rings: focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring
 *  - Semantic landmark regions (main, sections with aria-labelledby)
 *  - Keyboard-operable theme selector (aria-pressed toggles)
 */
export default function SettingsPage() {
  const t = useTranslations('settings');
  const [theme, setTheme] = useState<ThemeValue>('system');
  const thousandsSeparator = useThousandsSeparator();
  const setThousandsSeparator = useSetThousandsSeparator();
  const angleMode = useCalculatorAngleMode();
  const computeMode = useCalculatorMode();
  const dispatch = useCalculatorDispatch();
  const history = useCalculatorHistory();
  const clearHistory = useCalculatorClearHistory();
  const historyCount = history.length;

  // Hydrate from localStorage on mount
  useEffect(() => {
    const loaded = storedTheme();
    setTheme(loaded);
    // Apply stored theme immediately
    applyTheme(loaded);
  }, []);

  // Persist and apply theme on change
  const updateTheme = useCallback((next: ThemeValue) => {
    setTheme(next);
    applyTheme(next);
  }, []);

  // Export history as JSON download
  const handleExportHistory = useCallback(() => {
    const blob = new Blob([JSON.stringify(history, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `nextcalc-history-${new Date().toISOString().split('T')[0]}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  }, [history]);

  return (
    <div className="relative min-h-screen">
      {/* Animated gradient background */}
      <div className="fixed inset-0 -z-10 overflow-hidden" aria-hidden="true">
        <div className="absolute inset-0 bg-linear-to-br/oklab from-background via-background/95 to-background" />
        <m.div
          className="absolute top-[-10%] right-[-5%] size-[480px] rounded-full bg-linear-to-br/oklab from-violet-500/10 to-indigo-500/10 blur-3xl"
          animate={{ x: [0, 60, 0], y: [0, 40, 0], scale: [1, 1.15, 1] }}
          transition={{ duration: 22, repeat: Number.POSITIVE_INFINITY, ease: 'easeInOut' }}
        />
        <m.div
          className="absolute bottom-[-10%] left-[-5%] size-[560px] rounded-full bg-linear-to-br/oklab from-sky-500/10 to-cyan-500/10 blur-3xl"
          animate={{ x: [0, -60, 0], y: [0, -40, 0], scale: [1, 1.1, 1] }}
          transition={{ duration: 28, repeat: Number.POSITIVE_INFINITY, ease: 'easeInOut' }}
        />
        {/* Dot grid */}
        <div
          className="absolute inset-0 opacity-[0.06]"
          style={{
            backgroundImage:
              'radial-gradient(circle, oklch(0.72 0.02 260 / 0.15) 1px, transparent 1px)',
            backgroundSize: '28px 28px',
          }}
        />
      </div>

      <div className="container mx-auto max-w-3xl px-4 py-10 relative">
        {/* Page header */}
        <m.div
          initial={{ opacity: 0, y: -16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45 }}
          className="mb-10"
        >
          <div className="flex items-center gap-3 mb-3">
            <div className="p-2.5 rounded-xl bg-linear-to-br/oklab from-violet-500/20 to-indigo-500/20 border border-violet-500/30">
              <Settings className="size-6 text-violet-400" aria-hidden="true" />
            </div>
            <h1 className="text-3xl font-bold bg-linear-to-r/oklab from-violet-300 via-indigo-300 to-sky-300 bg-clip-text text-transparent">
              {t('title')}
            </h1>
          </div>
          <p className="text-muted-foreground text-sm ml-[52px]">{t('subtitle')}</p>
        </m.div>

        <main className="space-y-6" aria-label="Settings sections">
          {/* ------------------------------------------------------------------ */}
          {/* Appearance */}
          {/* ------------------------------------------------------------------ */}
          <SettingsSection delay={0.14}>
            <Card className="bg-linear-to-br/oklab from-background/60 via-card/50 to-background/60 backdrop-blur-md border border-border shadow-[0_8px_32px_0_oklch(0_0_0_/_0.37)]">
              <CardHeader className="pb-4">
                <div className="flex items-center gap-2.5">
                  <div className="p-1.5 rounded-lg bg-linear-to-br/oklab from-violet-500/15 to-purple-500/15 border border-violet-500/25">
                    <Palette className="size-4 text-violet-400" aria-hidden="true" />
                  </div>
                  <CardTitle className="text-base font-semibold text-foreground">
                    {t('appearance')}
                  </CardTitle>
                </div>
                <CardDescription className="text-muted-foreground text-sm ml-9">
                  {t('appearanceDescription')}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <fieldset>
                  <legend className="text-sm font-medium text-foreground mb-3">
                    {t('colorTheme')}
                  </legend>
                  <div className="grid grid-cols-3 gap-3">
                    <ThemeOption
                      value="light"
                      current={theme}
                      icon={Sun}
                      label="Light"
                      onSelect={updateTheme}
                    />
                    <ThemeOption
                      value="dark"
                      current={theme}
                      icon={Moon}
                      label="Dark"
                      onSelect={updateTheme}
                    />
                    <ThemeOption
                      value="system"
                      current={theme}
                      icon={Monitor}
                      label="System"
                      onSelect={updateTheme}
                    />
                  </div>
                </fieldset>
              </CardContent>
            </Card>
          </SettingsSection>

          {/* ------------------------------------------------------------------ */}
          {/* Calculator defaults */}
          {/* ------------------------------------------------------------------ */}
          <SettingsSection delay={0.2}>
            <Card className="bg-linear-to-br/oklab from-background/60 via-card/50 to-background/60 backdrop-blur-md border border-border shadow-[0_8px_32px_0_oklch(0_0_0_/_0.37)]">
              <CardHeader className="pb-4">
                <div className="flex items-center gap-2.5">
                  <div className="p-1.5 rounded-lg bg-linear-to-br/oklab from-emerald-500/15 to-teal-500/15 border border-emerald-500/25">
                    <Calculator className="size-4 text-emerald-400" aria-hidden="true" />
                  </div>
                  <CardTitle className="text-base font-semibold text-foreground">
                    {t('calculatorDefaults')}
                  </CardTitle>
                </div>
                <CardDescription className="text-muted-foreground text-sm ml-9">
                  {t('calculatorDefaultsDescription')}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                {/* Angle mode */}
                <div className="flex items-center justify-between gap-4">
                  <div className="space-y-0.5">
                    <Label htmlFor="angleMode" className="text-sm font-medium text-foreground">
                      {t('calcDefaultsAngleMode')}
                    </Label>
                    <p className="text-xs text-muted-foreground">
                      {t('calcDefaultsAngleModeHint')}
                    </p>
                  </div>
                  <Select
                    value={angleMode}
                    onValueChange={(v: AngleMode) => {
                      void dispatch({ type: 'SET_ANGLE_MODE', payload: v });
                    }}
                  >
                    <SelectTrigger
                      id="angleMode"
                      className="w-36"
                      aria-label={t('calcDefaultsAngleMode')}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="deg">{t('calcDefaultsDegrees')}</SelectItem>
                      <SelectItem value="rad">{t('calcDefaultsRadians')}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {/* Compute mode */}
                <div className="flex items-center justify-between gap-4">
                  <div className="space-y-0.5">
                    <Label htmlFor="computeMode" className="text-sm font-medium text-foreground">
                      {t('calcDefaultsComputeMode')}
                    </Label>
                    <p className="text-xs text-muted-foreground">
                      {t('calcDefaultsComputeModeHint')}
                    </p>
                  </div>
                  <Select
                    value={computeMode}
                    onValueChange={(v: ComputeMode) => {
                      void dispatch({ type: 'SET_MODE', payload: v });
                    }}
                  >
                    <SelectTrigger
                      id="computeMode"
                      className="w-36"
                      aria-label={t('calcDefaultsComputeMode')}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="exact">{t('calcDefaultsExact')}</SelectItem>
                      <SelectItem value="approximate">{t('calcDefaultsApproximate')}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {/* Thousands separator toggle */}
                <div className="flex items-center justify-between gap-4">
                  <div className="space-y-0.5">
                    <Label htmlFor="thousandsSep" className="text-sm font-medium text-foreground">
                      {t('calcDefaultsThousandsSeparator')}
                    </Label>
                    <p className="text-xs text-muted-foreground">
                      {t('calcDefaultsThousandsSeparatorHint')}
                    </p>
                  </div>
                  <Switch
                    id="thousandsSep"
                    checked={thousandsSeparator}
                    onCheckedChange={setThousandsSeparator}
                    aria-label={t('calcDefaultsThousandsSeparator')}
                  />
                </div>
              </CardContent>
            </Card>
          </SettingsSection>

          {/* ------------------------------------------------------------------ */}
          {/* Data */}
          {/* ------------------------------------------------------------------ */}
          <SettingsSection delay={0.26}>
            <Card className="bg-linear-to-br/oklab from-background/60 via-card/50 to-background/60 backdrop-blur-md border border-border shadow-[0_8px_32px_0_oklch(0_0_0_/_0.37)]">
              <CardHeader className="pb-4">
                <div className="flex items-center gap-2.5">
                  <div className="p-1.5 rounded-lg bg-linear-to-br/oklab from-amber-500/15 to-orange-500/15 border border-amber-500/25">
                    <Download className="size-4 text-amber-400" aria-hidden="true" />
                  </div>
                  <CardTitle className="text-base font-semibold text-foreground">
                    {t('data')}
                  </CardTitle>
                </div>
                <CardDescription className="text-muted-foreground text-sm ml-9">
                  {t('dataDescription')}
                  {historyCount > 0 && (
                    <span className="ml-1 text-foreground font-medium">
                      ({historyCount} {historyCount === 1 ? 'entry' : 'entries'})
                    </span>
                  )}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="flex flex-col sm:flex-row gap-3">
                  <Button
                    variant="outline"
                    onClick={handleExportHistory}
                    disabled={historyCount === 0}
                    className="flex-1 gap-2"
                    aria-label="Export calculation history as JSON file"
                  >
                    <Download className="size-4" aria-hidden="true" />
                    {t('exportHistory')}
                  </Button>

                  <AlertDialog.Root>
                    <AlertDialog.Trigger asChild>
                      <Button
                        variant="outline"
                        disabled={historyCount === 0}
                        className="flex-1 gap-2"
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                        {t('clearHistory')}
                      </Button>
                    </AlertDialog.Trigger>
                    <AlertDialog.Portal>
                      <ClearHistoryDialogContent onConfirm={clearHistory} />
                    </AlertDialog.Portal>
                  </AlertDialog.Root>
                </div>

                {historyCount === 0 && (
                  <p className="mt-3 text-xs text-muted-foreground">{t('noHistory')}</p>
                )}
              </CardContent>
            </Card>
          </SettingsSection>

          {/* ------------------------------------------------------------------ */}
          {/* Keyboard shortcuts */}
          {/* ------------------------------------------------------------------ */}
          <SettingsSection delay={0.32}>
            <Card className="bg-linear-to-br/oklab from-background/60 via-card/50 to-background/60 backdrop-blur-md border border-border shadow-[0_8px_32px_0_oklch(0_0_0_/_0.37)]">
              <CardHeader className="pb-4">
                <div className="flex items-center gap-2.5">
                  <div className="p-1.5 rounded-lg bg-linear-to-br/oklab from-rose-500/15 to-pink-500/15 border border-rose-500/25">
                    <Keyboard className="size-4 text-rose-400" aria-hidden="true" />
                  </div>
                  <CardTitle className="text-base font-semibold text-foreground">
                    {t('keyboardShortcuts')}
                  </CardTitle>
                </div>
                <CardDescription className="text-muted-foreground text-sm ml-9">
                  {t('keyboardShortcutsDescription')}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <dl
                  className="rounded-lg border border-border/50 bg-background/40 px-4"
                  aria-label="Keyboard shortcuts reference"
                >
                  {KEYBOARD_SHORTCUTS.map((shortcut) => (
                    <ShortcutRow key={shortcut.description} {...shortcut} />
                  ))}
                </dl>
                <p className="mt-3 text-xs text-muted-foreground">
                  All shortcuts work globally unless a text input is focused.
                </p>
              </CardContent>
            </Card>
          </SettingsSection>
        </main>
      </div>
    </div>
  );
}

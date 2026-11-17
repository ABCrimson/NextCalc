'use client';

import { type LucideIcon, Monitor, Moon, Sun } from 'lucide-react';
import { m } from 'motion/react';
import { useTranslations } from 'next-intl';
import { useEffect, useEffectEvent } from 'react';
import { Button } from '@/components/ui/button';
import { setTheme, type ThemePreference, useTheme } from '@/lib/theme';

/** The toggle's cycle: light, then dark, then system, then light again. */
const NEXT_THEME: Readonly<Record<ThemePreference, ThemePreference>> = {
  light: 'dark',
  dark: 'system',
  system: 'light',
};

/** One icon per preference; only the active one is shown. */
const ICONS = [
  { value: 'light', Icon: Sun, className: 'text-amber-500' },
  { value: 'dark', Icon: Moon, className: 'text-blue-300' },
  { value: 'system', Icon: Monitor, className: 'text-muted-foreground' },
] as const satisfies readonly {
  value: ThemePreference;
  Icon: LucideIcon;
  className: string;
}[];

/** Hover glow per preference. */
const GLOW: Readonly<Record<ThemePreference, string>> = {
  light: '0 0 20px rgba(251, 191, 36, 0.3)',
  dark: '0 0 20px rgba(96, 165, 250, 0.3)',
  system: '0 0 20px rgba(148, 163, 184, 0.3)',
};

/**
 * Theme Toggle Component
 *
 * Cycles the theme preference light, dark, system. The preference lives in the
 * shared theme store (`lib/theme.ts`), so the settings page and this toggle
 * always show the same choice.
 *
 * Features:
 * - One icon per preference: sun, moon, and a monitor for system
 * - Keyboard shortcut Alt+T, matched on the physical key (`KeyT`) so it works on
 *   macOS and non-Latin layouts
 * - Translated labels and a polite live region
 *
 * @example
 * ```tsx
 * <ThemeToggle />
 * ```
 */
export function ThemeToggle() {
  const t = useTranslations('theme');
  const theme = useTheme();

  function toggleTheme() {
    setTheme(NEXT_THEME[theme]);
  }

  // Effect Event: the keydown listener is registered once and always calls the latest toggle.
  const onShortcut = useEffectEvent(() => {
    toggleTheme();
  });

  // Keyboard shortcut: Alt+T. `code` is independent of layout and modifier output.
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && e.code === 'KeyT') {
        e.preventDefault();
        onShortcut();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, []);

  const label = t('switchTo', { theme: t(NEXT_THEME[theme]) });

  return (
    <>
      {/* Screen reader announcement */}
      <div className="sr-only" role="status" aria-live="polite">
        {t('current', { theme: t(theme) })}
      </div>

      <Button
        variant="ghost"
        size="icon"
        onClick={toggleTheme}
        className="relative overflow-hidden hover:bg-accent transition-all duration-200 hover:scale-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        aria-label={label}
        title={label}
      >
        {ICONS.map(({ value, Icon, className }) => (
          <Icon
            key={value}
            className={`absolute size-5 transition-all duration-300 ${className} ${
              value === theme ? 'scale-100 rotate-0 opacity-100' : 'scale-0 -rotate-90 opacity-0'
            }`}
            aria-hidden="true"
          />
        ))}

        {/* Glow effect on hover */}
        <m.div
          className="absolute inset-0 rounded-md"
          initial={{ opacity: 0 }}
          whileHover={{
            opacity: 1,
            boxShadow: GLOW[theme],
          }}
          transition={{ duration: 0.2 }}
        />
      </Button>
    </>
  );
}

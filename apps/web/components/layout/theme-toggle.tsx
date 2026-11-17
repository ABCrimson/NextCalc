'use client';

import { Moon, Sun } from 'lucide-react';
import { m } from 'motion/react';
import { useTranslations } from 'next-intl';
import { useEffect, useEffectEvent, useSyncExternalStore } from 'react';
import { Button } from '@/components/ui/button';

type Theme = 'light' | 'dark';

const COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

/** The `data-theme` attribute on `<html>` is the single source of truth for the active theme. */
function subscribeTheme(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  return () => observer.disconnect();
}

function getThemeSnapshot(): Theme {
  return document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
}

function getServerThemeSnapshot(): Theme {
  return 'dark';
}

/** Applies a theme to the document and persists it as a cookie for server-side rendering. */
function applyTheme(theme: Theme) {
  document.documentElement.setAttribute('data-theme', theme);

  if ('cookieStore' in window) {
    void window.cookieStore.set({
      name: 'theme',
      value: theme,
      path: '/',
      sameSite: 'lax',
      expires: Date.now() + COOKIE_MAX_AGE * 1000,
    });
    return;
  }

  // Fallback for browsers without the async Cookie Store API.
  // biome-ignore lint/suspicious/noDocumentCookie: fallback path when the Cookie Store API is unavailable
  document.cookie = `theme=${theme};path=/;max-age=${COOKIE_MAX_AGE};SameSite=Lax`;
}

/**
 * Theme Toggle Component
 *
 * An animated toggle between light and dark themes. Uses the system preference
 * until the user chooses, then persists the choice in localStorage and a cookie.
 *
 * Features:
 * - Both icons render on the server and cross-fade through the `dark:` variant,
 *   so no mount gate is needed
 * - The active theme is read from `html[data-theme]`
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
  const theme = useSyncExternalStore(subscribeTheme, getThemeSnapshot, getServerThemeSnapshot);

  // Resolve the stored or system theme once on mount
  useEffect(() => {
    const storedTheme = localStorage.getItem('theme');
    const systemTheme = window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light';
    applyTheme(storedTheme === 'light' || storedTheme === 'dark' ? storedTheme : systemTheme);
  }, []);

  // Follow system theme changes until the user has chosen explicitly
  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = (e: MediaQueryListEvent) => {
      if (!localStorage.getItem('theme')) {
        applyTheme(e.matches ? 'dark' : 'light');
      }
    };

    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, []);

  function toggleTheme() {
    const newTheme: Theme = getThemeSnapshot() === 'dark' ? 'light' : 'dark';
    localStorage.setItem('theme', newTheme);
    applyTheme(newTheme);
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

  const label = t('switchTo', { theme: t(theme === 'dark' ? 'light' : 'dark') });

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
        <Moon
          className="absolute size-5 text-blue-300 transition-all duration-300 scale-0 -rotate-90 opacity-0 dark:scale-100 dark:rotate-0 dark:opacity-100"
          aria-hidden="true"
        />
        <Sun
          className="absolute size-5 text-amber-500 transition-all duration-300 scale-100 rotate-0 opacity-100 dark:scale-0 dark:rotate-90 dark:opacity-0"
          aria-hidden="true"
        />

        {/* Glow effect on hover */}
        <m.div
          className="absolute inset-0 rounded-md"
          initial={{ opacity: 0 }}
          whileHover={{
            opacity: 1,
            boxShadow:
              theme === 'dark'
                ? '0 0 20px rgba(96, 165, 250, 0.3)'
                : '0 0 20px rgba(251, 191, 36, 0.3)',
          }}
          transition={{ duration: 0.2 }}
        />
      </Button>
    </>
  );
}

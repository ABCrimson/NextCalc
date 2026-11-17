'use client';

/**
 * The theme store every theme control reads and writes. The user's
 * preference lives in the `theme` cookie (`light` or `dark`; no cookie means
 * `system`), which the root layout reads on the server. `setTheme` is the only
 * client writer; `useTheme` subscribes to it.
 *
 * Server Components and metadata routes import the colours, the cookie name
 * and the inline scripts from `lib/theme-constants.ts`, which has no React or
 * DOM dependency.
 */

import { useSyncExternalStore } from 'react';
import {
  DARK_QUERY,
  THEME_COLOR,
  THEME_COOKIE,
  THEME_COOKIE_MAX_AGE,
  type ThemeName,
  type ThemePreference,
} from './theme-constants';

export type { ThemeName, ThemePreference } from './theme-constants';

/** The preference stored in the `theme` cookie; `system` on the server or without one. */
export function getThemePreference(): ThemePreference {
  if (typeof document === 'undefined') return 'system';
  for (const pair of document.cookie.split(';')) {
    const [name, value] = pair.trim().split('=');
    if (name === THEME_COOKIE && (value === 'light' || value === 'dark')) return value;
  }
  return 'system';
}

/** The theme a preference paints now. */
export function resolveTheme(preference: ThemePreference): ThemeName {
  if (preference !== 'system') return preference;
  return window.matchMedia(DARK_QUERY).matches ? 'dark' : 'light';
}

/** Paints a theme: `data-theme`, `color-scheme` and every `theme-color` meta. */
function paint(theme: ThemeName): void {
  const root = document.documentElement;
  root.setAttribute('data-theme', theme);
  root.style.colorScheme = theme;
  for (const meta of document.querySelectorAll('meta[name="theme-color"]')) {
    meta.setAttribute('content', THEME_COLOR[theme]);
    meta.removeAttribute('media');
  }
}

const listeners = new Set<() => void>();

/**
 * Stores and paints a theme preference. `light` and `dark` go to the cookie;
 * `system` removes it, so the server and the init script resolve the OS
 * scheme. Every `useTheme` subscriber re-reads the preference, including when
 * the painted theme does not change (dark to system on a dark OS).
 */
export function setTheme(preference: ThemePreference): void {
  const attributes = 'path=/;SameSite=Lax';
  // biome-ignore lint/suspicious/noDocumentCookie: synchronous write; the async Cookie Store API cannot finish before a following navigation reads the cookie on the server
  document.cookie =
    preference === 'system'
      ? `${THEME_COOKIE}=;${attributes};expires=Thu, 01 Jan 1970 00:00:00 GMT`
      : `${THEME_COOKIE}=${preference};${attributes};max-age=${THEME_COOKIE_MAX_AGE}`;
  paint(resolveTheme(preference));
  for (const listener of listeners) listener();
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  // Another writer of data-theme (e.g. the init script) also re-renders subscribers.
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  });
  // A `system` preference follows OS scheme changes.
  const media = window.matchMedia(DARK_QUERY);
  const onSchemeChange = () => {
    if (getThemePreference() === 'system') paint(resolveTheme('system'));
    onChange();
  };
  media.addEventListener('change', onSchemeChange);
  return () => {
    listeners.delete(onChange);
    observer.disconnect();
    media.removeEventListener('change', onSchemeChange);
  };
}

function getServerSnapshot(): ThemePreference {
  return 'system';
}

/** The current theme preference; re-renders when any control changes it. */
export function useTheme(): ThemePreference {
  return useSyncExternalStore(subscribe, getThemePreference, getServerSnapshot);
}

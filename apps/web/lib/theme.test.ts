import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getThemePreference, setTheme, useTheme } from './theme';
import {
  oklchToHex,
  THEME_BACKGROUND,
  THEME_COLOR,
  themeColorSyncScript,
  themeInitScript,
} from './theme-constants';

const css = readFileSync(join(__dirname, '..', 'app', 'globals.css'), 'utf8');

describe('module boundary', () => {
  // Server Components and metadata routes (app/manifest.ts, app/layout.tsx)
  // import the constants; a React hook in that module fails the production build.
  it('keeps the constants module free of React and the client directive', () => {
    const source = readFileSync(join(__dirname, 'theme-constants.ts'), 'utf8');
    expect(source).not.toMatch(/from 'react'/);
    expect(source).not.toMatch(/^'use client'/m);
  });

  it('marks the store module, which uses useSyncExternalStore, as a client module', () => {
    const source = readFileSync(join(__dirname, 'theme.ts'), 'utf8');
    expect(source.startsWith("'use client';")).toBe(true);
    expect(source).toMatch(/useSyncExternalStore/);
  });
});

/** `--color-background` of the first block that follows `anchor`. */
function backgroundAfter(anchor: string): [number, number, number] {
  const from = css.indexOf(anchor);
  const m = /--color-background:\s*oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\)/.exec(
    css.slice(from),
  );
  if (!m) throw new Error(`no --color-background after ${anchor}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

describe('oklchToHex', () => {
  it('maps the gamut corners and sRGB red to their published values', () => {
    expect(oklchToHex({ l: 1, c: 0, h: 0 })).toBe('#ffffff');
    expect(oklchToHex({ l: 0, c: 0, h: 0 })).toBe('#000000');
    // CSS Color 4 reference: red = oklch(0.627955 0.257683 29.2339)
    expect(oklchToHex({ l: 0.627955, c: 0.257683, h: 29.2339 })).toBe('#ff0000');
  });

  it('clips out-of-gamut colours instead of producing invalid hex', () => {
    expect(oklchToHex({ l: 0.55, c: 0.27, h: 264 })).toMatch(/^#[0-9a-f]{6}$/);
  });
});

describe('theme-color', () => {
  it('uses the --color-background tokens of globals.css', () => {
    const light = backgroundAfter('@theme {');
    const dark = backgroundAfter("[data-theme='dark'] {");
    expect([THEME_BACKGROUND.light.l, THEME_BACKGROUND.light.c, THEME_BACKGROUND.light.h]).toEqual(
      light,
    );
    expect([THEME_BACKGROUND.dark.l, THEME_BACKGROUND.dark.c, THEME_BACKGROUND.dark.h]).toEqual(
      dark,
    );
  });

  it('derives both hex values from those tokens', () => {
    expect(THEME_COLOR.light).toBe(oklchToHex(THEME_BACKGROUND.light));
    expect(THEME_COLOR.dark).toBe(oklchToHex(THEME_BACKGROUND.dark));
    expect(THEME_COLOR.light).not.toBe(THEME_COLOR.dark);
  });

  it('syncs the meta tags to data-theme at load and on every change', () => {
    document.head.innerHTML =
      '<meta name="theme-color" content="#000" media="(prefers-color-scheme: light)">';
    document.documentElement.setAttribute('data-theme', 'dark');
    new Function(themeColorSyncScript())();
    const meta = document.querySelector('meta[name="theme-color"]');
    expect(meta?.getAttribute('content')).toBe(THEME_COLOR.dark);
    expect(meta?.hasAttribute('media')).toBe(false);

    document.documentElement.setAttribute('data-theme', 'light');
    return new Promise<void>((resolve) =>
      queueMicrotask(() => {
        expect(meta?.getAttribute('content')).toBe(THEME_COLOR.light);
        resolve();
      }),
    );
  });
});

/** A `matchMedia` whose `prefers-color-scheme: dark` answer and change listeners the test controls. */
function mockColorScheme(initiallyDark: boolean) {
  let dark = initiallyDark;
  const listeners = new Set<() => void>();
  vi.mocked(window.matchMedia).mockImplementation((query: string) => {
    const mql = {
      get matches() {
        return query.includes('dark') ? dark : false;
      },
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: (_type: string, cb: () => void) => listeners.add(cb),
      removeEventListener: (_type: string, cb: () => void) => listeners.delete(cb),
      dispatchEvent: () => true,
    };
    // Cast: a test double covering the members the store calls; a real MediaQueryList cannot be constructed.
    return mql as unknown as MediaQueryList;
  });
  return {
    setDark(next: boolean) {
      dark = next;
      for (const cb of listeners) cb();
    },
  };
}

function clearThemeCookie() {
  // biome-ignore lint/suspicious/noDocumentCookie: test reset of the synchronous cookie the store writes
  document.cookie = 'theme=;path=/;expires=Thu, 01 Jan 1970 00:00:00 GMT';
}

describe('theme store', () => {
  beforeEach(() => {
    clearThemeCookie();
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.style.colorScheme = '';
    document.head.innerHTML = '<meta name="theme-color" content="#000">';
  });
  afterEach(clearThemeCookie);

  it('defaults to system without a cookie', () => {
    expect(getThemePreference()).toBe('system');
  });

  it('writes the cookie the server reads, and removes it for system', () => {
    mockColorScheme(false);
    setTheme('dark');
    expect(document.cookie).toContain('theme=dark');
    expect(getThemePreference()).toBe('dark');
    setTheme('light');
    expect(getThemePreference()).toBe('light');
    setTheme('system');
    expect(document.cookie).not.toContain('theme=');
    expect(getThemePreference()).toBe('system');
  });

  it('sets data-theme, color-scheme and the theme-color meta together', () => {
    mockColorScheme(false);
    setTheme('dark');
    const root = document.documentElement;
    expect(root.getAttribute('data-theme')).toBe('dark');
    expect(root.style.colorScheme).toBe('dark');
    expect(document.querySelector('meta[name="theme-color"]')?.getAttribute('content')).toBe(
      THEME_COLOR.dark,
    );
  });

  it('resolves system through prefers-color-scheme and follows its changes', () => {
    const scheme = mockColorScheme(true);
    const { result } = renderHook(() => useTheme());
    act(() => setTheme('system'));
    expect(result.current).toBe('system');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');

    act(() => scheme.setDark(false));
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(document.documentElement.style.colorScheme).toBe('light');
  });

  it('keeps an explicit choice when the OS scheme changes', () => {
    const scheme = mockColorScheme(false);
    renderHook(() => useTheme());
    act(() => setTheme('light'));
    act(() => scheme.setDark(true));
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });

  it('updates every subscriber when another writer calls setTheme', () => {
    mockColorScheme(true);
    setTheme('dark');
    // Two subscribers stand for the nav toggle and the settings page.
    const toggle = renderHook(() => useTheme());
    const settings = renderHook(() => useTheme());
    expect(toggle.result.current).toBe('dark');

    act(() => setTheme('light'));
    expect(toggle.result.current).toBe('light');
    expect(settings.result.current).toBe('light');

    // dark -> system while the OS is dark leaves data-theme unchanged; the
    // preference still reaches subscribers.
    act(() => setTheme('dark'));
    act(() => setTheme('system'));
    expect(toggle.result.current).toBe('system');
  });
});

describe('themeInitScript', () => {
  beforeEach(() => {
    clearThemeCookie();
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.style.colorScheme = '';
  });
  afterEach(clearThemeCookie);

  it.each([
    ['light', false, 'light'],
    ['dark', false, 'dark'],
    ['system', true, 'dark'],
    ['system', false, 'light'],
    [undefined, true, 'dark'],
  ] as const)('cookie %s with OS dark=%s paints %s', (cookie, osDark, expected) => {
    mockColorScheme(osDark);
    if (cookie) {
      // biome-ignore lint/suspicious/noDocumentCookie: arranging the cookie the inline script reads
      document.cookie = `theme=${cookie};path=/`;
    }
    new Function(themeInitScript())();
    expect(document.documentElement.getAttribute('data-theme')).toBe(expected);
    expect(document.documentElement.style.colorScheme).toBe(expected);
  });
});

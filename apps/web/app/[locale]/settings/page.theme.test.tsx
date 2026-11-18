/**
 * Settings page and the nav ThemeToggle share one theme store: a choice made
 * in either control shows in the other at once.
 */

import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeToggle } from '@/components/layout/theme-toggle';
import { useCalculatorStore } from '@/lib/stores/calculator-store';
import { setTheme } from '@/lib/theme';
import en from '@/messages/en.json';
import { renderWithIntl } from '@/test/renderWithIntl';
import SettingsPage from './page';

vi.unmock('next-intl');

/** `theme.system` is requested in i18n-requests/B-webapp-06.json; pass it here until it is merged. */
const messages = { ...en, theme: { ...en.theme, system: 'system' } };

beforeEach(() => {
  // biome-ignore lint/suspicious/noDocumentCookie: test reset of the synchronous cookie the store writes
  document.cookie = 'theme=;path=/;expires=Thu, 01 Jan 1970 00:00:00 GMT';
  document.documentElement.removeAttribute('data-theme');
});

function renderBoth() {
  return renderWithIntl(
    <>
      <ThemeToggle />
      <SettingsPage />
    </>,
    { messages },
  );
}

const pressed = (name: string) => screen.getByRole('button', { name, pressed: true });

describe('Settings and ThemeToggle share the theme', () => {
  it('shows the toggle choice in Settings', async () => {
    const user = userEvent.setup();
    act(() => setTheme('light'));
    renderBoth();
    expect(pressed('Light')).toBeInTheDocument();

    // light -> dark
    await user.click(screen.getByRole('button', { name: /^Switch to dark theme/ }));
    expect(pressed('Dark')).toBeInTheDocument();
    expect(document.cookie).toContain('theme=dark');

    // dark -> system
    await user.click(screen.getByRole('button', { name: /^Switch to system theme/ }));
    expect(pressed('System')).toBeInTheDocument();
  });

  it('shows the Settings choice on the toggle and in the cookie', async () => {
    const user = userEvent.setup();
    act(() => setTheme('dark'));
    renderBoth();

    await user.click(screen.getByRole('button', { name: 'Light' }));
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(document.cookie).toContain('theme=light');
    // light's next step in the cycle is dark
    expect(screen.getByRole('button', { name: /^Switch to dark theme/ })).toBeInTheDocument();
  });
});

describe('Settings page structure and strings', () => {
  /** Sentinel strings that differ from the English copy, so they prove the page reads settings.*. */
  const sentinel = {
    ...messages,
    settings: {
      ...en.settings,
      appearanceLight: '«light»',
      appearanceDark: '«dark»',
      appearanceSystem: '«system»',
      shortcutsCommandPalette: '«palette»',
      shortcutsSwitchStats: '«stats»',
      shortcutsGlobalNote: '«note»',
      keyboardShortcuts: '«shortcuts»',
      dataEntryCount: '«{count} rows»',
    },
  };

  afterEach(() => {
    useCalculatorStore.setState((s) => ({ state: { ...s.state, history: [] } }));
  });

  it('nests no <main>, takes its strings from settings.* and uses the serif ink H1', () => {
    useCalculatorStore.setState((s) => ({
      state: {
        ...s.state,
        history: [{ id: 'h1', expression: '2+2', result: '4', timestamp: 1 }],
      },
    }));
    const { container } = renderWithIntl(<SettingsPage />, { messages: sentinel });

    // The locale layout owns <main id="main-content">; the page must not nest a second one.
    expect(container.querySelector('main')).toBeNull();

    expect(screen.getByRole('button', { name: '«light»' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '«dark»' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '«system»' })).toBeInTheDocument();
    expect(screen.getByText('«palette»')).toBeInTheDocument();
    expect(screen.getByText('«stats»')).toBeInTheDocument();
    expect(screen.getByText('«note»')).toBeInTheDocument();
    expect(screen.getByText('«1 rows»')).toBeInTheDocument();
    expect(container.querySelector('dl')).toHaveAttribute('aria-label', '«shortcuts»');

    const h1 = screen.getByRole('heading', { level: 1 });
    expect(h1).toHaveClass('font-serif', 'text-foreground');
    expect(h1.className).not.toMatch(/from-violet-|via-indigo-|to-sky-|bg-clip-text/);
  });
});

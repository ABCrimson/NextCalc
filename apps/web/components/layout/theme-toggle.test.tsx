import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next-intl', () => ({
  useTranslations: () => (key: string, values?: Record<string, string>) =>
    values ? `${key}:${Object.values(values).join(',')}` : key,
}));

import { getThemePreference, setTheme } from '@/lib/theme';
import { ThemeToggle } from './theme-toggle';

describe('ThemeToggle', () => {
  beforeEach(() => {
    // No `theme` cookie: the preference is `system`, painted dark here.
    setTheme('system');
    document.documentElement.setAttribute('data-theme', 'dark');
  });

  it('toggles on Alt+T matched by physical key, whatever the produced character', () => {
    render(<ThemeToggle />);
    // macOS Option+T yields "†"; Cyrillic layouts yield "е"
    for (const key of ['†', 'е']) {
      const before = document.documentElement.getAttribute('data-theme');
      fireEvent.keyDown(document, { key, code: 'KeyT', altKey: true });
      expect(document.documentElement.getAttribute('data-theme')).not.toBe(before);
    }
  });

  it('ignores the t key without Alt and Alt with other keys', () => {
    render(<ThemeToggle />);
    fireEvent.keyDown(document, { key: 't', code: 'KeyT' });
    fireEvent.keyDown(document, { key: 'y', code: 'KeyY', altKey: true });
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  });

  it('renders immediately (no mount gate) with a translated, enabled button that follows the theme store', async () => {
    setTheme('dark');
    render(<ThemeToggle />);
    const button = screen.getByRole('button');
    expect(button).not.toBeDisabled();
    expect(button).toHaveAttribute('aria-label', 'switchTo:system');
    // Another control (the settings page) writes the shared store.
    await act(async () => {
      setTheme('light');
    });
    expect(screen.getByRole('button')).toHaveAttribute('aria-label', 'switchTo:dark');
  });

  it('cycles light, dark, system and persists the choice in the theme cookie', () => {
    setTheme('light');
    render(<ThemeToggle />);
    const button = screen.getByRole('button');

    fireEvent.click(button);
    expect(getThemePreference()).toBe('dark');
    expect(document.cookie).toContain('theme=dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');

    fireEvent.click(button);
    expect(getThemePreference()).toBe('system');
    expect(document.cookie).not.toContain('theme=');

    fireEvent.click(button);
    expect(getThemePreference()).toBe('light');
    expect(document.cookie).toContain('theme=light');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });
});

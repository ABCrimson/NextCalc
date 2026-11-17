import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next-intl', () => ({
  useTranslations: () => (key: string, values?: Record<string, string>) =>
    values ? `${key}:${Object.values(values).join(',')}` : key,
}));

import { ThemeToggle } from './theme-toggle';

describe('ThemeToggle', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('theme', 'dark');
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

  it('renders immediately (no mount gate) with a translated, enabled button that follows data-theme', async () => {
    render(<ThemeToggle />);
    const button = screen.getByRole('button');
    expect(button).not.toBeDisabled();
    expect(button).toHaveAttribute('aria-label', 'switchTo:light');
    await act(async () => {
      document.documentElement.setAttribute('data-theme', 'light');
    });
    expect(screen.getByRole('button')).toHaveAttribute('aria-label', 'switchTo:dark');
  });

  it('persists the choice in localStorage', () => {
    render(<ThemeToggle />);
    fireEvent.click(screen.getByRole('button'));
    expect(localStorage.getItem('theme')).toBe('light');
  });
});

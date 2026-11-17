import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InstallPWA } from './install-pwa';

const DISMISSED_KEY = 'nextcalc:pwa-install-dismissed-at';

function firePrompt() {
  const event = new Event('beforeinstallprompt', { cancelable: true });
  act(() => {
    window.dispatchEvent(event);
  });
  return event;
}

describe('InstallPWA', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })) as unknown as typeof window.matchMedia;
  });

  afterEach(() => {
    window.localStorage.clear();
  });

  it('renders a non-modal complementary region, not a dialog', () => {
    render(<InstallPWA />);
    firePrompt();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('complementary')).toBeTruthy();
  });

  it('names the install button by its visible text (WCAG 2.5.3 Label in Name)', () => {
    render(<InstallPWA />);
    firePrompt();
    // The global next-intl mock echoes keys: the visible text is pwa.install.
    const install = screen.getByRole('button', { name: 'install' });
    expect(install).toHaveTextContent('install');
    expect(install).not.toHaveAttribute('aria-label');
    expect(install).toHaveAccessibleDescription('installDescription');
  });

  it('persists dismissal so the toast does not return on the next visit', () => {
    const first = render(<InstallPWA />);
    firePrompt();
    fireEvent.click(screen.getByTitle('dismissTitle'));
    expect(window.localStorage.getItem(DISMISSED_KEY)).not.toBeNull();
    first.unmount();

    render(<InstallPWA />);
    const event = firePrompt();
    expect(event.defaultPrevented).toBe(true);
    expect(screen.queryByRole('complementary')).toBeNull();
  });

  it('shows the toast again once the dismissal TTL has expired', () => {
    const thirtyOneDays = 31 * 24 * 60 * 60 * 1000;
    window.localStorage.setItem(DISMISSED_KEY, String(Date.now() - thirtyOneDays));
    render(<InstallPWA />);
    firePrompt();
    expect(screen.getByRole('complementary')).toBeTruthy();
  });

  it('hides the toast when the appinstalled event fires', () => {
    render(<InstallPWA />);
    firePrompt();
    expect(screen.getByRole('complementary')).toBeTruthy();
    act(() => {
      window.dispatchEvent(new Event('appinstalled'));
    });
    expect(screen.queryByRole('complementary')).toBeNull();
  });

  it('ignores Escape pressed outside the toast so other Escape handlers do not dismiss it', () => {
    render(<InstallPWA />);
    firePrompt();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(window.localStorage.getItem(DISMISSED_KEY)).toBeNull();
    expect(screen.getByRole('complementary')).toBeTruthy();
  });

  it('dismisses and persists when Escape is pressed while focus is inside the toast', () => {
    render(<InstallPWA />);
    firePrompt();
    fireEvent.keyDown(screen.getByTitle('dismissTitle'), { key: 'Escape' });
    expect(screen.queryByRole('complementary')).toBeNull();
    expect(window.localStorage.getItem(DISMISSED_KEY)).not.toBeNull();
  });

  it('drives motion with the CSS motion-safe variant instead of inline state', () => {
    render(<InstallPWA />);
    firePrompt();
    const card = screen.getByRole('complementary').firstElementChild as HTMLElement;
    expect(card.className).toContain('motion-safe:animate-');
    expect(card.getAttribute('style')).toBeNull();
  });
});

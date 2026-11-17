import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { push } = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock('@/i18n/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('next-intl', () => ({
  useTranslations: () => (key: string) => `t:${key}`,
}));
vi.mock('@/lib/stores/calculator-store', () => ({
  useCalculatorDispatch: () => vi.fn(),
  useCalculatorHistory: () => [],
}));

import { CommandPalette } from './command-palette';

describe('CommandPalette', () => {
  beforeEach(() => push.mockClear());

  it('names the trigger by its visible text (WCAG 2.5.3) and announces the dialog and shortcut', () => {
    render(<CommandPalette />);
    const trigger = screen.getByRole('button', { name: 't:commandPalette.triggerLabel' });
    expect(trigger).toHaveTextContent('t:commandPalette.triggerLabel');
    expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');
    expect(trigger).toHaveAttribute('aria-keyshortcuts', 'Control+K Meta+K');
  });

  it('positions and styles the dialog element itself, so it has a box of its own', async () => {
    render(<CommandPalette />);
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
    const dialog = await screen.findByRole('dialog', { name: 't:commandPalette.title' });
    expect(dialog).toHaveClass('fixed', 'left-1/2', 'top-[15vh]', 'w-[92vw]', 'rounded-2xl');
  });

  it('navigates through the locale-aware router with a locale-free href', async () => {
    render(<CommandPalette />);
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
    const item = await screen.findByRole('option', { name: /t:nav.plot/ });
    fireEvent.click(item);
    await waitFor(() => expect(push).toHaveBeenCalledWith('/plot'));
  });

  it('lists every page the navigation offers, including worksheet and settings', async () => {
    render(<CommandPalette />);
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
    for (const label of [
      't:nav.worksheet',
      't:nav.complex',
      't:nav.templates',
      't:nav.settings',
      't:nav.profile',
    ]) {
      expect(await screen.findByRole('option', { name: new RegExp(label) })).toBeTruthy();
    }
  });

  it('shows Ctrl on non-Apple platforms and the Command key on Apple platforms', () => {
    const platform = vi.spyOn(window.navigator, 'platform', 'get');
    platform.mockReturnValue('Win32');
    const win = render(<CommandPalette />);
    expect(win.container.querySelector('kbd')?.textContent).toBe('Ctrl+K');
    win.unmount();
    platform.mockReturnValue('MacIntel');
    const mac = render(<CommandPalette />);
    expect(mac.container.querySelector('kbd')?.textContent).toBe('⌘K');
    platform.mockRestore();
  });
});

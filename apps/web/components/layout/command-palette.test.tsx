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

  it('renders translated trigger text instead of English literals', () => {
    render(<CommandPalette />);
    const trigger = screen.getByRole('button', { name: 't:commandPalette.trigger' });
    expect(trigger).toHaveTextContent('t:commandPalette.triggerLabel');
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

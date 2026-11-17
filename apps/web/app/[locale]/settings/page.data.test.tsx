/**
 * Settings page: the history controls go through the calculator store, and a
 * theme change reaches the cookie the server reads.
 */

import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetCalculatorStore, useCalculatorStore } from '@/lib/stores/calculator-store';
import en from '@/messages/en.json';
import { renderWithIntl } from '@/test/renderWithIntl';
import SettingsPage from './page';

vi.unmock('next-intl');

const entry = { id: 'h1', expression: '2+2', result: '4', timestamp: 1 };

beforeEach(async () => {
  localStorage.clear();
  await cookieStore.delete({ name: 'theme', path: '/' });
  resetCalculatorStore();
});

describe('SettingsPage history', () => {
  it('clears the history through the store after a confirmation', async () => {
    const user = userEvent.setup();
    useCalculatorStore.setState((s) => ({ state: { ...s.state, history: [entry] } }));
    renderWithIntl(<SettingsPage />, { messages: en });

    await user.click(screen.getByRole('button', { name: 'Clear history' }));
    // Nothing is cleared until the dialog is confirmed
    expect(useCalculatorStore.getState().state.history).toHaveLength(1);
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Clear history' }));

    expect(useCalculatorStore.getState().state.history).toEqual([]);
    // Later writes of the store do not bring the history back
    useCalculatorStore.getState().setExpression('3+3');
    await waitFor(() => {
      const stored = JSON.parse(localStorage.getItem('calculator-storage') ?? 'null');
      expect(stored.state.history).toEqual([]);
    });
  });

  it('keeps the history when the dialog is cancelled', async () => {
    const user = userEvent.setup();
    useCalculatorStore.setState((s) => ({ state: { ...s.state, history: [entry] } }));
    renderWithIntl(<SettingsPage />, { messages: en });

    await user.click(screen.getByRole('button', { name: 'Clear history' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));

    expect(useCalculatorStore.getState().state.history).toHaveLength(1);
  });
});

describe('SettingsPage theme cookie', () => {
  it('writes the theme cookie when a theme is chosen and clears it for system', async () => {
    const user = userEvent.setup();
    renderWithIntl(<SettingsPage />, { messages: en });

    await user.click(screen.getByRole('button', { name: 'Dark' }));
    await waitFor(() => expect(document.cookie).toContain('theme=dark'));

    await user.click(screen.getByRole('button', { name: 'System' }));
    await waitFor(() => expect(document.cookie).not.toContain('theme='));
  });
});

/**
 * Settings page: the calculator defaults are the calculator's own settings.
 */

import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetCalculatorStore, useCalculatorStore } from '@/lib/stores/calculator-store';
import { renderWithIntl } from '@/test/renderWithIntl';
import SettingsPage from './page';

vi.unmock('next-intl');

const calculator = () => useCalculatorStore.getState().state;

beforeEach(() => {
  localStorage.clear();
  resetCalculatorStore();
});

describe('SettingsPage calculator defaults', () => {
  it('shows the angle and compute mode the calculator uses', () => {
    useCalculatorStore.getState().dispatch({ type: 'SET_ANGLE_MODE', payload: 'rad' });
    useCalculatorStore.getState().dispatch({ type: 'SET_MODE', payload: 'exact' });
    renderWithIntl(<SettingsPage />);

    expect(screen.getByRole('combobox', { name: 'Default angle mode' })).toHaveTextContent(
      'Radians',
    );
    expect(screen.getByRole('combobox', { name: 'Default compute mode' })).toHaveTextContent(
      'Exact',
    );
  });

  it('switches the calculator to radians and exact mode', async () => {
    const user = userEvent.setup();
    renderWithIntl(<SettingsPage />);

    await user.click(screen.getByRole('combobox', { name: 'Default angle mode' }));
    await user.click(screen.getByRole('option', { name: 'Radians' }));
    await user.click(screen.getByRole('combobox', { name: 'Default compute mode' }));
    await user.click(screen.getByRole('option', { name: 'Exact' }));

    expect(calculator().angleMode).toBe('rad');
    expect(calculator().mode).toBe('exact');
    // Saved where the calculator reads it back on the next visit
    const stored = JSON.parse(localStorage.getItem('calculator-storage') ?? 'null');
    expect(stored.state).toMatchObject({ angleMode: 'rad', mode: 'exact' });
    expect(localStorage.getItem('nextcalc-user-settings')).toBeNull();
  });

  it('has no profile fields that nothing reads', () => {
    renderWithIntl(<SettingsPage />);

    expect(screen.queryByRole('textbox', { name: 'Username' })).toBeNull();
    expect(screen.queryByRole('textbox', { name: 'Display name' })).toBeNull();
  });
});

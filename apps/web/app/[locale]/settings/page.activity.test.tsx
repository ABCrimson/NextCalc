import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Activity, type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetCalculatorStore, useCalculatorStore } from '@/lib/stores/calculator-store';
import en from '@/messages/en.json';
import { renderWithIntl } from '@/test/renderWithIntl';
import SettingsPage from './page';

vi.unmock('next-intl');

const entry = { id: 'h1', expression: '2+2', result: '4', timestamp: 1 };

beforeEach(() => {
  localStorage.clear();
  resetCalculatorStore();
});

/** The settings page as its route renders it, inside the Activity boundary a client navigation toggles. */
function Route({ mode }: { mode: 'visible' | 'hidden' }) {
  return (
    <Activity mode={mode}>
      <SettingsPage />
    </Activity>
  );
}

async function hideAndShow(rerender: (ui: ReactNode) => void): Promise<void> {
  await act(async () => {
    rerender(<Route mode="hidden" />);
  });
  await act(async () => {
    rerender(<Route mode="visible" />);
  });
}

describe('SettingsPage under Activity (spec 6.6 A4, A4 row 17)', () => {
  it('closes the clear-history confirmation when hidden and shown again', async () => {
    useCalculatorStore.setState((s) => ({ state: { ...s.state, history: [entry] } }));
    const user = userEvent.setup();
    const { rerender } = renderWithIntl(<Route mode="visible" />, { messages: en });

    await user.click(screen.getByRole('button', { name: 'Clear history' }));
    expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
    await hideAndShow(rerender);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(useCalculatorStore.getState().state.history).toHaveLength(1);
  });
});

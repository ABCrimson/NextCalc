/**
 * StatsPanel under the Activity boundary a client navigation toggles: a hide
 * clears the copy-feedback timers, so it must clear the copied marks with them.
 * The statistics come from the real engine; `next-intl` keeps the global echo
 * mock of test/setup.ts, so labels read as their keys.
 */
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Activity } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { StatsPanel } from './stats-panel';

/** The panel as its route renders it, inside the Activity boundary a client navigation toggles. */
function Route({ mode }: { mode: 'visible' | 'hidden' }) {
  return (
    <Activity mode={mode}>
      <StatsPanel />
    </Activity>
  );
}

describe('StatsPanel under Activity', () => {
  it('drops the copied mark of a statistic when hidden within two seconds of its copy', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Route mode="visible" />);

    await user.type(
      await screen.findByPlaceholderText(/manualPlaceholder/i),
      '1, 2, 3, 4, 5{Enter}',
    );
    vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
    const copy = await screen.findByLabelText(/copyStat.*mean/);
    await user.click(copy);
    await waitFor(() => expect(copy.querySelector('.lucide-check')).not.toBeNull());

    await act(async () => {
      rerender(<Route mode="hidden" />);
    });
    await act(async () => {
      rerender(<Route mode="visible" />);
    });

    expect(screen.getByLabelText(/copyStat.*mean/).querySelector('.lucide-check')).toBeNull();
  });
});

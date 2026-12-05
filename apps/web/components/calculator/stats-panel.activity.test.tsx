/**
 * StatsPanel under the Activity boundary a client navigation toggles: a hide
 * clears the copy-feedback timers, so it must clear the copied marks with them,
 * and a 'copy failed' alert must not be on screen again on return, while a
 * validation error that replaced it stays.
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

  it.each([
    ['Copy All', /copyAll/, 'button'],
    ['a statistic copy button', /copyStat.*mean/, 'label'],
  ] as const)('drops the copy-failed alert from %s on a hide', async (_name, target, kind) => {
    const user = userEvent.setup();
    const writeText = vi
      .spyOn(navigator.clipboard, 'writeText')
      .mockRejectedValue(new Error('denied'));
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const { rerender } = render(<Route mode="visible" />);

      await user.type(
        await screen.findByPlaceholderText(/manualPlaceholder/i),
        '1, 2, 3, 4, 5{Enter}',
      );
      await user.click(
        kind === 'button'
          ? await screen.findByRole('button', { name: target })
          : await screen.findByLabelText(target),
      );
      expect(await screen.findByRole('alert')).toHaveTextContent('copyFailed');

      await act(async () => {
        rerender(<Route mode="hidden" />);
      });
      await act(async () => {
        rerender(<Route mode="visible" />);
      });

      expect(screen.queryByRole('alert')).toBeNull();
    } finally {
      writeText.mockRestore();
      consoleError.mockRestore();
    }
  });

  it('keeps a validation error that replaced a copy-failed alert on a hide', async () => {
    const user = userEvent.setup();
    const writeText = vi
      .spyOn(navigator.clipboard, 'writeText')
      .mockRejectedValue(new Error('denied'));
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const { rerender } = render(<Route mode="visible" />);

      const input = await screen.findByPlaceholderText(/manualPlaceholder/i);
      await user.type(input, '1, 2, 3, 4, 5{Enter}');
      await user.click(await screen.findByRole('button', { name: /copyAll/ }));
      expect(await screen.findByRole('alert')).toHaveTextContent('copyFailed');

      await user.clear(input);
      await user.type(input, '1, x{Enter}');
      expect(await screen.findByRole('alert')).toHaveTextContent('invalidData');

      await act(async () => {
        rerender(<Route mode="hidden" />);
      });
      await act(async () => {
        rerender(<Route mode="visible" />);
      });

      expect(screen.getByRole('alert')).toHaveTextContent('invalidData');
    } finally {
      writeText.mockRestore();
      consoleError.mockRestore();
    }
  });
});

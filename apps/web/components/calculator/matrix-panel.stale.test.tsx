import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '@/test/renderWithIntl';
import { MatrixPanel } from './matrix-panel';
import { matrixPanelMessages } from './matrix-panel.test-messages';

// The global next-intl mock echoes keys; these tests render the real provider.
vi.unmock('next-intl');

// The engine import stays pending until the test releases it, so a test can
// change the matrices while an operation is in flight.
const gate = vi.hoisted(() => {
  let release: () => void = () => {};
  const opened = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { opened, release: () => release() };
});

vi.mock('@nextcalc/math-engine/matrix', async (importOriginal) => {
  await gate.opened;
  return importOriginal();
});

describe('MatrixPanel latest-request guard', () => {
  it('drops the result of an operation whose matrices changed while it ran', async () => {
    const user = userEvent.setup();
    renderWithIntl(<MatrixPanel />, { messages: { matrixPanel: matrixPanelMessages } });

    await user.click(screen.getByRole('button', { name: /transpose matrix a/i }));
    // Resize A while the engine is still loading: the pending result is for a matrix that is gone.
    fireEvent.change(screen.getByLabelText('Number of rows in matrix A'), {
      target: { value: '3' },
    });
    gate.release();

    await waitFor(() => {
      expect(
        (screen.getByRole('button', { name: /transpose matrix a/i }) as HTMLButtonElement).disabled,
      ).toBe(false);
    });
    expect(screen.queryByRole('group', { name: /result matrix/i })).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

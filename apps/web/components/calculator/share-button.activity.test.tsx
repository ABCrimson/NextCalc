import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Activity, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ShareButton } from './share-button';

const shareCalculation = vi.hoisted(() => vi.fn());

vi.mock('@apollo/client/react', () => ({ useMutation: () => [shareCalculation] }));
vi.mock('@/lib/share', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/share')>()),
  copyPermalinkUrl: async () => true,
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

/** The share control as the calculator renders it, inside the Activity boundary a client navigation toggles. */
function Route({ mode }: { mode: 'visible' | 'hidden' }) {
  return (
    <Activity mode={mode}>
      <ShareButton expression="2+2" result="4" />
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

describe('ShareButton under Activity (spec 6.6 A4, A4 row 15)', () => {
  it('closes the popover when hidden and shown again, and reopens it without a copy status', async () => {
    shareCalculation.mockResolvedValue({ data: { shareCalculation: { shortCode: 'abc123' } } });
    // happy-dom provides ClipboardItem; the stub removes it, so this case takes the writeText path.
    vi.stubGlobal('ClipboardItem', undefined);
    const user = userEvent.setup();
    const { rerender } = render(<Route mode="visible" />);

    await user.click(screen.getByRole('button', { name: 'triggerLabel' }));
    await user.click(await screen.findByRole('button', { name: 'copyLabel' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'copiedLabel' })).toBeTruthy());

    // The hide clears the 2.5 s reset timer; the popover must be closed after the return. Reopening runs handleOpenChange, which also sets the status to idle, so the last assertion guards the reopened state, not the cleanup.
    await hideAndShow(rerender);
    expect(screen.queryByText('heading')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'triggerLabel' }));
    expect(await screen.findByRole('button', { name: 'copyLabel' })).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});

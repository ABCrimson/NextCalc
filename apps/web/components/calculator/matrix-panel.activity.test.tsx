import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Activity, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '@/test/renderWithIntl';
import { MatrixPanel } from './matrix-panel';
import { matrixPanelMessages } from './matrix-panel.test-messages';

// The global next-intl mock echoes keys; these tests render the real provider.
vi.unmock('next-intl');

/** The matrix page as the route renders it, inside the Activity boundary a client navigation toggles. */
function Route({ mode }: { mode: 'visible' | 'hidden' }) {
  return (
    <Activity mode={mode}>
      <MatrixPanel />
    </Activity>
  );
}

function renderRoute() {
  return renderWithIntl(<Route mode="visible" />, {
    messages: { matrixPanel: matrixPanelMessages },
  });
}

async function hideAndShow(rerender: (ui: ReactNode) => void): Promise<void> {
  await act(async () => {
    rerender(<Route mode="hidden" />);
  });
  await act(async () => {
    rerender(<Route mode="visible" />);
  });
}

describe('MatrixPanel under Activity (preserving-ui-state.md, transient UI resets on hide)', () => {
  it('drops the copied check mark when hidden inside its 2 s window', async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    const { rerender, container } = renderRoute();

    await user.click(screen.getByRole('button', { name: /determinant of a/i }));
    await user.click(await screen.findByRole('button', { name: /copy result to clipboard/i }));
    await waitFor(() => expect(container.querySelector('.lucide-check')).not.toBeNull());

    await hideAndShow(rerender);
    expect(container.querySelector('.lucide-check')).toBeNull();
  });

  it('drops a copy failure when hidden', async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'));
    const { rerender } = renderRoute();

    await user.click(screen.getByRole('button', { name: /determinant of a/i }));
    await user.click(await screen.findByRole('button', { name: /copy result to clipboard/i }));
    expect((await screen.findByRole('alert')).textContent).toContain('Failed to copy to clipboard');

    await hideAndShow(rerender);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('closes an open preset menu when hidden', async () => {
    const user = userEvent.setup();
    const { rerender } = renderRoute();

    await user.click(screen.getByRole('button', { name: 'Matrix A preset options' }));
    expect(await screen.findByRole('menu')).toBeInTheDocument();

    await hideAndShow(rerender);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('closes an open result menu when hidden', async () => {
    const user = userEvent.setup();
    const { rerender } = renderRoute();

    await user.click(screen.getByRole('button', { name: /transpose matrix a/i }));
    await user.click(await screen.findByRole('button', { name: 'Result options' }));
    expect(await screen.findByRole('menu')).toBeInTheDocument();

    await hideAndShow(rerender);
    expect(screen.queryByRole('menu')).toBeNull();
  });
});

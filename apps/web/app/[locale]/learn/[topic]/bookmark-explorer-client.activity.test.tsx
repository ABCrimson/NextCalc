/**
 * The bookmark toggle's error under Activity: hiding the page dismisses the error on screen, by
 * result identity, so the next toggle in flight never brings it back, and a result that settles
 * while the page is hidden, or after the return, still shows.
 */

import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Activity, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { ToggleBookmarkResult } from '@/lib/actions/learn';
import type { ActionResult } from '@/lib/actions/types';
import { BookmarkExplorerClient } from './bookmark-explorer-client';

const { toggleBookmark } = vi.hoisted(() => ({ toggleBookmark: vi.fn() }));

vi.mock('@/lib/actions/learn', () => ({ toggleBookmark }));

vi.mock('@/components/math/knowledge-explorer', () => ({
  KnowledgeExplorer: ({ onToggleBookmark }: { onToggleBookmark: (id: string) => void }) => (
    <button type="button" onClick={() => onToggleBookmark('def-1')}>
      toggle
    </button>
  ),
}));

type ToggleResult = ActionResult<ToggleBookmarkResult>;

/** Each toggle returns a promise the test settles, in dispatch order. */
function pendingToggles() {
  const pending: Array<(result: ToggleResult) => void> = [];
  toggleBookmark.mockImplementation(
    () =>
      new Promise<ToggleResult>((resolve) => {
        pending.push(resolve);
      }),
  );
  return async (index: number, result: ToggleResult) => {
    await act(async () => {
      pending[index]?.(result);
    });
  };
}

/** The client as the learn route renders it, inside the Activity boundary a client navigation toggles. */
function Route({ mode }: { mode: 'visible' | 'hidden' }) {
  return (
    <Activity mode={mode}>
      <BookmarkExplorerClient definitions={[]} bookmarkedIds={[]} />
    </Activity>
  );
}

async function hideAndShow(rerender: (ui: ReactNode) => void) {
  await act(async () => {
    rerender(<Route mode="hidden" />);
  });
  await act(async () => {
    rerender(<Route mode="visible" />);
  });
}

describe('BookmarkExplorerClient under Activity', () => {
  it('does not bring back a dismissed error while the next toggle is in flight, and shows the next error', async () => {
    const user = userEvent.setup();
    const settle = pendingToggles();
    const { rerender } = render(<Route mode="visible" />);

    await user.click(screen.getByRole('button', { name: 'toggle' }));
    await settle(0, { success: false, error: 'First failure' });
    expect(screen.getByRole('alert')).toHaveTextContent('First failure');

    await hideAndShow(rerender);
    expect(screen.queryByRole('alert')).toBeNull();

    // The next toggle is in flight: its own result is not in yet, so no alert shows
    await user.click(screen.getByRole('button', { name: 'toggle' }));
    expect(toggleBookmark).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).toBeNull();

    await settle(1, { success: false, error: 'Second failure' });
    expect(screen.getByRole('alert')).toHaveTextContent('Second failure');
  });

  it('shows an error that settles while the page is hidden on return, once', async () => {
    const user = userEvent.setup();
    const settle = pendingToggles();
    const { rerender } = render(<Route mode="visible" />);

    await user.click(screen.getByRole('button', { name: 'toggle' }));
    await act(async () => {
      rerender(<Route mode="hidden" />);
    });
    await settle(0, { success: false, error: 'Hidden failure' });
    await act(async () => {
      rerender(<Route mode="visible" />);
    });
    expect(screen.getByRole('alert')).toHaveTextContent('Hidden failure');

    await hideAndShow(rerender);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows an error that settles after the return, while the reveal waits for it', async () => {
    const user = userEvent.setup();
    const settle = pendingToggles();
    const { rerender } = render(<Route mode="visible" />);

    await user.click(screen.getByRole('button', { name: 'toggle' }));
    await hideAndShow(rerender);
    // React holds the reveal while the toggle's transition is in flight: the subtree stays display: none
    expect(screen.queryByRole('button', { name: 'toggle' })).toBeNull();
    await settle(0, { success: false, error: 'Late failure' });
    expect(screen.getByRole('button', { name: 'toggle' })).toBeVisible();
    expect(screen.getByRole('alert')).toHaveTextContent('Late failure');
  });
});

import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BookmarkExplorerClient } from './bookmark-explorer-client';

const { toggleBookmark } = vi.hoisted(() => ({ toggleBookmark: vi.fn() }));

vi.mock('@/app/actions/learn', () => ({ toggleBookmark }));

vi.mock('@/components/math/knowledge-explorer', () => ({
  KnowledgeExplorer: ({
    bookmarkedIds,
    onToggleBookmark,
  }: {
    bookmarkedIds: string[];
    onToggleBookmark: (id: string) => void;
  }) => (
    <button type="button" onClick={() => onToggleBookmark('def-1')}>
      toggle [{bookmarkedIds.join(',')}]
    </button>
  ),
}));

afterEach(() => {
  vi.restoreAllMocks();
  toggleBookmark.mockReset();
});

describe('BookmarkExplorerClient', () => {
  it('dispatches the toggle inside a transition without React warnings and keeps the optimistic id while pending', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    let resolveAction: (value: unknown) => void = () => {};
    toggleBookmark.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveAction = resolve;
        }),
    );

    render(<BookmarkExplorerClient definitions={[]} bookmarkedIds={[]} />);
    await userEvent.click(screen.getByRole('button'));

    expect(screen.getByRole('button').textContent).toBe('toggle [def-1]');
    expect(toggleBookmark).toHaveBeenCalledTimes(1);
    const fd = toggleBookmark.mock.calls[0]?.[1] as FormData;
    expect(fd.get('definitionId')).toBe('def-1');

    await act(async () => {
      resolveAction({ success: true, data: { isBookmarked: true } });
    });
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('renders the action error when the toggle fails', async () => {
    toggleBookmark.mockResolvedValue({ success: false, error: 'Sign in to save bookmarks' });

    render(<BookmarkExplorerClient definitions={[]} bookmarkedIds={[]} />);
    expect(screen.queryByRole('alert')).toBeNull();
    await userEvent.click(screen.getByRole('button'));

    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toBe('Sign in to save bookmarks'),
    );
  });
});

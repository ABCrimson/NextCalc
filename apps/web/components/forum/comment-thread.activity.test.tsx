import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Activity, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

interface MutationOptions {
  onCompleted?: () => void;
  onError?: (error: Error) => void;
}

const options: Record<string, MutationOptions> = {};
const mutate = vi.hoisted(() => vi.fn());

vi.mock('@apollo/client/react', () => ({
  useMutation: (doc: string, opts: MutationOptions) => {
    options[doc] = opts;
    return [mutate, { loading: false }];
  },
}));
vi.mock('next-intl', () => ({
  useTranslations: () => (key: string) => key,
  useFormatter: () => ({ relativeTime: () => 'now', dateTime: () => 'date' }),
}));
vi.mock('motion/react', async () => (await import('@/test/mocks/motion')).motionMock);
vi.mock('@/lib/auth/hooks', () => ({
  useSession: () => ({ status: 'authenticated', session: { user: { id: 'me' } } }),
}));
vi.mock('@/lib/graphql/generated', () => ({ useFragment: (_doc: unknown, v: unknown) => v }));
vi.mock('@/lib/graphql/generated/graphql', () => ({ UserSummaryFragmentDoc: {} }));
vi.mock('@/lib/graphql/forum-operations', () => ({
  CREATE_COMMENT_MUTATION: 'create',
  DELETE_COMMENT_MUTATION: 'delete',
}));
vi.mock('@/components/forum/upvote-button', () => ({ UpvoteButton: () => null }));

import type { CommentNode } from '@/components/forum/forum-shared';
import { CommentThread } from './comment-thread';

const comments = [
  {
    id: 'c1',
    content: 'Hello',
    createdAt: '2026-01-01T00:00:00.000Z',
    upvoteCount: 0,
    hasUpvoted: false,
    user: { id: 'me', name: 'Me', image: null },
    parent: null,
    replies: [],
  },
] as unknown as CommentNode[];

/** The comment thread as the post page renders it, inside the Activity boundary a client navigation toggles. */
function Route({ mode }: { mode: 'visible' | 'hidden' }) {
  return (
    <Activity mode={mode}>
      <CommentThread comments={comments} postId="p1" onCommentAdded={vi.fn()} />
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

describe('CommentThread under Activity (spec 6.6 A4, A4 row 18)', () => {
  it('drops a failed delete message and keeps a typed reply when hidden and shown again', async () => {
    // The delete fails: useMutation's onError fires, as Apollo fires it for a failed call, and
    // the call's promise resolves with the error (errorPolicy 'all').
    mutate.mockImplementation(async () => {
      const error = new Error('Failed to fetch');
      options['delete']?.onError?.(error);
      return { data: undefined, error };
    });
    const user = userEvent.setup();
    const { rerender } = render(<Route mode="visible" />);

    await user.click(screen.getByRole('button', { name: /reply/ }));
    await user.type(screen.getByPlaceholderText('Write a reply...'), 'My reply');
    await user.click(screen.getByRole('button', { name: /Delete/ }));
    await user.click(screen.getByRole('button', { name: /Confirm Delete/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('deleteCommentFailed');

    await hideAndShow(rerender);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText('Write a reply...')).toHaveValue('My reply');
  });

  it('closes the inline delete confirmation when hidden and shown again', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Route mode="visible" />);

    await user.click(screen.getByRole('button', { name: /Delete/ }));
    expect(screen.getByRole('button', { name: /Confirm Delete/ })).toBeInTheDocument();

    await hideAndShow(rerender);
    expect(screen.queryByRole('button', { name: /Confirm Delete/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Delete/ })).toBeInTheDocument();
  });
});

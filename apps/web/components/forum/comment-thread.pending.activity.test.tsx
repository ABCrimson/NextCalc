import { ApolloClient, ApolloLink, InMemoryCache } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Activity, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

// The real useMutation: the client's `mutate` is stubbed per case. Its stub is cast to `never`
// because it stands in for the generic `mutate`, whose result type it cannot name.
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
  CREATE_COMMENT_MUTATION: {},
  DELETE_COMMENT_MUTATION: {},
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

const client = new ApolloClient({ cache: new InMemoryCache(), link: ApolloLink.empty() });

/** The thread as the post page renders it, inside the Activity boundary a navigation toggles. */
function Route({ mode }: { mode: 'visible' | 'hidden' }) {
  return (
    <ApolloProvider client={client}>
      <Activity mode={mode}>
        <CommentThread comments={comments} postId="p1" onCommentAdded={vi.fn()} />
      </Activity>
    </ApolloProvider>
  );
}

/** Hides the page, settles the mutation while it is hidden, then shows the page again. */
async function settleWhileHidden(
  rerender: (ui: ReactNode) => void,
  settle: () => void,
): Promise<void> {
  await act(async () => {
    rerender(<Route mode="hidden" />);
  });
  await act(async () => {
    settle();
  });
  await act(async () => {
    rerender(<Route mode="visible" />);
  });
}

describe('CommentThread under Activity: a mutation that settles while hidden (X1)', () => {
  it('enables the reply button again on return after a reply posted while hidden', async () => {
    const pending = Promise.withResolvers<unknown>();
    vi.spyOn(client, 'mutate').mockReturnValue(pending.promise as never);
    const user = userEvent.setup();
    const { rerender } = render(<Route mode="visible" />);

    await user.click(screen.getByRole('button', { name: /reply/ }));
    await user.type(screen.getByPlaceholderText('Write a reply...'), 'My reply');
    // The last "reply" button is the open form's submit; getAllByRole throws when there is none.
    await user.click(screen.getAllByRole('button', { name: /reply/ }).at(-1) as HTMLElement);

    await settleWhileHidden(rerender, () =>
      pending.resolve({ data: { createComment: { id: 'r1' } } }),
    );

    await user.click(screen.getByRole('button', { name: /reply/ }));
    await user.type(screen.getByPlaceholderText('Write a reply...'), 'Again');
    expect(screen.getAllByRole('button', { name: /reply/ }).at(-1)).toBeEnabled();
  });

  it('enables Delete again on return after a delete that failed while hidden', async () => {
    const pending = Promise.withResolvers<unknown>();
    vi.spyOn(client, 'mutate').mockReturnValue(pending.promise as never);
    const user = userEvent.setup();
    const { rerender } = render(<Route mode="visible" />);

    await user.click(screen.getByRole('button', { name: /Delete/ }));
    await user.click(screen.getByRole('button', { name: /Confirm Delete/ }));
    expect(screen.getByRole('button', { name: /Delete/ })).toBeDisabled();

    await settleWhileHidden(rerender, () =>
      pending.resolve({ data: undefined, error: new Error('Failed to fetch') }),
    );

    expect(screen.getByRole('button', { name: /Delete/ })).toBeEnabled();
  });
});

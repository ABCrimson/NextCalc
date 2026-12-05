import { ApolloClient, ApolloLink, InMemoryCache } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Activity } from 'react';
import { describe, expect, it, vi } from 'vitest';

// The real useMutation: only the post query is stubbed.
vi.mock('@apollo/client/react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@apollo/client/react')>()),
  useSuspenseQuery: () => ({ data: { forumPost: post }, error: undefined, refetch: vi.fn() }),
}));
vi.mock('next-intl', () => ({
  useTranslations: () => (key: string) => key,
  useLocale: () => 'en',
  useFormatter: () => ({
    number: (n: number) => String(n),
    relativeTime: () => 'now',
    dateTime: () => 'date',
  }),
}));
vi.mock('motion/react', async () => (await import('@/test/mocks/motion')).motionMock);
vi.mock('@/lib/auth/hooks', () => ({ useSession: () => ({ status: 'authenticated' }) }));
vi.mock('@/lib/graphql/generated', () => ({ useFragment: (_doc: unknown, v: unknown) => v }));
vi.mock('@/lib/graphql/generated/graphql', () => ({ UserSummaryFragmentDoc: {} }));
vi.mock('@/lib/graphql/forum-operations', () => ({
  CREATE_COMMENT_MUTATION: {},
  FORUM_POST_QUERY: {},
}));
vi.mock('@/components/forum/comment-thread', () => ({ CommentThread: () => null }));
vi.mock('@/components/forum/upvote-button', () => ({ UpvoteButton: () => null }));
vi.mock('@/components/forum/post-card', () => ({ TagPill: () => null }));

import { PostDetailClient } from './post-detail-client';

const post = {
  id: 'p1',
  title: 'Post',
  content: 'Body',
  tags: [],
  views: 3,
  isPinned: false,
  isClosed: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  commentCount: 0,
  upvoteCount: 0,
  hasUpvoted: false,
  comments: [],
  user: {
    id: 'u1',
    name: 'Ada',
    image: null,
    role: 'USER',
    bio: null,
    createdAt: '2025-01-01T00:00:00.000Z',
  },
};

const client = new ApolloClient({ cache: new InMemoryCache(), link: ApolloLink.empty() });

/** The post page as its route renders it, inside the Activity boundary a navigation toggles. */
function Route({ mode }: { mode: 'visible' | 'hidden' }) {
  return (
    <ApolloProvider client={client}>
      <Activity mode={mode}>
        <PostDetailClient id="p1" />
      </Activity>
    </ApolloProvider>
  );
}

describe('PostDetailClient under Activity: a comment that settles while hidden (V1)', () => {
  it('enables the comment button again on return', async () => {
    const pending = Promise.withResolvers<unknown>();
    // `never`: the stub stands in for the generic `mutate`, whose result type it cannot name.
    vi.spyOn(client, 'mutate').mockReturnValue(pending.promise as never);
    const user = userEvent.setup();
    const { rerender } = render(<Route mode="visible" />);

    await user.type(screen.getByPlaceholderText('commentPlaceholder'), 'Hello');
    await user.click(screen.getByRole('button', { name: 'comment' }));
    expect(screen.getByRole('button', { name: 'comment' })).toBeDisabled();

    await act(async () => {
      rerender(<Route mode="hidden" />);
    });
    await act(async () => {
      pending.resolve({ data: { createComment: { id: 'c1' } } });
    });
    await act(async () => {
      rerender(<Route mode="visible" />);
    });

    expect(screen.getByPlaceholderText('commentPlaceholder')).toHaveValue('');
    await user.type(screen.getByPlaceholderText('commentPlaceholder'), 'Again');
    expect(screen.getByRole('button', { name: 'comment' })).toBeEnabled();
  });
});

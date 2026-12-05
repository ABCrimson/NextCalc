import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Activity, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

const createComment = vi.hoisted(() => vi.fn());

vi.mock('@apollo/client/react', () => ({
  useMutation: () => [createComment, { loading: false }],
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

/** The post page as its route renders it, inside the Activity boundary a client navigation toggles. */
function Route({ mode }: { mode: 'visible' | 'hidden' }) {
  return (
    <Activity mode={mode}>
      <PostDetailClient id="p1" />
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

describe('PostDetailClient under Activity (spec 6.6 A4, A4 row 16)', () => {
  it('drops a failed comment message and keeps the draft when hidden and shown again', async () => {
    createComment.mockResolvedValue({ error: new Error('Failed to fetch') });
    const user = userEvent.setup();
    const { rerender } = render(<Route mode="visible" />);

    await user.type(screen.getByPlaceholderText('commentPlaceholder'), 'My draft');
    await user.click(screen.getByRole('button', { name: 'comment' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('commentError');

    await hideAndShow(rerender);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText('commentPlaceholder')).toHaveValue('My draft');
  });
});

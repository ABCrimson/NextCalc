import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const createComment = vi.fn();
const refetch = vi.fn();
const fixture = vi.hoisted(() => ({
  isClosed: false,
  comments: [] as unknown[],
  threadProps: null as null | Record<string, unknown>,
}));

vi.mock('@apollo/client/react', () => ({
  useMutation: () => [createComment, { loading: false }],
  useSuspenseQuery: () => ({
    data: {
      forumPost: {
        id: 'p1',
        title: 'Post',
        content: 'Body',
        tags: [],
        views: 3,
        isPinned: false,
        isClosed: fixture.isClosed,
        createdAt: '2026-01-01T00:00:00.000Z',
        commentCount: 0,
        upvoteCount: 0,
        hasUpvoted: false,
        user: {
          id: 'u1',
          name: 'Ada',
          image: null,
          role: 'USER',
          bio: null,
          createdAt: '2025-01-01T00:00:00.000Z',
        },
        comments: fixture.comments,
      },
    },
    error: undefined,
    refetch,
  }),
}));
vi.mock('next-intl', () => ({
  useTranslations: () => (key: string) => key,
  useFormatter: () => ({
    number: (n: number) => String(n),
    relativeTime: () => 'now',
    dateTime: () => 'date',
  }),
}));
vi.mock('motion/react', async () => (await import('../motion-mock')).motionMock);
vi.mock('@/i18n/navigation', () => ({
  Link: ({ children, href }: { children: never; href: string }) => <a href={href}>{children}</a>,
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock('@/lib/auth/hooks', () => ({ useSession: () => ({ status: 'authenticated' }) }));
vi.mock('@/lib/graphql/generated', () => ({ useFragment: (_doc: unknown, v: unknown) => v }));
vi.mock('@/lib/graphql/generated/graphql', () => ({ UserSummaryFragmentDoc: {} }));
vi.mock('@/lib/graphql/forum-operations', () => ({
  CREATE_COMMENT_MUTATION: {},
  FORUM_POST_QUERY: {},
}));
vi.mock('@/components/forum/comment-thread', () => ({
  CommentThread: (p: Record<string, unknown>) => {
    fixture.threadProps = p;
    return null;
  },
}));
vi.mock('@/components/forum/forum-background', () => ({ ForumBackground: () => null }));
vi.mock('@/components/forum/upvote-button', () => ({ UpvoteButton: () => null }));
vi.mock('@/components/forum/post-card', () => ({ TagPill: () => null }));

import { PostDetailClient } from './post-detail-client';

function submitDraft() {
  render(<PostDetailClient id="p1" />);
  fireEvent.change(screen.getByPlaceholderText('commentPlaceholder'), {
    target: { value: 'hello' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'comment' }));
}

describe('PostDetailClient comment submission', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fixture.isClosed = false;
    fixture.comments = [];
    fixture.threadProps = null;
  });

  it('shows an alert and keeps the draft when the mutation throws', async () => {
    createComment.mockRejectedValueOnce(new Error('network'));
    submitDraft();
    expect(await screen.findByRole('alert')).toHaveTextContent('commentError');
    expect(screen.getByPlaceholderText('commentPlaceholder')).toHaveValue('hello');
    expect(refetch).not.toHaveBeenCalled();
  });

  it('shows an alert and keeps the draft when a transport error resolves with result.error', async () => {
    createComment.mockResolvedValueOnce({ data: undefined, error: new Error('Failed to fetch') });
    submitDraft();
    expect(await screen.findByRole('alert')).toHaveTextContent('commentError');
    expect(screen.getByPlaceholderText('commentPlaceholder')).toHaveValue('hello');
    expect(refetch).not.toHaveBeenCalled();
  });

  it('shows an alert when GraphQL errors resolve under errorPolicy all', async () => {
    createComment.mockResolvedValueOnce({ data: undefined, error: new Error('gql') });
    submitDraft();
    expect(await screen.findByRole('alert')).toHaveTextContent('commentError');
    expect(refetch).not.toHaveBeenCalled();
  });

  it('clears the draft and refetches on success', async () => {
    createComment.mockResolvedValueOnce({ data: { createComment: { id: 'c1' } } });
    submitDraft();
    await waitFor(() => expect(refetch).toHaveBeenCalled());
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByPlaceholderText('commentPlaceholder')).toHaveValue('');
  });

  it('passes the closed state of the post to the comment thread', () => {
    fixture.isClosed = true;
    fixture.comments = [{ id: 'c1' }];
    render(<PostDetailClient id="p1" />);
    expect(fixture.threadProps?.['isClosed']).toBe(true);
  });
});

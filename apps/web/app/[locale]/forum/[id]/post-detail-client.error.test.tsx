import { CombinedGraphQLErrors } from '@apollo/client';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const refetch = vi.fn();
let queryResult: { data: unknown; error: unknown };

vi.mock('@apollo/client/react', () => ({
  useMutation: () => [vi.fn(), { loading: false }],
  useSuspenseQuery: () => ({ ...queryResult, refetch }),
}));
vi.mock('next-intl', () => ({
  useTranslations: () => (key: string) => key,
  useLocale: () => 'fr',
  useFormatter: () => ({
    number: (n: number) => String(n),
    relativeTime: () => 'now',
    dateTime: () => 'date',
  }),
}));
vi.mock('motion/react', async () => (await import('../../../../test/mocks/motion')).motionMock);
vi.mock('@/i18n/navigation', () => ({
  Link: ({ children, href }: { children: never; href: string }) => <a href={href}>{children}</a>,
  useRouter: () => ({ push: vi.fn() }),
  getPathname: ({ href, locale }: { href: string; locale: string }) => `/${locale}${href}`,
}));
vi.mock('@/lib/auth/hooks', () => ({ useSession: () => ({ status: 'authenticated' }) }));
vi.mock('@/lib/graphql/generated', () => ({ useFragment: (_doc: unknown, v: unknown) => v }));
vi.mock('@/lib/graphql/generated/graphql', () => ({ UserSummaryFragmentDoc: {} }));
vi.mock('@/lib/graphql/forum-operations', () => ({
  CREATE_COMMENT_MUTATION: {},
  FORUM_POST_QUERY: {},
}));
vi.mock('@/components/forum/comment-thread', () => ({ CommentThread: () => null }));
vi.mock('@/components/forum/forum-background', () => ({ ForumBackground: () => null }));
vi.mock('@/components/forum/upvote-button', () => ({ UpvoteButton: () => null }));
vi.mock('@/components/forum/post-card', () => ({ TagPill: () => null }));

import { PostDetailClient } from './post-detail-client';

const basePost = {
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
};

describe('PostDetailClient error and author states', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows a load error with a retry that refetches, not the not-found copy', () => {
    queryResult = { data: undefined, error: new Error('Failed to fetch') };
    render(<PostDetailClient id="p1" />);
    expect(screen.getByText('postLoadError')).toBeTruthy();
    // Body text on the bg-destructive/10 panel is foreground ink (globals.test.ts proves the ratio).
    expect(screen.getByText('postLoadError')).toHaveClass('text-foreground');
    expect(screen.queryByText('postNotFound')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'retry' }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it('shows the not-found copy for a NOT_FOUND GraphQL error, without retry', () => {
    queryResult = {
      data: undefined,
      error: new CombinedGraphQLErrors({
        data: null,
        errors: [{ message: 'ForumPost not found', extensions: { code: 'NOT_FOUND' } }],
      }),
    };
    render(<PostDetailClient id="p1" />);
    expect(screen.getByText('postNotFound')).toBeTruthy();
    expect(screen.getByText('postNotFound')).toHaveClass('text-foreground');
    expect(screen.queryByText('postLoadError')).toBeNull();
    expect(screen.queryByRole('button', { name: 'retry' })).toBeNull();
  });

  it('shows the load error for a non-NOT_FOUND GraphQL error', () => {
    queryResult = {
      data: undefined,
      error: new CombinedGraphQLErrors({
        data: null,
        errors: [{ message: 'boom', extensions: { code: 'INTERNAL_SERVER_ERROR' } }],
      }),
    };
    render(<PostDetailClient id="p1" />);
    expect(screen.getByText('postLoadError')).toBeTruthy();
    expect(screen.queryByText('postNotFound')).toBeNull();
  });

  it('still shows the not-found copy when the post is null without an error', () => {
    queryResult = { data: { forumPost: null }, error: undefined };
    render(<PostDetailClient id="p1" />);
    expect(screen.getByText('postNotFound')).toBeTruthy();
    expect(screen.queryByText('postLoadError')).toBeNull();
  });

  it('renders the author as plain text when there is no author id', () => {
    queryResult = {
      data: {
        forumPost: {
          ...basePost,
          user: {
            id: '',
            name: 'Ghost',
            image: null,
            role: 'USER',
            bio: null,
            createdAt: '2025-01-01T00:00:00.000Z',
          },
        },
      },
      error: undefined,
    };
    render(<PostDetailClient id="p1" />);
    expect(screen.getByText('Ghost')).toBeTruthy();
    expect(document.querySelector('a[href^="/forum/user/"]')).toBeNull();
  });

  it('links the author when an id is present', () => {
    queryResult = {
      data: {
        forumPost: {
          ...basePost,
          user: {
            id: 'u1',
            name: 'Ada',
            image: null,
            role: 'USER',
            bio: null,
            createdAt: '2025-01-01T00:00:00.000Z',
          },
        },
      },
      error: undefined,
    };
    render(<PostDetailClient id="p1" />);
    expect(document.querySelector('a[href="/forum/user/u1"]')).not.toBeNull();
  });
});

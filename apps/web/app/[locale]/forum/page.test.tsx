import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => ({ push: vi.fn(), status: 'authenticated' }));

vi.mock('@apollo/client/react', () => ({
  useQuery: () => ({
    data: {
      forumPosts: {
        nodes: [],
        pageInfo: {
          hasNextPage: false,
          hasPreviousPage: false,
          totalCount: 0,
          currentPage: 1,
          totalPages: 1,
        },
      },
    },
    loading: false,
    error: undefined,
    fetchMore: vi.fn(),
  }),
}));
vi.mock('next-intl', () => ({
  useTranslations: () => (key: string) => key,
  useLocale: () => 'de',
}));
vi.mock('motion/react', async () => (await import('../../../test/mocks/motion')).motionMock);
vi.mock('@/i18n/navigation', () => ({
  Link: ({ children, href }: { children: never; href: string }) => <a href={href}>{children}</a>,
  useRouter: () => ({ push: nav.push }),
  getPathname: ({ href, locale }: { href: string; locale: string }) => `/${locale}${href}`,
}));
vi.mock('@/lib/auth/hooks', () => ({ useSession: () => ({ status: nav.status }) }));
vi.mock('@/lib/graphql/generated', () => ({ useFragment: (_doc: unknown, v: unknown) => v }));
vi.mock('@/lib/graphql/generated/graphql', () => ({ UserSummaryFragmentDoc: {} }));
vi.mock('@/lib/graphql/forum-operations', () => ({ FORUM_POSTS_QUERY: {} }));
vi.mock('@/components/forum/forum-background', () => ({ ForumBackground: () => null }));
vi.mock('@/components/forum/post-card', () => ({ PostCard: () => null, TagPill: () => null }));

import ForumPage from './page';

describe('ForumPage accessibility and honesty', () => {
  it('labels the search field and exposes sort state with aria-pressed', () => {
    render(<ForumPage />);
    expect(screen.getByRole('searchbox', { name: 'search' })).toBeInTheDocument();

    const group = screen.getByRole('group', { name: 'sortLabel' });
    const hot = screen.getByRole('button', { name: 'sort.hot' });
    const top = screen.getByRole('button', { name: 'sort.top' });
    expect(group).toContainElement(hot);
    expect(hot).toHaveAttribute('aria-pressed', 'true');
    expect(top).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(top);
    expect(top).toHaveAttribute('aria-pressed', 'true');
    expect(hot).toHaveAttribute('aria-pressed', 'false');
  });

  it('labels loaded-page aggregates and shows no fake real-time badge', () => {
    render(<ForumPage />);
    expect(screen.getByText('contributorsLoaded')).toBeInTheDocument();
    expect(screen.getByText('repliesLoaded')).toBeInTheDocument();
    expect(screen.queryByText('realTime')).toBeNull();
  });
});

describe('ForumPage new post', () => {
  beforeEach(() => {
    nav.status = 'authenticated';
  });

  it('sends a signed-out user to sign in with a callback in their own locale', () => {
    nav.status = 'unauthenticated';
    render(<ForumPage />);
    fireEvent.click(screen.getByRole('button', { name: 'newPost' }));
    expect(nav.push).toHaveBeenCalledWith(
      `/auth/signin?callbackUrl=${encodeURIComponent('/de/forum/new')}`,
    );
  });

  it('opens the editor directly for a signed-in user', () => {
    render(<ForumPage />);
    fireEvent.click(screen.getByRole('button', { name: 'newPost' }));
    expect(nav.push).toHaveBeenCalledWith('/forum/new');
  });
});

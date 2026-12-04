import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const push = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => {
    throw new Error('post-card must use the locale-aware router from @/i18n/navigation');
  },
}));
vi.mock('@/i18n/navigation', () => ({
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
  useRouter: () => ({ push }),
}));
vi.mock('next-intl', () => ({
  useFormatter: () => ({
    number: (n: number) => String(n),
    relativeTime: () => 'now',
    dateTime: () => 'date',
  }),
}));
vi.mock('motion/react', async () => (await import('@/test/mocks/motion')).motionMock);
vi.mock('@/lib/graphql/generated', () => ({ useFragment: (_doc: unknown, v: unknown) => v }));
vi.mock('@/lib/graphql/generated/graphql', () => ({ UserSummaryFragmentDoc: {} }));
vi.mock('@/components/forum/upvote-button', () => ({ UpvoteButton: () => null }));

import type { ForumPostNode } from '@/components/forum/forum-shared';
import { makeFragmentData } from '@/lib/graphql/generated/fragment-masking';
import { UserSummaryFragmentDoc } from '@/lib/graphql/generated/graphql';
import { PostCard } from './post-card';

const post: ForumPostNode = {
  id: 'p1',
  title: 'A post',
  content: 'Body text',
  tags: ['calculus'],
  views: 3,
  isPinned: false,
  isClosed: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  upvoteCount: 0,
  hasUpvoted: false,
  user: makeFragmentData({ id: 'u1', name: 'Ada', image: null }, UserSummaryFragmentDoc),
  commentCount: 0,
};

describe('PostCard', () => {
  it('navigates with the locale-aware router', () => {
    render(<PostCard post={post} index={0} />);
    fireEvent.click(screen.getByRole('article'));
    expect(push).toHaveBeenCalledWith('/forum/p1');
  });

  it('themes its background through classes, not a dark-only inline colour', () => {
    render(<PostCard post={post} index={0} />);
    const card = screen.getByRole('article');
    expect(card.getAttribute('style') ?? '').not.toContain('oklch(0.20');
    expect(card.className).toContain('dark:bg-');
    expect(card.style.getPropertyValue('--post-hue')).not.toBe('');
  });

  it('renders its creation time as a <time> element with the ISO instant', () => {
    const { container } = render(<PostCard post={post} index={0} />);
    const time = container.querySelector(
      `time[datetime="${new Date(post.createdAt).toISOString()}"]`,
    );
    expect(time).not.toBeNull();
    expect(time?.textContent).toBe('now');
  });
});

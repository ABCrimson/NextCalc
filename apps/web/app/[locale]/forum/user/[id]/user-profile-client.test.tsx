import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@apollo/client/react', () => ({
  useSuspenseQuery: () => ({
    data: {
      user: {
        id: 'u1',
        name: 'Ada',
        image: null,
        bio: null,
        role: 'USER',
        createdAt: '2025-01-01T00:00:00.000Z',
        worksheetCount: 0,
        forumPosts: [
          {
            id: 'p1',
            title: 'A post',
            tags: [],
            createdAt: '2026-01-01T00:00:00.000Z',
            upvoteCount: 0,
            views: 3,
          },
        ],
      },
    },
    error: undefined,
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
vi.mock('motion/react', async () => (await import('@/test/mocks/motion')).motionMock);
vi.mock('@/lib/graphql/forum-operations', () => ({ FORUM_USER_PROFILE_QUERY: {} }));
vi.mock('@/components/forum/user-profile-card', () => ({ UserProfileCard: () => null }));
vi.mock('@/components/forum/post-card', () => ({ TagPill: () => null }));
// Radix mounts only the active tab; render every panel so the post list is in the DOM.
vi.mock('@/components/ui/tabs', () => ({
  Tabs: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  TabsList: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  TabsTrigger: ({ children }: { children: ReactNode }) => <button type="button">{children}</button>,
  TabsContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

import { UserProfileClient } from './user-profile-client';

describe('UserProfileClient', () => {
  it('renders a post time as a <time> element with the ISO instant', () => {
    const { container } = render(<UserProfileClient id="u1" />);
    // The mocked post's createdAt, normalised as RelativeTime renders it.
    const time = container.querySelector(
      `time[datetime="${new Date('2026-01-01T00:00:00.000Z').toISOString()}"]`,
    );
    expect(time).not.toBeNull();
    expect(time?.textContent).toBe('now');
  });
});

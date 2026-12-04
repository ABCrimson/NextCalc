import { render } from '@testing-library/react';
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NOW_TICK_MS } from '@/lib/time/use-now';
import { ProfileOverview, type ProfileOverviewProps } from './profile-overview';

// The overview's mutation, session, server-action and query imports need an Apollo
// provider, a session and a database; this file renders the overview for its feed.
vi.mock('@apollo/client/react', () => ({
  useMutation: () => [vi.fn(), { loading: false }],
}));
vi.mock('@/lib/auth/hooks', () => ({ useUser: () => null }));
vi.mock('@/lib/actions/profile', () => ({ setAvatarIcon: vi.fn() }));
vi.mock('@/lib/graphql/operations', () => ({ UPDATE_PROFILE_MUTATION: 'update-profile' }));
// The calendar builds its grid from its own clock read; the feed's time is the subject here.
vi.mock('./activity-calendar', () => ({ ActivityCalendar: () => null }));

const NOON = '2026-11-19T12:00:00.000Z';
const HALF_PAST_ELEVEN = '2026-11-19T11:30:00.000Z';

const props: ProfileOverviewProps = {
  user: {
    id: 'u1',
    name: 'Ada',
    image: null,
    bio: null,
    role: 'USER',
    createdAt: '2025-01-01T00:00:00.000Z',
  },
  progress: null,
  worksheetCount: 0,
  forumPostCount: 0,
  calculationCount: 1,
  recentAchievements: [],
  activityData: [],
  recentCalculations: [{ id: 'c1', expression: '2+2', result: '4', timestamp: HALF_PAST_ELEVEN }],
};

describe('ProfileOverview recent activity', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(NOON));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('keeps the relative time of a feed entry counting with the browser clock', async () => {
    const { container } = render(<ProfileOverview {...props} />);
    const time = () =>
      container.querySelector(`time[datetime="${new Date(HALF_PAST_ELEVEN).toISOString()}"]`);
    expect(time()).not.toBeNull();
    const before = time()?.textContent;
    await act(async () => {
      vi.advanceTimersByTime(NOW_TICK_MS * 60);
    });
    expect(time()?.textContent).not.toBe(before);
  });
});

import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ProfileClient } from './profile-client';

const calls: string[] = [];

vi.mock('@apollo/client/react', () => ({
  useBackgroundQuery: (_query: unknown, _options: unknown) => {
    calls.push('background');
    return [{ ref: calls.length }, { refetch: vi.fn() }];
  },
  useReadQuery: () => {
    calls.push('read');
    // First read suspends: every request must already have been started.
    if (calls.filter((c) => c === 'read').length === 1) throw new Promise(() => {});
    return { data: undefined, error: undefined };
  },
}));
vi.mock('motion/react', () => ({
  m: new Proxy({}, { get: (_target, tag: string) => tag }),
}));
vi.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }));
vi.mock('@/lib/auth/hooks', () => ({
  signIn: vi.fn(),
  useSession: () => ({ status: 'authenticated', session: { user: { id: 'u1' } } }),
}));
vi.mock('@/i18n/navigation', () => ({ Link: 'a' }));
vi.mock('@/lib/graphql/operations', () => ({
  DASHBOARD_RECENT_ACTIVITY_QUERY: 'recent',
  USER_ACTIVITY_QUERY: 'activity',
  USER_ANALYTICS_QUERY: 'analytics',
  USER_PROFILE_QUERY: 'profile',
}));
vi.mock('@/components/profile/achievement-grid', () => ({ AchievementGrid: () => null }));
vi.mock('@/components/profile/analytics-charts', () => ({ AnalyticsCharts: () => null }));
vi.mock('@/components/profile/practice-history-table', () => ({
  PracticeHistoryTable: () => null,
}));
vi.mock('@/components/profile/profile-overview', () => ({ ProfileOverview: () => null }));

describe('ProfileClient data loading', () => {
  beforeEach(() => {
    calls.length = 0;
  });

  it('starts all four queries before the first one suspends', () => {
    render(<ProfileClient />);
    expect(calls.slice(0, 5)).toEqual([
      'background',
      'background',
      'background',
      'background',
      'read',
    ]);
    expect(screen.getByText('myProfile')).toBeInTheDocument();
  });
});

import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { ProfileClient } from './profile-client';

const captured = vi.hoisted(() => ({
  achievements: [] as unknown[],
  overviewAchievements: [] as unknown[],
  sessions: [] as unknown[],
}));

const profileData = {
  userProfile: {
    user: { id: 'u1', name: null, image: null, bio: null, role: 'USER', createdAt: '2026-01-01' },
    progress: null,
    recentAchievements: [
      {
        id: 'a1',
        name: 'First',
        description: 'd',
        type: 't',
        icon: null,
        points: 1,
        badgeUrl: null,
        earnedAt: '2026-01-02',
      },
    ],
    worksheetCount: 0,
    forumPostCount: 0,
    calculationCount: 0,
  },
};
const analyticsData = {
  userAnalytics: {
    topicMastery: [],
    accuracyTrend: [],
    streakHistory: [],
    practiceHistory: [
      { id: 's1', topic: null, score: 1, accuracy: 1, totalTime: 1, completedAt: null },
      { id: 's2', topic: 'Algebra', score: 1, accuracy: 1, totalTime: 1, completedAt: null },
    ],
  },
};

vi.mock('@apollo/client/react', () => ({
  useBackgroundQuery: (query: string) => [query, { refetch: vi.fn() }],
  useReadQuery: (query: string) => ({
    data: query === 'profile' ? profileData : query === 'analytics' ? analyticsData : undefined,
    error: undefined,
  }),
}));
vi.mock('motion/react', () => ({
  m: new Proxy({}, { get: (_target, tag: string) => tag }),
}));
vi.mock('next-intl', () => ({
  useTranslations: () => (key: string) => key,
}));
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
// Radix mounts only the active tab; render every panel so each child receives its props.
vi.mock('@/components/ui/tabs', () => ({
  Tabs: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  TabsList: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  TabsTrigger: ({ children }: { children: ReactNode }) => <button type="button">{children}</button>,
  TabsContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock('@/components/profile/achievement-grid', () => ({
  AchievementGrid: (props: { achievements: unknown[] }) => {
    captured.achievements = props.achievements;
    return null;
  },
}));
vi.mock('@/components/profile/analytics-charts', () => ({ AnalyticsCharts: () => null }));
vi.mock('@/components/profile/practice-history-table', () => ({
  PracticeHistoryTable: (props: { sessions: unknown[] }) => {
    captured.sessions = props.sessions;
    return null;
  },
}));
vi.mock('@/components/profile/profile-overview', () => ({
  ProfileOverview: (props: { recentAchievements: unknown[] }) => {
    captured.overviewAchievements = props.recentAchievements;
    return null;
  },
}));

describe('ProfileClient nullable API fields', () => {
  // The children render their own fallbacks: AchievementGrid and ProfileOverview a
  // trophy for a null icon, PracticeHistoryTable "All Topics" for a session drawn
  // from every topic, so the client hands the nulls through untouched.
  it('passes a null achievement icon and a null session topic through to the children', () => {
    render(<ProfileClient />);
    expect(captured.overviewAchievements).toEqual([expect.objectContaining({ icon: null })]);
    expect(captured.achievements).toEqual([expect.objectContaining({ icon: null })]);
    expect(captured.sessions).toEqual([
      expect.objectContaining({ id: 's1', topic: null }),
      expect.objectContaining({ id: 's2', topic: 'Algebra' }),
    ]);
  });
});

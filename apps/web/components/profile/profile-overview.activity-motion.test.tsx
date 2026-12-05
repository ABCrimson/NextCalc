import { ApolloClient, ApolloLink, InMemoryCache } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { domAnimation, LazyMotion, MotionConfig, MotionGlobalConfig } from 'motion/react';
import { Activity } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/auth/hooks', () => ({ useUser: () => null }));
vi.mock('@/lib/actions/profile', () => ({ setAvatarIcon: vi.fn() }));
vi.mock('@/lib/graphql/operations', () => ({ UPDATE_PROFILE_MUTATION: {} }));
// The calendar builds its grid from its own clock read; the edit dialog is the subject here.
vi.mock('./activity-calendar', () => ({ ActivityCalendar: () => null }));

// test/setup.ts replaces motion/react with a stub whose AnimatePresence passes its children through; this file
// runs the real library, so AnimatePresence keeps an exiting child until its exit animation completes.
vi.unmock('motion/react');

import { ProfileOverview, type ProfileOverviewProps } from './profile-overview';

// On a manual clock Motion runs every animation in JS and advances it only when a test drives a frame
// (motion-dom 15.0.1 animation/waapi/supports/waapi.mjs:18-24), so no exit can finish on its own here.
beforeEach(() => {
  MotionGlobalConfig.useManualTiming = true;
});

afterEach(() => {
  MotionGlobalConfig.useManualTiming = false;
});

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
  calculationCount: 0,
  recentAchievements: [],
  activityData: [],
  recentCalculations: [],
};

const client = new ApolloClient({ cache: new InMemoryCache(), link: ApolloLink.empty() });

const route = (mode: 'visible' | 'hidden') => (
  <ApolloProvider client={client}>
    <LazyMotion features={domAnimation}>
      <MotionConfig reducedMotion="never">
        <Activity mode={mode}>
          <ProfileOverview {...props} />
        </Activity>
      </MotionConfig>
    </LazyMotion>
  </ApolloProvider>
);

describe('ProfileOverview edit dialog under Activity with real motion', () => {
  it('has no save error in the DOM right after the show, so it does not fade out on show', async () => {
    vi.spyOn(client, 'mutate').mockRejectedValue(new Error('save failed'));
    const user = userEvent.setup();
    const { rerender } = render(route('visible'));

    await user.click(screen.getByRole('button', { name: 'edit' }));
    await user.click(await screen.findByRole('button', { name: 'editSave' }));
    expect(await screen.findByText('save failed')).toBeInTheDocument();

    // The hide closes the dialog in a layout-effect cleanup and keeps saveError; the feedback's AnimatePresence
    // sits inside the Radix Dialog content, and Radix Presence unmounts that content on show.
    await act(async () => {
      rerender(route('hidden'));
    });
    await act(async () => {
      rerender(route('visible'));
    });

    expect(screen.queryByText('save failed')).toBeNull();
    expect(document.querySelector('[data-slot="dialog-content"]')).toBeNull();
  });
});

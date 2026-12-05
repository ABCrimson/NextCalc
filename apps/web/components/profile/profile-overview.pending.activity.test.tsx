import { ApolloClient, ApolloLink, InMemoryCache } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Activity } from 'react';
import { describe, expect, it, vi } from 'vitest';

// The real useMutation: the client's `mutate` is stubbed per case. Its stub is cast to `never`
// because it stands in for the generic `mutate`, whose result type it cannot name.
vi.mock('@/lib/auth/hooks', () => ({ useUser: () => null }));
vi.mock('@/lib/actions/profile', () => ({ setAvatarIcon: vi.fn() }));
vi.mock('@/lib/graphql/operations', () => ({ UPDATE_PROFILE_MUTATION: {} }));
// The calendar builds its grid from its own clock read; the edit dialog is the subject here.
vi.mock('./activity-calendar', () => ({ ActivityCalendar: () => null }));

import { ProfileOverview, type ProfileOverviewProps } from './profile-overview';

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

/** The profile as its route renders it, inside the Activity boundary a navigation toggles. */
function Route({ mode }: { mode: 'visible' | 'hidden' }) {
  return (
    <ApolloProvider client={client}>
      <Activity mode={mode}>
        <ProfileOverview {...props} />
      </Activity>
    </ApolloProvider>
  );
}

describe('ProfileOverview under Activity: a save that settles while hidden (Y1)', () => {
  it('enables Save again on return, and Cancel closes the reopened dialog', async () => {
    const pending = Promise.withResolvers<unknown>();
    vi.spyOn(client, 'mutate').mockReturnValue(pending.promise as never);
    const user = userEvent.setup();
    const { rerender } = render(<Route mode="visible" />);

    await user.click(screen.getByRole('button', { name: 'edit' }));
    const name = await screen.findByRole('textbox', { name: 'editName' });
    await user.clear(name);
    await user.type(name, 'Bea');
    await user.click(screen.getByRole('button', { name: 'editSave' }));
    expect(screen.getByRole('button', { name: 'editSaving' })).toBeDisabled();

    await act(async () => {
      rerender(<Route mode="hidden" />);
    });
    await act(async () => {
      pending.resolve({
        data: {
          updateProfile: {
            id: 'u1',
            name: 'Bea',
            bio: null,
            image: null,
            updatedAt: '2026-01-01T00:00:00.000Z',
          },
        },
      });
    });
    await act(async () => {
      rerender(<Route mode="visible" />);
    });

    await user.click(screen.getByRole('button', { name: 'edit' }));
    expect(await screen.findByRole('button', { name: 'editSave' })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'editCancel' }));
    expect(screen.queryByRole('dialog', { name: 'editTitle' })).not.toBeInTheDocument();
  });
});

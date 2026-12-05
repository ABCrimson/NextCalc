import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Activity, act, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NOW_TICK_MS } from '@/lib/time/use-now';
import { ProfileOverview, type ProfileOverviewProps } from './profile-overview';

// The overview's mutation, session, server-action and query imports need an Apollo
// provider, a session and a database; this file renders the overview for its feed
// and, under Activity, for its two dialogs. A case that saves sets what the profile mutation and
// the avatar server action return.
const save = vi.hoisted(() => ({ updateProfile: vi.fn(), setAvatarIcon: vi.fn() }));
vi.mock('@apollo/client/react', () => ({
  useMutation: () => [save.updateProfile, { loading: false }],
}));
// Signed out unless a case sets the session user: the avatar dialog renders only for the profile's
// own ADMIN (profile-overview.tsx, `canPickAvatarIcon`).
const session = vi.hoisted(() => ({
  user: null as { id: string; role: 'USER' | 'MODERATOR' | 'ADMIN' } | null,
}));
vi.mock('@/lib/auth/hooks', () => ({ useUser: () => session.user }));
vi.mock('@/lib/actions/profile', () => ({ setAvatarIcon: save.setAvatarIcon }));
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

/** The profile as its route renders it, inside the Activity boundary a client navigation toggles. */
function Route({ mode }: { mode: 'visible' | 'hidden' }) {
  return (
    <Activity mode={mode}>
      <ProfileOverview {...props} />
    </Activity>
  );
}

async function hideAndShow(rerender: (ui: ReactNode) => void): Promise<void> {
  await act(async () => {
    rerender(<Route mode="hidden" />);
  });
  await act(async () => {
    rerender(<Route mode="visible" />);
  });
}

describe('ProfileOverview under Activity (spec 6.6 A4, E9 A4 row 10)', () => {
  beforeEach(() => {
    session.user = { id: props.user.id, role: 'ADMIN' };
  });

  afterEach(() => {
    session.user = null;
  });

  it('closes the edit and avatar dialogs and drops the draft when hidden and shown again', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Route mode="visible" />);

    await user.click(screen.getByRole('button', { name: 'edit' }));
    const name = await screen.findByRole('textbox', { name: 'editName' });
    await user.clear(name);
    await user.type(name, 'Draft name');
    expect(screen.getByRole('dialog', { name: 'editTitle' })).toBeInTheDocument();
    await hideAndShow(rerender);
    expect(screen.queryByRole('dialog', { name: 'editTitle' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'edit' }));
    expect(await screen.findByRole('textbox', { name: 'editName' })).toHaveValue('Ada');
    await user.keyboard('{Escape}');

    await user.click(screen.getByRole('button', { name: 'avatarIconEdit' }));
    expect(await screen.findByRole('dialog', { name: 'avatarIconTitle' })).toBeInTheDocument();
    await hideAndShow(rerender);
    expect(screen.queryByRole('dialog', { name: 'avatarIconTitle' })).not.toBeInTheDocument();
  });

  it('opens the edit dialog on the name a save settled while the page was hidden', async () => {
    const user = userEvent.setup();
    const pending = Promise.withResolvers<unknown>();
    save.updateProfile.mockReturnValueOnce(pending.promise);
    const { rerender } = render(<Route mode="visible" />);

    await user.click(screen.getByRole('button', { name: 'edit' }));
    const name = await screen.findByRole('textbox', { name: 'editName' });
    await user.clear(name);
    await user.type(name, 'Bea');
    await user.click(screen.getByRole('button', { name: 'editSave' }));
    await act(async () => {
      rerender(<Route mode="hidden" />);
    });
    await act(async () => {
      pending.resolve({ data: { updateProfile: { name: 'Bea', bio: null } } });
    });
    await act(async () => {
      rerender(<Route mode="visible" />);
    });

    await user.click(screen.getByRole('button', { name: 'edit' }));
    expect(await screen.findByRole('textbox', { name: 'editName' })).toHaveValue('Bea');
    // The hidden save's 800 ms close timer must not close this new opening.
    await act(async () => {
      await new Promise((r) => setTimeout(r, 1000));
    });
    expect(screen.getByRole('dialog', { name: 'editTitle' })).toBeInTheDocument();
  });

  it('shows a save that failed while the page was hidden on return, with its draft', async () => {
    const user = userEvent.setup();
    const pending = Promise.withResolvers<unknown>();
    save.updateProfile.mockReturnValueOnce(pending.promise);
    const { rerender } = render(<Route mode="visible" />);

    await user.click(screen.getByRole('button', { name: 'edit' }));
    const name = await screen.findByRole('textbox', { name: 'editName' });
    await user.clear(name);
    await user.type(name, 'Bea');
    await user.click(screen.getByRole('button', { name: 'editSave' }));
    await act(async () => {
      rerender(<Route mode="hidden" />);
    });
    await act(async () => {
      pending.resolve({ error: new Error('boom') });
    });
    await act(async () => {
      rerender(<Route mode="visible" />);
    });

    expect(await screen.findByRole('alert')).toHaveTextContent('boom');
    expect(screen.getByRole('textbox', { name: 'editName' })).toHaveValue('Bea');
    // Shown once: the next opening starts from the saved profile again.
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'edit' }));
    expect(await screen.findByRole('textbox', { name: 'editName' })).toHaveValue('Ada');
    expect(screen.queryByText('boom')).not.toBeInTheDocument();
  });

  it('starts the next opening afresh after a save that failed while shown', async () => {
    const user = userEvent.setup();
    save.updateProfile.mockResolvedValueOnce({ error: new Error('boom') });
    render(<Route mode="visible" />);

    await user.click(screen.getByRole('button', { name: 'edit' }));
    const name = await screen.findByRole('textbox', { name: 'editName' });
    await user.clear(name);
    await user.type(name, 'Bea');
    await user.click(screen.getByRole('button', { name: 'editSave' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('boom');
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'edit' }));
    expect(await screen.findByRole('textbox', { name: 'editName' })).toHaveValue('Ada');
    expect(screen.queryByText('boom')).not.toBeInTheDocument();
  });

  // A guard: on the installed React the hide's close waits for the pending pick and commits with its
  // error, so a close-edge reset also cleared it; this case keeps the open-edge reset from being dropped.
  it('opens the avatar dialog without the error of a pick that failed while the page was hidden', async () => {
    const user = userEvent.setup();
    const pending = Promise.withResolvers<unknown>();
    save.setAvatarIcon.mockReturnValueOnce(pending.promise);
    const { rerender } = render(<Route mode="visible" />);

    await user.click(screen.getByRole('button', { name: 'avatarIconEdit' }));
    const dialog = await screen.findByRole('dialog', { name: 'avatarIconTitle' });
    const [firstIcon] = within(within(dialog).getByRole('list')).getAllByRole('button');
    if (firstIcon === undefined) throw new Error('the avatar dialog lists no icon');
    await user.click(firstIcon);
    expect(save.setAvatarIcon).toHaveBeenCalledOnce();
    await act(async () => {
      rerender(<Route mode="hidden" />);
    });
    await act(async () => {
      pending.resolve({ success: false, error: 'boom' });
    });
    await act(async () => {
      rerender(<Route mode="visible" />);
    });

    await user.click(screen.getByRole('button', { name: 'avatarIconEdit' }));
    await screen.findByRole('dialog', { name: 'avatarIconTitle' });
    expect(screen.queryByText('boom')).not.toBeInTheDocument();
  });
});

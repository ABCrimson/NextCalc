import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Activity, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

const toggleUpvote = vi.hoisted(() => vi.fn());

vi.mock('@apollo/client/react', () => ({
  useMutation: () => [toggleUpvote, { loading: false }],
}));
vi.mock('next-intl', () => ({
  useTranslations: () => (key: string) => key,
  useFormatter: () => ({ number: (n: number) => String(n) }),
}));
vi.mock('motion/react', async () => (await import('@/test/mocks/motion')).motionMock);
vi.mock('@/lib/auth/hooks', () => ({ useSession: () => ({ status: 'authenticated' }) }));
vi.mock('@/lib/graphql/forum-operations', () => ({ TOGGLE_UPVOTE_MUTATION: {} }));

import { UpvoteButton } from './upvote-button';

/** The upvote control as a post card renders it, inside the Activity boundary a client navigation toggles. */
function Route({ mode }: { mode: 'visible' | 'hidden' }) {
  return (
    <Activity mode={mode}>
      <UpvoteButton targetId="p1" targetType="POST" initialCount={3} initialUpvoted={false} />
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

describe('UpvoteButton under Activity (spec 6.6 A4, A4 row 19)', () => {
  it('drops a failed upvote message when hidden and shown again', async () => {
    // errorPolicy 'all' resolves with `error` set instead of rejecting.
    toggleUpvote.mockResolvedValue({ data: undefined, error: new Error('Failed to fetch') });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const user = userEvent.setup();
    const { rerender } = render(<Route mode="visible" />);

    await user.click(screen.getByRole('button', { name: 'upvoteAria' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('upvoteFailed');

    await hideAndShow(rerender);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

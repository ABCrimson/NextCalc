import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Activity, type ReactNode, useState, useTransition } from 'react';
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

/**
 * A transition outside the button, as the router's navigation is one: its button reads its count and
 * is busy while the transition is pending.
 */
function Bystander() {
  const [isPending, startTransition] = useTransition();
  const [count, setCount] = useState(0);
  return (
    <button
      type="button"
      aria-busy={isPending}
      onClick={() => startTransition(() => setCount((c) => c + 1))}
    >
      {`Bystander ${count}`}
    </button>
  );
}

type Post = { upvoteCount: number; hasUpvoted: boolean };

/**
 * A post card's button beside the Bystander. `onPost` receives the setter of the post the card
 * reads, as the Apollo cache's confirmed entity re-renders a watching query.
 */
function Page({ onPost }: { onPost: (set: (post: Post) => void) => void }) {
  const [post, setPost] = useState<Post>({ upvoteCount: 3, hasUpvoted: false });
  onPost(setPost);
  return (
    <>
      <UpvoteButton
        targetId="p1"
        targetType="POST"
        initialCount={post.upvoteCount}
        initialUpvoted={post.hasUpvoted}
      />
      <Bystander />
    </>
  );
}

/** Holds the next toggleUpvote call until the test settles it. */
function holdMutation() {
  const held = Promise.withResolvers<{ data?: unknown; error?: Error }>();
  toggleUpvote.mockReset();
  toggleUpvote.mockReturnValueOnce(held.promise);
  return held;
}

describe('UpvoteButton with an upvote in flight', () => {
  it('lets another transition commit while the mutation is held, then shows the confirmed count once', async () => {
    let setPost: (post: Post) => void = () => {};
    render(<Page onPost={(set) => (setPost = set)} />);
    const held = holdMutation();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'upvoteAria' }));
    });
    expect(screen.getByRole('button', { name: 'removeUpvoteAria' })).toHaveTextContent('4');

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Bystander 0' }));
    });
    expect(screen.getByRole('button', { name: 'Bystander 1' })).toHaveAttribute(
      'aria-busy',
      'false',
    );
    expect(screen.getByRole('button', { name: 'removeUpvoteAria' })).toHaveTextContent('4');

    // Apollo's update() confirms the cache, and the watching query re-renders the card, before the
    // mutation settles: the button shows the confirmed count while the flip is still held.
    await act(async () => {
      setPost({ upvoteCount: 4, hasUpvoted: true });
    });
    expect(screen.getByRole('button', { name: 'removeUpvoteAria' })).toHaveTextContent('4');

    await act(async () => {
      held.resolve({ data: { toggleUpvote: { upvoted: true, upvoteCount: 4 } } });
    });

    expect(screen.getAllByText('4')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'removeUpvoteAria' })).toHaveTextContent('4');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('lets another transition commit while the mutation is held, then reverts and alerts on failure', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<Page onPost={() => {}} />);
    const held = holdMutation();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'upvoteAria' }));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Bystander 0' }));
    });
    expect(screen.getByRole('button', { name: 'Bystander 1' })).toHaveAttribute(
      'aria-busy',
      'false',
    );
    expect(screen.getByRole('button', { name: 'removeUpvoteAria' })).toHaveTextContent('4');

    await act(async () => {
      held.reject(new Error('Failed to fetch'));
    });

    expect(await screen.findByRole('alert')).toHaveTextContent('upvoteFailed');
    expect(screen.getByRole('button', { name: 'upvoteAria' })).toHaveTextContent('3');
  });
});

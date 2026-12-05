import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

interface MutationOptions {
  onCompleted?: () => void;
  onError?: (error: Error) => void;
}

const options: Record<string, MutationOptions> = {};
// Apollo's mutate function returns a promise, which usePendingMutation waits on.
const mutate = vi.fn(async () => ({ data: undefined }));
let sessionState: { status: string; session: { user: { id: string } } | null } = {
  status: 'authenticated',
  session: { user: { id: 'me' } },
};

vi.mock('@apollo/client/react', () => ({
  useMutation: (doc: string, opts: MutationOptions) => {
    options[doc] = opts;
    return [mutate, { loading: false }];
  },
}));
vi.mock('next-intl', () => ({
  useTranslations: () => (key: string) => key,
  useFormatter: () => ({ relativeTime: () => 'now', dateTime: () => 'date' }),
}));
vi.mock('motion/react', async () => (await import('@/test/mocks/motion')).motionMock);
vi.mock('@/lib/auth/hooks', () => ({ useSession: () => sessionState }));
vi.mock('@/lib/graphql/generated', () => ({ useFragment: (_doc: unknown, v: unknown) => v }));
vi.mock('@/lib/graphql/generated/graphql', () => ({ UserSummaryFragmentDoc: {} }));
vi.mock('@/lib/graphql/forum-operations', () => ({
  CREATE_COMMENT_MUTATION: 'create',
  DELETE_COMMENT_MUTATION: 'delete',
}));
vi.mock('@/components/forum/upvote-button', () => ({ UpvoteButton: () => null }));

import type { CommentNode } from '@/components/forum/forum-shared';
import { CommentThread } from './comment-thread';

const comments = [
  {
    id: 'c1',
    content: 'Hello',
    createdAt: '2026-01-01T00:00:00.000Z',
    upvoteCount: 0,
    hasUpvoted: false,
    user: { id: 'me', name: 'Me', image: null },
    parent: null,
    replies: [],
  },
] as unknown as CommentNode[];

function renderThread(props: { isClosed?: boolean } = {}) {
  return render(
    <CommentThread comments={comments} postId="p1" onCommentAdded={vi.fn()} {...props} />,
  );
}

describe('CommentThread reply gating', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionState = { status: 'authenticated', session: { user: { id: 'me' } } };
  });

  it('shows Reply to a signed-in user on an open post', () => {
    renderThread();
    expect(screen.getByRole('button', { name: /reply/ })).toBeTruthy();
  });

  it('hides Reply from signed-out visitors', () => {
    sessionState = { status: 'unauthenticated', session: null };
    renderThread();
    expect(screen.queryByRole('button', { name: /reply/ })).toBeNull();
  });

  it('hides Reply on a closed post', () => {
    renderThread({ isClosed: true });
    expect(screen.queryByRole('button', { name: /reply/ })).toBeNull();
  });
});

describe('CommentThread mutation errors', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionState = { status: 'authenticated', session: { user: { id: 'me' } } };
  });

  it('surfaces a failed reply inline and clears it on the next attempt', async () => {
    renderThread();
    fireEvent.click(screen.getByRole('button', { name: /reply/ }));
    fireEvent.change(screen.getByPlaceholderText('Write a reply...'), { target: { value: 'hi' } });
    const submit = screen.getAllByRole('button', { name: /reply/ }).at(-1);
    if (!submit) throw new Error('missing submit button');
    fireEvent.click(submit);
    // The async act also lets the call settle, so the reply button is enabled for the retry.
    await act(async () => options['create']?.onError?.(new Error('nope')));
    expect(screen.getByRole('alert').textContent).toBe('replyFailed');
    await act(async () => fireEvent.click(submit));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('surfaces a failed delete inline', async () => {
    renderThread();
    fireEvent.click(screen.getByRole('button', { name: /Delete/ }));
    fireEvent.click(screen.getByRole('button', { name: /Confirm Delete/ }));
    await act(async () => options['delete']?.onError?.(new Error('nope')));
    expect(screen.getByRole('alert').textContent).toBe('deleteCommentFailed');
  });
});

describe('CommentThread time', () => {
  it('renders the comment time as a <time> element with the ISO instant', () => {
    const { container } = renderThread();
    // The fixture comment's createdAt, normalised as RelativeTime renders it.
    const time = container.querySelector(
      `time[datetime="${new Date('2026-01-01T00:00:00.000Z').toISOString()}"]`,
    );
    expect(time).not.toBeNull();
    expect(time?.textContent).toBe('now');
  });
});

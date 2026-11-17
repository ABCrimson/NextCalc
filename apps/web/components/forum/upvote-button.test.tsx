import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const toggleUpvote = vi.fn();
let sessionStatus: 'authenticated' | 'unauthenticated' = 'unauthenticated';

vi.mock('@apollo/client/react', () => ({
  useMutation: () => [toggleUpvote, { loading: false }],
}));
vi.mock('next-intl', () => ({
  useTranslations: () => (key: string, values?: Record<string, unknown>) =>
    values ? `${key}:${JSON.stringify(values)}` : key,
  useFormatter: () => ({ number: (n: number) => String(n) }),
}));
vi.mock('motion/react', async () => (await import('@/app/[locale]/forum/motion-mock')).motionMock);
vi.mock('@/lib/auth/hooks', () => ({ useSession: () => ({ status: sessionStatus }) }));
vi.mock('@/lib/graphql/forum-operations', () => ({ TOGGLE_UPVOTE_MUTATION: {} }));

import { UpvoteButton } from './upvote-button';

function renderButton() {
  return render(
    <UpvoteButton targetId="p1" targetType="POST" initialCount={3} initialUpvoted={false} />,
  );
}

describe('UpvoteButton signed out', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStatus = 'unauthenticated';
  });

  it('stays focusable (aria-disabled, not disabled) so the sign-in hint can open', () => {
    renderButton();
    const button = screen.getByRole('button');
    expect((button as HTMLButtonElement).disabled).toBe(false);
    expect(button.getAttribute('aria-disabled')).toBe('true');
    button.focus();
    expect(document.activeElement).toBe(button);
  });

  it('shows the translated sign-in hint when the button receives focus', async () => {
    renderButton();
    fireEvent.focus(screen.getByRole('button'));
    expect((await screen.findAllByText('signInToUpvote')).length).toBeGreaterThan(0);
  });

  it('does not call the mutation on click', () => {
    renderButton();
    fireEvent.click(screen.getByRole('button'));
    expect(toggleUpvote).not.toHaveBeenCalled();
  });
});

describe('UpvoteButton signed in', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStatus = 'authenticated';
  });

  it('is interactive and not aria-disabled', () => {
    renderButton();
    const button = screen.getByRole('button');
    expect(button.getAttribute('aria-disabled')).not.toBe('true');
  });

  it('shows a translated alert when the mutation rejects', async () => {
    toggleUpvote.mockRejectedValueOnce(new Error('boom'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    renderButton();
    fireEvent.click(screen.getByRole('button'));
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', 'upvoteFailed');
  });
});

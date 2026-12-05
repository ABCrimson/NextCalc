import { act, fireEvent, render, screen } from '@testing-library/react';
import { Activity, type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { signIn } = vi.hoisted(() => ({ signIn: vi.fn() }));

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(''),
}));
vi.mock('next-auth/react', () => ({ signIn }));
vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...rest }: { href: string; children?: ReactNode }) => (
    <a href={`/en${href}`} {...rest}>
      {children}
    </a>
  ),
}));

import SignInPage from './page';

beforeEach(() => {
  signIn.mockReset();
});

/** The sign-in page as its route renders it, inside the Activity boundary a client navigation toggles. */
function Route({ mode }: { mode: 'visible' | 'hidden' }) {
  return (
    <Activity mode={mode}>
      <SignInPage />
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

describe('SignInPage under Activity (S10)', () => {
  it('drops a redirect failure when hidden and shown again', async () => {
    signIn.mockRejectedValue(new Error('x'));
    const { rerender } = render(<Route mode="visible" />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'continueWithGithub' }));
    });
    expect(screen.getByRole('alert')).toHaveTextContent('error.redirectFailed');

    await hideAndShow(rerender);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('ignores the failure of an attempt a hide abandoned and clears the spinner', async () => {
    let rejectSignIn: (reason: Error) => void = () => {};
    signIn.mockReturnValue(
      new Promise<void>((_resolve, reject) => {
        rejectSignIn = reject;
      }),
    );
    const { rerender } = render(<Route mode="visible" />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'continueWithGithub' }));
    });
    await act(async () => {
      rerender(<Route mode="hidden" />);
    });
    await act(async () => {
      rejectSignIn(new Error('504'));
    });
    await act(async () => {
      rerender(<Route mode="visible" />);
    });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'continueWithGithub' })).toBeEnabled();
  });

  it('does not arm the 12 s timeout again after a hide', async () => {
    vi.useFakeTimers();
    try {
      signIn.mockReturnValue(new Promise<void>(() => {}));
      const { rerender } = render(<Route mode="visible" />);
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'continueWithGithub' }));
      });
      await hideAndShow(rerender);
      await act(async () => {
        vi.advanceTimersByTime(13000);
      });
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});

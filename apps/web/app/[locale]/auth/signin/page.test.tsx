import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { search, signIn } = vi.hoisted(() => ({
  search: { value: '' },
  signIn: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(search.value),
}));
vi.mock('next-auth/react', () => ({ signIn }));

import SignInPage from './page';

beforeEach(() => {
  signIn.mockReset();
  signIn.mockResolvedValue(undefined);
});

function guestLinkHref(): string | null {
  return screen.getByText('continueWithout').closest('a')?.getAttribute('href') ?? null;
}

describe('sign-in page callbackUrl handling', () => {
  it('keeps a same-origin callback path on the guest link and the provider sign-in', () => {
    search.value = 'callbackUrl=%2Fde%2Fsettings';
    render(<SignInPage />);
    expect(guestLinkHref()).toBe('/de/settings');
    fireEvent.click(screen.getByRole('button', { name: 'continueWithGithub' }));
    expect(signIn).toHaveBeenCalledWith('github', { redirectTo: '/de/settings' });
  });

  it.each([
    'callbackUrl=/%5Cevil.example',
    'callbackUrl=//evil.example',
    'callbackUrl=https://evil.example/',
    'callbackUrl=/..//evil.example',
  ])('sends %s to / instead of another origin', (query) => {
    search.value = query;
    render(<SignInPage />);
    expect(guestLinkHref()).toBe('/');
    fireEvent.click(screen.getByRole('button', { name: 'continueWithGoogle' }));
    expect(signIn).toHaveBeenCalledWith('google', { redirectTo: '/' });
  });

  it('shows no Terms or Privacy sentence, since the app has no policy pages', () => {
    search.value = '';
    render(<SignInPage />);
    expect(screen.queryByText('termsOfService')).toBeNull();
    expect(screen.queryByText('privacyPolicy')).toBeNull();
  });
});

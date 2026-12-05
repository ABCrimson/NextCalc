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
// The real locale-aware Link prefixes every href with the locale (localePrefix 'always').
vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...rest }: { href: string; children?: React.ReactNode }) => (
    <a href={`/en${href}`} {...rest}>
      {children}
    </a>
  ),
}));
// jsdom resolves next-intl's client build of the server entry, which throws;
// the stub returns the English strings the layout asks for.
vi.mock('next-intl/server', () => ({
  getTranslations:
    async ({ namespace }: { namespace: string }) =>
    (key: string) =>
      namespace === 'auth' && key === 'signIn' ? 'Sign in' : key,
}));

import SignInPage from './page';

beforeEach(() => {
  signIn.mockReset();
  signIn.mockResolvedValue(undefined);
});

describe('sign-in layout metadata', () => {
  it('is noindex and titled with the translated bare name', async () => {
    const { generateMetadata } = await import('./layout');
    const metadata = await generateMetadata({ params: Promise.resolve({ locale: 'en' }) });
    expect(metadata.robots).toEqual({ index: false, follow: false });
    expect(metadata.title).toBe('Sign in');
  });
});

describe('sign-in page landmarks', () => {
  it('renders no <main> of its own (the root layout owns the landmark)', () => {
    search.value = '';
    const { container } = render(<SignInPage />);
    expect(container.querySelector('main')).toBeNull();
  });
});

function guestLinkHref(): string | null {
  return screen.getByText('continueWithout').closest('a')?.getAttribute('href') ?? null;
}

describe('sign-in page callbackUrl handling', () => {
  it('keeps a public callback path on the guest link under the page locale and on the provider sign-in', () => {
    search.value = 'callbackUrl=%2Fde%2Fforum';
    render(<SignInPage />);
    expect(guestLinkHref()).toBe('/en/forum');
    fireEvent.click(screen.getByRole('button', { name: 'continueWithGithub' }));
    expect(signIn).toHaveBeenCalledWith('github', { redirectTo: '/de/forum' });
  });

  it('does not prefix a locale-prefixed callback path a second time', () => {
    search.value = 'callbackUrl=%2Fen%2Fcalculator';
    render(<SignInPage />);
    expect(screen.getByRole('link', { name: 'continueWithout' })).toHaveAttribute(
      'href',
      '/en/calculator',
    );
  });

  it.each(['/en/settings', '/en/profile', '/de/forum/new'])(
    'sends a guest home instead of back to the protected callback %s',
    (callback) => {
      search.value = `callbackUrl=${encodeURIComponent(callback)}`;
      render(<SignInPage />);
      expect(screen.getByRole('link', { name: 'continueWithout' })).toHaveAttribute('href', '/en');
      fireEvent.click(screen.getByRole('button', { name: 'continueWithGithub' }));
      expect(signIn).toHaveBeenCalledWith('github', { redirectTo: callback });
    },
  );

  it.each([
    'callbackUrl=/%5Cevil.example',
    'callbackUrl=//evil.example',
    'callbackUrl=https://evil.example/',
    'callbackUrl=/..//evil.example',
  ])('sends %s home instead of another origin', (query) => {
    search.value = query;
    render(<SignInPage />);
    expect(guestLinkHref()).toBe('/en');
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

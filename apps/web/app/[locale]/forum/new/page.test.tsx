import { beforeEach, describe, expect, it, vi } from 'vitest';

const { auth } = vi.hoisted(() => ({ auth: vi.fn() }));

vi.mock('@/auth', () => ({ auth }));
vi.mock('./new-post-client', () => ({ NewPostClient: () => null }));

import { redirect } from '@/i18n/navigation';
import NewPostPage from './page';

const params = Promise.resolve({ locale: 'de' });

beforeEach(() => {
  vi.mocked(redirect).mockClear();
  auth.mockReset();
});

describe('new forum post page', () => {
  it('redirects anonymous visitors to sign-in, returning to the localized page', async () => {
    auth.mockResolvedValue(null);
    await NewPostPage({ params });
    expect(redirect).toHaveBeenCalledWith({
      href: { pathname: '/auth/signin', query: { callbackUrl: '/de/forum/new' } },
      locale: 'de',
    });
  });

  it('renders the form for a signed-in user', async () => {
    auth.mockResolvedValue({ user: { id: 'u1' } });
    await NewPostPage({ params });
    expect(redirect).not.toHaveBeenCalled();
  });
});

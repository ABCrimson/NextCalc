import { beforeEach, describe, expect, it, vi } from 'vitest';

const { auth, io, order } = vi.hoisted(() => {
  const order: string[] = [];
  return {
    auth: vi.fn(),
    io: vi.fn(async () => {
      order.push(await Promise.resolve('io')); // one microtask late: a dropped await shows
    }),
    order,
  };
});

vi.mock('@/auth', () => ({ auth }));
vi.mock('next/cache', () => ({ io }));
vi.mock('./new-post-client', () => ({ NewPostClient: () => null }));

import { redirect } from '@/i18n/navigation';
import NewPostPage from './page';

const params = Promise.resolve({ locale: 'de' });

beforeEach(() => {
  vi.mocked(redirect).mockClear();
  auth.mockReset();
  order.length = 0;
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

  it('awaits io() before the session read', async () => {
    auth.mockImplementation(async () => {
      order.push('auth');
      return null;
    });
    await NewPostPage({ params });
    expect(order.slice(0, 2)).toEqual(['io', 'auth']);
  });
});

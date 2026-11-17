import { notFound } from 'next/navigation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { findUnique } = vi.hoisted(() => ({ findUnique: vi.fn() }));

vi.mock('@nextcalc/database', () => ({ prisma: { user: { findUnique } } }));
vi.mock('./user-profile-client', () => ({ UserProfileClient: () => null }));
vi.mock('next-intl/server', () => ({
  getTranslations: async () => (key: string) => key,
}));

import UserProfilePage, { generateMetadata } from './page';

const params = (id: string) => ({ params: Promise.resolve({ id }) });

beforeEach(() => {
  vi.mocked(notFound).mockClear();
  findUnique.mockReset();
});

describe('forum user profile page', () => {
  it('calls notFound() when the user does not exist', async () => {
    findUnique.mockResolvedValue(null);
    await UserProfilePage(params('missing'));
    expect(notFound).toHaveBeenCalledTimes(1);
  });

  it('renders for an existing user', async () => {
    findUnique.mockResolvedValue({ id: 'u1' });
    await UserProfilePage(params('u1'));
    expect(notFound).not.toHaveBeenCalled();
  });
});

describe('forum user profile metadata', () => {
  it('returns the bare translated title, leaving the suffix to the root title template', async () => {
    const meta = await generateMetadata();
    expect(meta.title).toBe('userProfileTitle');
    expect(String(meta.title)).not.toContain('NextCalc Pro');
  });
});

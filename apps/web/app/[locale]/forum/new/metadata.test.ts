import { describe, expect, it, vi } from 'vitest';

vi.mock('@/auth', () => ({ auth: vi.fn() }));
vi.mock('./new-post-client', () => ({ NewPostClient: () => null }));
vi.mock('next-intl/server', () => ({
  getTranslations:
    async ({ namespace }: { namespace: string }) =>
    (key: string) =>
      `${namespace}.${key}`,
}));

import { generateMetadata } from './page';

describe('new forum post metadata', () => {
  it('is translated rather than static English', async () => {
    const meta = await generateMetadata({ params: Promise.resolve({ locale: 'fr' }) });
    expect(meta).toEqual({
      title: 'forum.newDiscussion',
      description: 'forum.newDiscussionSubtitle',
      robots: { index: false, follow: false },
    });
  });
});

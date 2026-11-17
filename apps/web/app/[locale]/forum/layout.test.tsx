import { describe, expect, it, vi } from 'vitest';

const getTranslations = vi.hoisted(() =>
  vi.fn(
    async ({ namespace }: { locale: string; namespace: string }) =>
      (key: string) =>
        `${namespace}.${key}`,
  ),
);
vi.mock('next-intl/server', () => ({ getTranslations }));

import ForumLayout, { generateMetadata } from './layout';

describe('forum layout', () => {
  it('derives localized title and description from the forum namespace', async () => {
    const meta = await generateMetadata({ params: Promise.resolve({ locale: 'de' }) });
    expect(getTranslations).toHaveBeenCalledWith({ locale: 'de', namespace: 'forum' });
    expect(meta).toEqual({ title: 'forum.title', description: 'forum.subtitle' });
  });

  it('passes children through', () => {
    expect(ForumLayout({ children: 'child' })).toBe('child');
  });
});

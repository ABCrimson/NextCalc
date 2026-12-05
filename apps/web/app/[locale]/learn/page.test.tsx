import { notFound } from 'next/navigation';
import { describe, expect, it, vi } from 'vitest';

// LearnPage calls nothing from next-intl/server. The empty factory keeps the real
// server entry out of the test and turns any call into a missing-export error.
vi.mock('next-intl/server', () => ({}));
vi.mock('@nextcalc/math-engine/knowledge', () => ({
  getAllTopics: async () => ['Calculus'],
  getDefinitionCountByTopic: async () => new Map([['Calculus', 3]]),
}));
vi.mock('./learn-content', () => ({ LearnContent: () => null }));
// cacheLife throws outside a 'use cache' scope of a Next render (next/dist/server/use-cache/cache-life.js:16-31),
// so the test records the call instead (ruling 177).
const { cacheLife } = vi.hoisted(() => ({ cacheLife: vi.fn() }));
vi.mock('next/cache', () => ({ cacheLife }));

import LearnPage from './page';

describe('LearnPage', () => {
  it('resolves for a locale read from the awaited params', async () => {
    const page = LearnPage({ params: Promise.resolve({ locale: 'fr' }) });
    await expect(page).resolves.toBeTruthy();
  });

  it('404s an unknown locale segment', async () => {
    vi.mocked(notFound).mockImplementationOnce(() => {
      throw new Error('NEXT_NOT_FOUND');
    });
    await expect(LearnPage({ params: Promise.resolve({ locale: 'xx' }) })).rejects.toThrow(
      'NEXT_NOT_FOUND',
    );
  });

  it('gives the knowledge-base scope the longest lifetime', async () => {
    await LearnPage({ params: Promise.resolve({ locale: 'en' }) });
    expect(cacheLife).toHaveBeenCalledWith('max');
  });
});

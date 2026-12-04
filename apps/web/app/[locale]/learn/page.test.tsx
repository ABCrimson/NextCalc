import { describe, expect, it, vi } from 'vitest';

// LearnPage calls nothing from next-intl/server. The empty factory keeps the real
// server entry out of the test and turns any call into a missing-export error.
vi.mock('next-intl/server', () => ({}));
vi.mock('@nextcalc/math-engine/knowledge', () => ({
  getAllTopics: async () => ['Calculus'],
  getDefinitionCountByTopic: async () => new Map([['Calculus', 3]]),
}));
vi.mock('./learn-content', () => ({ LearnContent: () => null }));

import LearnPage from './page';

describe('LearnPage', () => {
  it('resolves for a locale read from the awaited params', async () => {
    const page = LearnPage({ params: Promise.resolve({ locale: 'fr' }) });
    await expect(page).resolves.toBeTruthy();
  });
});

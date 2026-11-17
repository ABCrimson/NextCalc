import { describe, expect, it, vi } from 'vitest';

const { setRequestLocale } = vi.hoisted(() => ({ setRequestLocale: vi.fn() }));

vi.mock('next-intl/server', () => ({ setRequestLocale }));
vi.mock('@nextcalc/math-engine/knowledge', () => ({
  getAllTopics: async () => ['Calculus'],
  getDefinitionCountByTopic: async () => new Map([['Calculus', 3]]),
}));
vi.mock('./learn-content', () => ({ LearnContent: () => null }));

import LearnPage from './page';

describe('LearnPage', () => {
  it('sets the request locale from the awaited params', async () => {
    await LearnPage({ params: Promise.resolve({ locale: 'fr' }) });
    expect(setRequestLocale).toHaveBeenCalledWith('fr');
  });
});

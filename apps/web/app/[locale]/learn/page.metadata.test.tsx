import { describe, expect, it, vi } from 'vitest';

const { getTranslations } = vi.hoisted(() => ({
  getTranslations: vi.fn(async () => (key: string) => key),
}));

vi.mock('next-intl/server', () => ({ getTranslations, setRequestLocale: vi.fn() }));
vi.mock('./learn-content', () => ({ LearnContent: () => null }));

import { generateMetadata } from './page';

describe('learn page metadata', () => {
  it('returns a bare translated title from the locale-scoped learn namespace', async () => {
    const meta = await generateMetadata({ params: Promise.resolve({ locale: 'ja' }) });
    // The root layout's '%s | NextCalc Pro' template adds the brand; the page must not.
    expect(meta.title).toBe('title');
    expect(String(meta.title)).not.toContain('NextCalc Pro');
    expect(getTranslations).toHaveBeenCalledWith({ locale: 'ja', namespace: 'learn' });
  });
});

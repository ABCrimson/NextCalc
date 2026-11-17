import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next-intl/server', () => ({
  getTranslations: async ({ namespace }: { namespace: string }) => {
    const messages: Record<string, Record<string, string>> = {
      algorithms: { title: 'Algorithms' },
      'algorithms.metadata': {
        description: 'desc',
        keywords: 'a, b ,c',
        ogTitle: 'og title',
        ogDescription: 'og desc',
      },
    };
    return (key: string) => messages[namespace]?.[key] ?? key;
  },
}));

import AlgorithmsLayout, { generateMetadata } from './layout';

describe('AlgorithmsLayout', () => {
  it('renders children without a second main landmark or skip link', () => {
    render(
      <AlgorithmsLayout>
        <p>child</p>
      </AlgorithmsLayout>,
    );
    expect(screen.getByText('child')).toBeInTheDocument();
    expect(screen.queryByRole('main')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('uses the bare section name as default title so the root template adds the site name', async () => {
    const metadata = await generateMetadata({ params: Promise.resolve({ locale: 'en' }) });
    expect(metadata.title).toEqual({
      template: '%s | Algorithms | NextCalc Pro',
      default: 'Algorithms',
    });
    expect(metadata.keywords).toEqual(['a', 'b', 'c']);
    expect(metadata.description).toBe('desc');
    expect(metadata.openGraph?.title).toBe('og title');
  });
});

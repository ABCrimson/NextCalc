import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const { getTranslations } = vi.hoisted(() => ({
  getTranslations: vi.fn(async ({ locale, namespace }: { locale: string; namespace: string }) => {
    return (key: string) => `${locale}:${namespace}.${key}`;
  }),
}));
vi.mock('next-intl/server', () => ({ getTranslations }));

import GraphsFullLayout, { generateMetadata } from './layout';

describe('graphs-full layout', () => {
  it('builds bare, locale-aware metadata that the root title template can wrap', async () => {
    const metadata = await generateMetadata({ params: Promise.resolve({ locale: 'ru' }) });

    expect(getTranslations).toHaveBeenCalledWith({ locale: 'ru', namespace: 'graphs' });
    expect(metadata.title).toBe('ru:graphs.title');
    expect(String(metadata.title)).not.toContain('NextCalc Pro');
    expect(metadata.description).toBe('ru:graphs.subtitle');
  });

  it('renders its children without adding a main landmark', () => {
    const { container } = render(
      <GraphsFullLayout>
        <p>child</p>
      </GraphsFullLayout>,
    );

    expect(container.querySelector('main')).toBeNull();
    expect(container.textContent).toBe('child');
  });
});

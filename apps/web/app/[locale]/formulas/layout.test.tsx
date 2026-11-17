import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const { getTranslations } = vi.hoisted(() => ({
  getTranslations: vi.fn(async ({ locale, namespace }: { locale: string; namespace: string }) => {
    return (key: string) => `${locale}:${namespace}.${key}`;
  }),
}));
vi.mock('next-intl/server', () => ({ getTranslations }));

import FormulasLayout, { generateMetadata } from './layout';

describe('formulas layout', () => {
  it('builds bare, locale-aware metadata that the root title template can wrap', async () => {
    const metadata = await generateMetadata({ params: Promise.resolve({ locale: 'ru' }) });

    expect(getTranslations).toHaveBeenCalledWith({ locale: 'ru', namespace: 'formulas.meta' });
    expect(metadata.title).toBe('ru:formulas.meta.title');
    expect(String(metadata.title)).not.toContain('NextCalc Pro');
    expect(metadata.openGraph?.title).toBe('ru:formulas.meta.title');
    expect(metadata.keywords).toEqual(['ru:formulas.meta.keywords']);
  });

  it('adds neither a second skip link nor a nested main landmark', () => {
    const { container } = render(
      <FormulasLayout>
        <p>child</p>
      </FormulasLayout>,
    );

    expect(container.querySelector('main')).toBeNull();
    expect(container.querySelector('a[href^="#"]')).toBeNull();
    expect(container.textContent).toBe('child');
  });
});

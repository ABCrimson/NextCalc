import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

// A plain function: the suite's mockReset would wipe a vi.fn implementation.
vi.mock('next-intl/server', () => ({
  getTranslations: async (arg: string | { locale?: string; namespace: string }) => {
    const namespace = typeof arg === 'string' ? arg : arg.namespace;
    const locale = typeof arg === 'string' ? 'en' : (arg.locale ?? 'en');
    return (key: string) => `${locale}:${namespace}.${key}`;
  },
}));
vi.mock('@/components/calculator/unit-converter', () => ({ UnitConverter: () => null }));
vi.mock('./units-client', () => ({ UnitsBackground: () => null, UnitsCategories: () => null }));

import UnitsPage, { generateMetadata } from './page';

describe('units page', () => {
  it('returns a bare, translated title so the root template adds the brand once', async () => {
    const metadata = await generateMetadata({ params: Promise.resolve({ locale: 'de' }) });
    expect(metadata.title).toBe('de:units.title');
    expect(metadata.description).toBe('de:units.description');
  });

  it('takes every example conversion and its category label from the catalogue', async () => {
    const { container } = render(await UnitsPage());
    const examples = [...container.querySelectorAll('p.font-mono')].map((p) => p.textContent);

    expect(examples).toHaveLength(14);
    expect(examples[0]).toBe('en:units.category.length: en:units.examples.kmMiles');
    expect(examples.at(-1)).toBe('en:units.category.angle: en:units.examples.radian');
    // No hard-coded English prose is left in the list
    expect(
      examples.every((text) =>
        /^en:units\.category\.\w+: en:units\.examples\.\w+$/.test(text ?? ''),
      ),
    ).toBe(true);
  });

  it('does not nest a second <main> inside the layout landmark', async () => {
    const element = await UnitsPage();
    expect(element.type).not.toBe('main');
  });
});

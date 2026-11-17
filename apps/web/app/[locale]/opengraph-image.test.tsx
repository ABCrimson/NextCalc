import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/og', () => ({
  ImageResponse: class {
    constructor(public element: ReactNode) {}
  },
}));

vi.mock('next-intl/server', () => ({
  getTranslations:
    async ({ locale }: { locale: string }) =>
    (key: string) =>
      `${locale}:${key}`,
}));

import OGImage, { generateImageMetadata } from './opengraph-image';

async function render(locale: string): Promise<string> {
  const response = await OGImage({ params: Promise.resolve({ locale }) });
  return JSON.stringify((response as unknown as { element: ReactNode }).element);
}

describe('opengraph-image', () => {
  it('renders the localized tagline and pills', async () => {
    const text = await render('de');
    expect(text).toContain('de:tagline');
    expect(text).toContain('de:pillSymbolic');
  });

  it('falls back to the default locale for an unknown locale', async () => {
    expect(await render('xx')).toContain('en:tagline');
  });

  it('localizes the alt text per locale', async () => {
    const items = await generateImageMetadata({ params: { locale: 'de' } });
    expect(items[0]?.alt).toBe('NextCalc Pro - de:tagline');
  });
});

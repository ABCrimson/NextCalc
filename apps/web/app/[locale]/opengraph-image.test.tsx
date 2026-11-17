import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import de from '../../messages/de.json';
import en from '../../messages/en.json';
import ja from '../../messages/ja.json';

vi.mock('next/og', () => ({
  ImageResponse: class {
    constructor(public element: ReactNode) {}
  },
}));

// next-intl is deliberately not mocked. Next calls generateImageMetadata and the
// image function outside a next-intl request scope, where next-intl/server throws
// ("not supported in Client Components"); these tests call them the same way.
import OGImage, { generateImageMetadata } from './opengraph-image';

async function render(locale: string): Promise<string> {
  const response = await OGImage({ params: Promise.resolve({ locale }) });
  return JSON.stringify((response as unknown as { element: ReactNode }).element);
}

describe('opengraph-image', () => {
  it('renders the localized tagline and pills', async () => {
    const text = await render('de');
    expect(text).toContain(de.og.tagline);
    expect(text).toContain(de.og.pillSymbolic);
    expect(text).toContain(de.og.pillCas);
    expect(text).not.toContain(en.og.tagline);
  });

  it('falls back to the default locale for an unknown locale', async () => {
    expect(await render('xx')).toContain(en.og.tagline);
  });

  it('uses only styles Satori understands (no oklch colours, no backdropFilter)', async () => {
    const response = await OGImage({ params: Promise.resolve({ locale: 'en' }) });
    const styles: Record<string, unknown>[] = [];
    const walk = (node: unknown): void => {
      if (Array.isArray(node)) {
        for (const child of node) walk(child);
        return;
      }
      if (typeof node !== 'object' || node === null || !('props' in node)) return;
      const props = node.props;
      if (typeof props !== 'object' || props === null) return;
      if ('style' in props && typeof props.style === 'object' && props.style !== null) {
        styles.push({ ...props.style });
      }
      if ('children' in props) walk(props.children);
    };
    walk((response as unknown as { element: ReactNode }).element);

    expect(styles.length).toBeGreaterThan(5);
    for (const style of styles) {
      expect(style).not.toHaveProperty('backdropFilter');
      for (const value of Object.values(style)) {
        expect(String(value)).not.toContain('oklch(');
      }
    }
  });

  it('localizes the alt text per locale outside a request scope', async () => {
    const [item] = await generateImageMetadata({ params: { locale: 'de' } });
    expect(item).toEqual({
      id: 'default',
      alt: `NextCalc Pro - ${de.og.tagline}`,
      size: { width: 1200, height: 630 },
      contentType: 'image/png',
    });
    const [jaItem] = await generateImageMetadata({ params: { locale: 'ja' } });
    expect(jaItem?.alt).toBe(`NextCalc Pro - ${ja.og.tagline}`);
  });

  it('gives an unknown locale the default-locale alt text', async () => {
    const [item] = await generateImageMetadata({ params: { locale: 'xx' } });
    expect(item?.alt).toBe(`NextCalc Pro - ${en.og.tagline}`);
  });
});

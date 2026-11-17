/**
 * Unmocked PDF tests: KaTeX's raster SVG, real resvg WASM and real
 * modern-pdf-lib produce the document, and modern-pdf-lib's own parser
 * reads it back.
 */

import { loadPdf } from 'modern-pdf-lib';
import { describe, expect, it, vi } from 'vitest';
import { batchExportToPdf, exportToPdf } from '../handlers/pdf.js';

function createBucket() {
  const put = vi.fn(async (key: string, value: Uint8Array) => ({ key, size: value.byteLength }));
  return { bucket: { put } as unknown as R2Bucket, put };
}

function uploadedBytes(put: ReturnType<typeof createBucket>['put']): Uint8Array {
  const bytes = put.mock.calls[0]?.[1];
  if (!(bytes instanceof Uint8Array)) throw new Error('nothing was uploaded');
  return bytes;
}

/** The catalog /Lang entry, read from the serialised bytes. */
function catalogLanguage(bytes: Uint8Array): string | undefined {
  return /\/Lang \(([^)]*)\)/.exec(new TextDecoder('latin1').decode(bytes))?.[1];
}

describe('exportToPdf (unmocked)', () => {
  it('uploads a well-formed one-page PDF with the requested page size and title', async () => {
    const { bucket, put } = createBucket();
    const result = await exportToPdf(
      { latex: 'E = mc^2', options: { pageSize: 'letter', title: 'Mass-energy' } },
      bucket,
      10_000_000,
      false,
      undefined,
    );
    const bytes = uploadedBytes(put);
    const text = new TextDecoder('latin1').decode(bytes);

    expect(text.startsWith('%PDF-')).toBe(true);
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
    expect(result.pages).toBe(1);

    const doc = await loadPdf(bytes);
    expect(doc.getPageCount()).toBe(1);
    expect(doc.getTitle()).toBe('Mass-energy');
    const [page] = doc.getPages();
    expect(page?.getWidth()).toBeCloseTo(612, 0);
    expect(page?.getHeight()).toBeCloseTo(792, 0);
  });

  it('sets the document language from options.lang and defaults to en', async () => {
    const german = createBucket();
    await exportToPdf(
      { latex: 'x^2', options: { lang: 'de' } },
      german.bucket,
      10_000_000,
      false,
      undefined,
    );
    expect(catalogLanguage(uploadedBytes(german.put))).toBe('de');

    const fallback = createBucket();
    await exportToPdf({ latex: 'x^2' }, fallback.bucket, 10_000_000, false, undefined);
    expect(catalogLanguage(uploadedBytes(fallback.put))).toBe('en');
  });

  it('batch export writes one page per expression', async () => {
    const { bucket, put } = createBucket();
    await batchExportToPdf(
      ['a', 'b^2', String.raw`\frac{1}{2}`],
      undefined,
      bucket,
      10_000_000,
      false,
      undefined,
    );
    const doc = await loadPdf(uploadedBytes(put));
    expect(doc.getPageCount()).toBe(3);
  });
});

/**
 * Unmocked PDF tests: MathJax's path-only raster SVG, real resvg WASM and real
 * modern-pdf-lib produce the document, and modern-pdf-lib's own parser (plus
 * a direct read of the object syntax for the structure tree) reads it back.
 */

import { loadPdf } from 'modern-pdf-lib';
import { describe, expect, it, vi } from 'vitest';
import { exportToPdf } from '../handlers/pdf.js';
import { accessibleName } from '../handlers/spoken-math.js';

function createBucket() {
  const put = vi.fn(async (key: string, value: Uint8Array) => ({ key, size: value.byteLength }));
  return { bucket: { put } as unknown as R2Bucket, put };
}

function uploadedBytes(put: ReturnType<typeof createBucket>['put']): Uint8Array {
  const bytes = put.mock.calls[0]?.[1];
  if (!(bytes instanceof Uint8Array)) throw new Error('nothing was uploaded');
  return bytes;
}

/** Inflates zlib-wrapped data (PNG IDAT, PDF FlateDecode) with the web-standard stream API. */
async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/**
 * The PDF's object syntax as text: the file itself plus the inflated content
 * of any object streams (/Type /ObjStm), where compressed objects live.
 */
async function pdfObjectText(bytes: Uint8Array): Promise<string> {
  const text = new TextDecoder('latin1').decode(bytes);
  const parts = [text];
  for (const match of text.matchAll(/<<((?:(?!>>\s*stream)[\s\S])*?)>>\s*stream\r?\n/g)) {
    const dict = match[1] ?? '';
    if (!dict.includes('/ObjStm')) continue;
    const start = (match.index ?? 0) + match[0].length;
    const length = Number(/\/Length (\d+)/.exec(dict)?.[1]);
    parts.push(
      new TextDecoder('latin1').decode(await inflate(bytes.subarray(start, start + length))),
    );
  }
  return parts.join('\n');
}

/** Decodes the body of a PDF literal string (ISO 32000-2, 7.3.4.2). */
function pdfLiteral(body: string): string {
  const named: Record<string, string> = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' };
  return body.replace(/\\([0-7]{1,3}|[\s\S])/g, (_m, escaped: string) =>
    /^[0-7]+$/.test(escaped)
      ? String.fromCharCode(Number.parseInt(escaped, 8))
      : (named[escaped] ?? (escaped === '\n' ? '' : escaped)),
  );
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

  it.each([
    ['en', 'the fraction a over b end fraction'],
    // No spoken reading exists for German: the figure falls back to the LaTeX.
    ['de', String.raw`\frac{a}{b}`],
  ])('tags the figure with /Alt = accessibleName(latex) and /Lang %s', async (lang, alt) => {
    const latex = String.raw`\frac{a}{b}`;
    expect(accessibleName(latex, lang)).toBe(alt);

    const { bucket, put } = createBucket();
    await exportToPdf({ latex, options: { lang } }, bucket, 10_000_000, false, undefined);
    const objects = await pdfObjectText(uploadedBytes(put));

    const figures = [...objects.matchAll(/\/S \/Figure\b[\s\S]*?>>/g)].map((m) => m[0]);
    expect(figures.length).toBeGreaterThan(0);
    for (const figure of figures) {
      const literal = /\/Alt \(((?:\\[\s\S]|[^\\)])*)\)/.exec(figure)?.[1];
      expect(literal === undefined ? undefined : pdfLiteral(literal)).toBe(alt);
    }
    expect(/\/Lang \(([^)]*)\)/.exec(objects)?.[1]).toBe(lang);
  });
});

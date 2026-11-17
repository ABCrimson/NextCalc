/**
 * Unit tests for Export service handlers
 *
 * These cover the small pure helpers; rendering is covered unmocked by
 * png.test.ts, pdf.test.ts and svg-internal.test.ts. modern-pdf-lib and the
 * SVG renderers are mocked so these tests stay independent of them.
 */

import { describe, expect, it, vi } from 'vitest';

// ---------------------------------------------------------------------------
// Mock modern-pdf-lib — createPdf() and PageSizes are used.
// ---------------------------------------------------------------------------
vi.mock('modern-pdf-lib', () => {
  const mockPage = { drawImage: vi.fn() };
  const mockImage = { width: 200, height: 50 };
  const mockDoc = {
    setTitle: vi.fn(),
    setAuthor: vi.fn(),
    setSubject: vi.fn(),
    setCreator: vi.fn(),
    setProducer: vi.fn(),
    setCreationDate: vi.fn(),
    setLanguage: vi.fn(),
    addPage: vi.fn().mockReturnValue(mockPage),
    embedPng: vi.fn().mockResolvedValue(mockImage),
    save: vi.fn().mockResolvedValue(new Uint8Array(512)),
  };
  return {
    createPdf: vi.fn().mockReturnValue(mockDoc),
    initWasm: vi.fn().mockResolvedValue(undefined),
    PageSizes: {
      A4: [595.28, 841.89],
      Letter: [612, 792],
      Legal: [612, 1008],
    },
  };
});

// ---------------------------------------------------------------------------
// Mock the SVG renderers (KaTeX and MathJax) — these helper tests do not
// exercise rendering; svg-internal.test.ts covers them unmocked.
// ---------------------------------------------------------------------------
vi.mock('../handlers/svg-internal.js', () => ({
  generateSvgFromLatex: vi
    .fn()
    .mockResolvedValue(
      '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="80"><text>mock</text></svg>',
    ),
  generateRasterSvgFromLatex: vi
    .fn()
    .mockResolvedValue(
      '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="80"><text>mock</text></svg>',
    ),
}));

import { MAX_LATEX_NESTING_DEPTH, validateLatexSyntax } from '../handlers/pdf.js';
import { getRecommendedDpi } from '../handlers/png.js';
import { uploadToR2 } from '../utils/r2.js';

describe('PDF Handler', () => {
  describe('validateLatexSyntax', () => {
    it('should validate balanced braces', () => {
      expect(validateLatexSyntax('\\frac{1}{2}')).toBe(true);
      expect(validateLatexSyntax('\\frac{1}{2')).toBe(false);
    });

    it('should validate balanced dollar signs', () => {
      expect(validateLatexSyntax('$x^2$')).toBe(true);
      expect(validateLatexSyntax('$x^2')).toBe(false);
    });

    it('should accept valid LaTeX commands', () => {
      expect(validateLatexSyntax('\\int x dx')).toBe(true);
      expect(validateLatexSyntax('\\sum_{i=1}^{n} i')).toBe(true);
    });

    it('bounds brace nesting at MAX_LATEX_NESTING_DEPTH, where rendering would overflow the stack', () => {
      const nested = (depth: number) => `${'{'.repeat(depth)}x${'}'.repeat(depth)}`;
      expect(validateLatexSyntax(nested(MAX_LATEX_NESTING_DEPTH))).toBe(true);
      expect(validateLatexSyntax(nested(MAX_LATEX_NESTING_DEPTH + 1))).toBe(false);
      expect(validateLatexSyntax(nested(3000))).toBe(false);
      expect(validateLatexSyntax(`${'\\sqrt{'.repeat(1500)}x${'}'.repeat(1500)}`)).toBe(false);
      // Sequential groups do not nest
      expect(validateLatexSyntax('{x}'.repeat(3000))).toBe(true);
    });
  });
});

describe('PNG Handler', () => {
  describe('getRecommendedDpi', () => {
    it('should return correct DPI for web', () => {
      expect(getRecommendedDpi('web')).toBe(72);
    });

    it('should return correct DPI for retina', () => {
      expect(getRecommendedDpi('retina')).toBe(144);
    });

    it('should return correct DPI for print', () => {
      expect(getRecommendedDpi('print')).toBe(300);
    });

    it('should return correct DPI for presentation', () => {
      expect(getRecommendedDpi('presentation')).toBe(150);
    });
  });
});

describe('R2 upload of exported SVGs', () => {
  /** The Content-Disposition a put call stored, from either form of httpMetadata. */
  function contentDisposition(options: R2PutOptions | undefined): string | undefined {
    const metadata = options?.httpMetadata;
    return metadata instanceof Headers
      ? (metadata.get('content-disposition') ?? undefined)
      : metadata?.contentDisposition;
  }

  function createBucket() {
    const put = vi.fn(async (key: string, value: string, _options?: R2PutOptions) => ({
      key,
      size: value.length,
    }));
    return { bucket: { put } as unknown as R2Bucket, put };
  }

  it('stores SVGs with an attachment disposition so a navigation never renders them inline', async () => {
    const { bucket, put } = createBucket();
    await uploadToR2(bucket, 'public/x.svg', '<svg/>', 'image/svg+xml', false, undefined);
    expect(contentDisposition(put.mock.calls[0]?.[2])).toBe('attachment; filename="x.svg"');
  });

  it('leaves PNG uploads without a forced disposition', async () => {
    const { bucket, put } = createBucket();
    await uploadToR2(bucket, 'public/x.png', 'png', 'image/png', false, undefined);
    expect(contentDisposition(put.mock.calls[0]?.[2])).toBeUndefined();
  });
});

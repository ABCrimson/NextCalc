/**
 * Unit tests for Export service handlers
 *
 * These cover the small pure helpers; rendering is covered unmocked by
 * png.test.ts and svg-internal.test.ts. modern-pdf-lib and the KaTeX
 * renderer are mocked so these tests stay independent of both.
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
// Mock the KaTeX renderer — these helper tests do not exercise rendering;
// svg-internal.test.ts covers it unmocked.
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

import { createLatexDocument, validateLatexSyntax } from '../handlers/pdf.js';
import { estimatePngSize, getRecommendedDpi } from '../handlers/png.js';
import { optimizeSvg } from '../handlers/svg.js';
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
  });

  describe('createLatexDocument', () => {
    it('should create a complete LaTeX document', () => {
      const doc = createLatexDocument('E = mc^2', {
        title: 'Test Document',
        author: 'Test Author',
      });

      expect(doc).toContain('\\documentclass');
      expect(doc).toContain('\\title{Test Document}');
      expect(doc).toContain('\\author{Test Author}');
      expect(doc).toContain('E = mc^2');
      expect(doc).toContain('\\begin{document}');
      expect(doc).toContain('\\end{document}');
    });

    it('should include specified packages', () => {
      const doc = createLatexDocument('content', {
        packages: ['amsmath', 'graphicx'],
      });

      expect(doc).toContain('\\usepackage{amsmath}');
      expect(doc).toContain('\\usepackage{graphicx}');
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

  describe('estimatePngSize', () => {
    it('should estimate size for RGB image', () => {
      const size = estimatePngSize(800, 600, false);
      expect(size).toBeGreaterThan(0);
      expect(size).toBe(800 * 600 * 3 + 1024);
    });

    it('should estimate size for RGBA image', () => {
      const size = estimatePngSize(800, 600, true);
      expect(size).toBeGreaterThan(0);
      expect(size).toBe(800 * 600 * 4 + 1024);
    });
  });
});

describe('SVG Handler', () => {
  describe('optimizeSvg', () => {
    it('should remove XML declaration', () => {
      const svg = '<?xml version="1.0"?><svg></svg>';
      const optimized = optimizeSvg(svg);
      expect(optimized).not.toContain('<?xml');
    });

    it('should remove comments', () => {
      const svg = '<svg><!-- comment --></svg>';
      const optimized = optimizeSvg(svg);
      expect(optimized).not.toContain('<!--');
    });

    it('should remove unnecessary whitespace', () => {
      const svg = '<svg>  <rect>  </rect>  </svg>';
      const optimized = optimizeSvg(svg);
      expect(optimized).toBe('<svg><rect></rect></svg>');
    });
  });
});

describe('R2 upload of exported SVGs', () => {
  function createBucket() {
    const put = vi.fn(async (key: string, value: string) => ({ key, size: value.length }));
    return { bucket: { put } as unknown as R2Bucket, put };
  }

  it('stores SVGs with an attachment disposition so a navigation never renders them inline', async () => {
    const { bucket, put } = createBucket();
    await uploadToR2(bucket, 'public/x.svg', '<svg/>', 'image/svg+xml', false, undefined);
    const options = put.mock.calls[0]?.[2] as { httpMetadata?: { contentDisposition?: string } };
    expect(options.httpMetadata?.contentDisposition).toBe('attachment; filename="x.svg"');
  });

  it('leaves PNG uploads without a forced disposition', async () => {
    const { bucket, put } = createBucket();
    await uploadToR2(bucket, 'public/x.png', 'png', 'image/png', false, undefined);
    const options = put.mock.calls[0]?.[2] as { httpMetadata?: { contentDisposition?: string } };
    expect(options.httpMetadata?.contentDisposition).toBeUndefined();
  });
});

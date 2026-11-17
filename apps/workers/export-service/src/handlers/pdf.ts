/**
 * PDF export handler
 *
 * Converts LaTeX math expressions to PDF format via a three-stage pipeline:
 *
 *   1. LaTeX  -> SVG   (text-based raster SVG, generateRasterSvgFromLatex in svg-internal.ts)
 *   2. SVG    -> PNG   (@cf-wasm/resvg, see png.ts)
 *   3. PNG    -> PDF   (modern-pdf-lib, embedded raster image)
 *
 * The resulting PDF is a single (or multi-page for batch) document with
 * the math expression centred horizontally near the top of the page,
 * scaled to fit within the configured margins while preserving aspect ratio.
 */

import {
  accessibilityPlugin,
  createPdf,
  deduplicateImages,
  initWasm,
  PageSizes,
  tagFigure,
} from 'modern-pdf-lib';
import {
  generateExportKey,
  getMimeType,
  type R2S3Config,
  type UploadResult,
  uploadToR2,
  validateFileSize,
} from '../utils/r2.js';
import { convertSvgToPng, type SvgSize } from './png.js';
import { accessibleName } from './spoken-math.js';
import { generateRasterSvgFromLatex, type SvgOptions } from './svg-internal.js';

// ---------------------------------------------------------------------------
// Page sizes – modern-pdf-lib provides PageSizes constants for addPage(),
// but we still need numeric dimensions for margin / scaling calculations.
// ---------------------------------------------------------------------------
const PAGE_DIMENSIONS = {
  letter: { width: 612, height: 792 },
  a4: { width: 595.28, height: 841.89 },
  legal: { width: 612, height: 1008 },
} as const;

const PAGE_SIZE_MAP = {
  letter: PageSizes.Letter,
  a4: PageSizes.A4,
  legal: PageSizes.Legal,
} as const;

// ---------------------------------------------------------------------------
// WASM acceleration (best-effort, optional)
// ---------------------------------------------------------------------------
// modern-pdf-lib can use WASM to accelerate PNG decoding (embedPng) and deflate
// compression (save). It is fully optional — the library emits identical output
// via a pure-JS fallback — so we initialise it once, lazily, and swallow failures.
let wasmInit: Promise<unknown> | null = null;
function ensureWasm(): Promise<unknown> {
  // Observability: log once whether acceleration actually engaged.
  // VERIFIED 2026-06-28 against modern-pdf-lib 0.40.2: the published package still
  // ships NO .wasm binaries (its `dist/wasm/**` is declared in `files` but empty)
  // and bundles no inline WASM (`hasInlineWasmData()` === false), so `initWasm`
  // ENOENTs on `dist/wasm/libdeflate/modern_pdf_deflate_bg.wasm` and we fall back
  // to pure-JS — which still produces valid, fully-compressed PDFs. The day
  // modern-pdf-lib ships/inlines its .wasm, this call upgrades to WASM for free.
  wasmInit ??= initWasm({ png: true, deflate: true })
    .then(() => {
      console.info('[export-service] modern-pdf-lib WASM acceleration enabled');
    })
    .catch((err: unknown) => {
      console.warn(
        '[export-service] modern-pdf-lib WASM unavailable; using pure-JS fallback:',
        err instanceof Error ? err.message : String(err),
      );
    });
  return wasmInit;
}

// ---------------------------------------------------------------------------
// Public interfaces
// ---------------------------------------------------------------------------

/**
 * Export configuration for PDF generation
 */
export interface PdfExportRequest {
  latex: string;
  userId?: string;
  options?: {
    pageSize?: 'letter' | 'a4' | 'legal';
    margin?: number;
    fontSize?: number;
    title?: string;
    includeMetadata?: boolean;
    /** BCP 47 document language; also selects the language of the figure /Alt text. */
    lang?: string;
  };
}

/**
 * PDF export result
 */
export interface PdfExportResult extends UploadResult {
  format: 'pdf';
  pages: number;
  pageSize: string;
}

// ---------------------------------------------------------------------------
// Print raster geometry
// ---------------------------------------------------------------------------

/** Resolution of the embedded math bitmap at its drawn size on the page. */
const PRINT_DPI = 300;
const POINTS_PER_INCH = 72;

/**
 * Drawn size in PDF points: one SVG px is drawn as one point, scaled down
 * (aspect ratio preserved) when it exceeds the available area.
 */
function fitToArea(
  intrinsic: SvgSize,
  availableWidth: number,
  availableHeight: number,
): { width: number; height: number } {
  const shrink = Math.min(1, availableWidth / intrinsic.width, availableHeight / intrinsic.height);
  return { width: intrinsic.width * shrink, height: intrinsic.height * shrink };
}

/**
 * Zoom (bitmap px per SVG px) that makes the embedded bitmap exactly
 * PRINT_DPI at the size it is drawn on the page.
 */
export function printRasterScale(
  intrinsic: SvgSize,
  availableWidth: number,
  availableHeight: number,
): number {
  const drawn = fitToArea(intrinsic, availableWidth, availableHeight);
  return (drawn.width * PRINT_DPI) / POINTS_PER_INCH / intrinsic.width;
}

// ---------------------------------------------------------------------------
// Private: render a single LaTeX expression into a modern-pdf-lib document page
// ---------------------------------------------------------------------------

/**
 * Renders a LaTeX expression into a complete PDF document.
 *
 * Pipeline:
 *   1. Generate SVG from LaTeX (doubled fontSize)
 *   2. Convert SVG to a PNG that is 300 dpi at its drawn size (printRasterScale)
 *   3. Create a PDF document via createPdf(), set metadata, add a page
 *   4. Embed the PNG, scale to fit margins preserving aspect ratio
 *   5. Centre horizontally, place near the top of the page
 *
 * @param latex           - LaTeX expression to render
 * @param options         - PDF generation options
 * @returns PDF bytes as Uint8Array
 */
async function generatePdfFromLatex(
  latex: string,
  options: {
    pageSize: 'letter' | 'a4' | 'legal';
    margin: number;
    fontSize: number;
    title: string;
    includeMetadata: boolean;
    lang: string;
  },
): Promise<Uint8Array> {
  const { pageSize, margin, fontSize, title, includeMetadata, lang } = options;

  // Margin in inches -> PDF points (1 inch = 72 points)
  const marginPt = margin * 72;

  const dims = PAGE_DIMENSIONS[pageSize];

  // ------------------------------------------------------------------
  // Step 1: LaTeX -> SVG (doubled fontSize)
  // ------------------------------------------------------------------
  const svgOptions: SvgOptions = {
    fontSize: fontSize * 2,
    color: '#000000',
    backgroundColor: 'transparent',
    inline: false,
  };

  const svgString = await generateRasterSvgFromLatex(latex, svgOptions);

  // Available drawing area after margins
  const availableWidth = dims.width - marginPt * 2;
  const availableHeight = dims.height - marginPt * 2;

  // ------------------------------------------------------------------
  // Step 2: SVG -> PNG, 300 dpi at its drawn size
  // ------------------------------------------------------------------
  const { png, intrinsicWidth, intrinsicHeight } = await convertSvgToPng(
    svgString,
    'transparent',
    (intrinsic) => printRasterScale(intrinsic, availableWidth, availableHeight),
  );

  // ------------------------------------------------------------------
  // Step 3: Create PDF document with metadata
  // ------------------------------------------------------------------
  await ensureWasm();
  const doc = createPdf();
  // Tagged-PDF accessibility: marks the document tagged (/MarkInfo /Marked) and
  // sets the document language so assistive tech can navigate the structure tree.
  // The plugin emits the StructTreeRoot + ParentTree at save time.
  doc.use(accessibilityPlugin({ language: lang, markAsTagged: true }));

  if (includeMetadata) {
    doc.setTitle(title);
    doc.setAuthor('NextCalc Pro');
    doc.setSubject('Mathematical Expression Export');
    doc.setCreator('NextCalc Export Service');
    doc.setProducer('modern-pdf-lib + @cf-wasm/resvg');
    doc.setCreationDate(new Date());
    // Document language for tagged-PDF / screen-reader accessibility.
    doc.setLanguage(lang);
  }

  // ------------------------------------------------------------------
  // Step 4: Add page, embed PNG, scale to fit margins
  // ------------------------------------------------------------------
  const pdfPage = doc.addPage(PAGE_SIZE_MAP[pageSize]);

  const pngImage = await doc.embedPng(png);

  // Scale the image to fit within the available area, preserving aspect ratio
  const { width: drawWidth, height: drawHeight } = fitToArea(
    { width: intrinsicWidth, height: intrinsicHeight },
    availableWidth,
    availableHeight,
  );

  // Centre horizontally, place near the top of the page
  const x = marginPt + (availableWidth - drawWidth) / 2;
  const y = dims.height - marginPt - drawHeight;

  // Tagged-PDF: wrap the math image in a Figure structure element whose
  // alternate text is the spoken reading of the equation (the LaTeX source when
  // no reading exists for the document language), so screen readers announce
  // the equation instead of skipping an unlabelled image.
  const structureTree = doc.createStructureTree();
  const figure = tagFigure(structureTree, null, accessibleName(latex, lang));
  const mcid = structureTree.assignMcid(figure, 0);

  pdfPage.beginMarkedContent('Figure', mcid);
  pdfPage.drawImage(pngImage, {
    x,
    y,
    width: drawWidth,
    height: drawHeight,
  });
  pdfPage.endMarkedContentSequence();

  // ------------------------------------------------------------------
  // Step 5: Serialise — object streams (threshold 100) + maximum FlateDecode
  // (compressionLevel 9) shrink the output; useWasm engages WASM deflate when
  // initialised (pure-JS fallback otherwise — see ensureWasm).
  // ------------------------------------------------------------------
  return doc.save({ objectStreamThreshold: 100, compressionLevel: 9, useWasm: true });
}

// ---------------------------------------------------------------------------
// Core export function
// ---------------------------------------------------------------------------

/**
 * Converts a LaTeX expression to PDF and uploads it to R2.
 *
 * @param request      - PDF export request (LaTeX + options)
 * @param bucket       - R2 bucket binding for storage
 * @param maxFileSize  - Maximum allowed PDF size in bytes
 * @param isPrivate    - True for user-scoped private exports (requires r2Config)
 * @param r2Config     - R2 S3 credentials for presigned URL generation
 * @returns Upload result including page count, page size, and download URL
 */
export async function exportToPdf(
  request: PdfExportRequest,
  bucket: R2Bucket,
  maxFileSize: number,
  isPrivate: boolean,
  r2Config: R2S3Config | undefined,
): Promise<PdfExportResult> {
  const { latex, userId, options = {} } = request;

  // Resolve defaults
  const pageSize = options.pageSize ?? 'a4';
  const margin = options.margin ?? 1;
  const fontSize = options.fontSize ?? 12;
  const title = options.title ?? 'NextCalc Export';
  const includeMetadata = options.includeMetadata ?? true;
  const lang = options.lang ?? 'en';

  // Generate PDF
  const pdfBytes = await generatePdfFromLatex(latex, {
    pageSize,
    margin,
    fontSize,
    title,
    includeMetadata,
    lang,
  });

  // Validate file size
  validateFileSize(pdfBytes.byteLength, maxFileSize);

  // Upload to R2
  const key = generateExportKey(userId, 'pdf');

  const uploadResult = await uploadToR2(
    bucket,
    key,
    pdfBytes,
    getMimeType('pdf'),
    isPrivate,
    r2Config,
    {
      latex,
      pageSize,
      title,
      createdAt: new Date().toISOString(),
      userId: userId ?? 'anonymous',
    },
  );

  return {
    ...uploadResult,
    format: 'pdf',
    pages: 1,
    pageSize,
  };
}

// ---------------------------------------------------------------------------
// Batch export
// ---------------------------------------------------------------------------

/**
 * Batch export multiple LaTeX expressions into a single multi-page PDF.
 *
 * Each expression is rendered onto its own page.  The resulting document
 * is uploaded to R2 as a single file.
 *
 * @param expressions  - Array of LaTeX strings (one per page)
 * @param userId       - Optional user ID for R2 key namespacing
 * @param bucket       - R2 bucket binding
 * @param maxFileSize  - Maximum file size in bytes
 * @param isPrivate    - True for user-scoped private exports
 * @param r2Config     - R2 S3 credentials for presigned URL generation
 * @param options      - Common PDF options applied to every page
 * @returns PDF export result for the combined document
 */
export async function batchExportToPdf(
  expressions: string[],
  userId: string | undefined,
  bucket: R2Bucket,
  maxFileSize: number,
  isPrivate: boolean,
  r2Config: R2S3Config | undefined,
  options?: PdfExportRequest['options'],
): Promise<PdfExportResult> {
  const pageSize = options?.pageSize ?? 'a4';
  const margin = options?.margin ?? 1;
  const fontSize = options?.fontSize ?? 12;
  const title = options?.title ?? `NextCalc Export (${expressions.length} expressions)`;
  const includeMetadata = options?.includeMetadata ?? true;
  const lang = options?.lang ?? 'en';

  // Margin in inches -> PDF points
  const marginPt = margin * 72;
  const dims = PAGE_DIMENSIONS[pageSize];

  await ensureWasm();
  const doc = createPdf();
  // Tagged-PDF accessibility (see generatePdfFromLatex for rationale).
  doc.use(accessibilityPlugin({ language: lang, markAsTagged: true }));
  const structureTree = doc.createStructureTree();

  if (includeMetadata) {
    doc.setTitle(title);
    doc.setAuthor('NextCalc Pro');
    doc.setSubject('Mathematical Expression Export');
    doc.setCreator('NextCalc Export Service');
    doc.setProducer('modern-pdf-lib + @cf-wasm/resvg');
    doc.setCreationDate(new Date());
    // Document language for tagged-PDF / screen-reader accessibility.
    doc.setLanguage(lang);
  }

  // Available drawing area after margins
  const availableWidth = dims.width - marginPt * 2;
  const availableHeight = dims.height - marginPt * 2;

  for (const [pageIndex, latex] of expressions.entries()) {
    // Step 1: LaTeX -> SVG
    const svgOptions: SvgOptions = {
      fontSize: fontSize * 2,
      color: '#000000',
      backgroundColor: 'transparent',
      inline: false,
    };

    const svgString = await generateRasterSvgFromLatex(latex, svgOptions);

    // Step 2: SVG -> PNG, 300 dpi at its drawn size
    const { png, intrinsicWidth, intrinsicHeight } = await convertSvgToPng(
      svgString,
      'transparent',
      (intrinsic) => printRasterScale(intrinsic, availableWidth, availableHeight),
    );

    // Step 3: Add page, embed PNG, scale to fit
    const pdfPage = doc.addPage(PAGE_SIZE_MAP[pageSize]);
    const pngImage = await doc.embedPng(png);

    const { width: drawWidth, height: drawHeight } = fitToArea(
      { width: intrinsicWidth, height: intrinsicHeight },
      availableWidth,
      availableHeight,
    );

    const x = marginPt + (availableWidth - drawWidth) / 2;
    const y = dims.height - marginPt - drawHeight;

    // Tagged figure with the spoken reading as alternate text (one per page).
    const figure = tagFigure(structureTree, null, accessibleName(latex, lang));
    const mcid = structureTree.assignMcid(figure, pageIndex);

    pdfPage.beginMarkedContent('Figure', mcid);
    pdfPage.drawImage(pngImage, {
      x,
      y,
      width: drawWidth,
      height: drawHeight,
    });
    pdfPage.endMarkedContentSequence();
  }

  // Batch documents frequently embed byte-identical math images across pages
  // (repeated symbols / duplicate expressions); collapse identical image
  // XObjects into a single shared object to shrink the output. The returned
  // report is surfaced for the deployed Worker's observability.
  const dedupeReport = deduplicateImages(doc);
  if (dedupeReport.duplicatesRemoved > 0) {
    console.info(
      `[export-service] deduplicateImages: collapsed ${dedupeReport.duplicatesRemoved} of ${dedupeReport.totalImages} images (${dedupeReport.bytesSaved} bytes saved)`,
    );
  }

  const pdfBytes = await doc.save({
    objectStreamThreshold: 100,
    compressionLevel: 9,
    useWasm: true,
  });

  // Validate file size
  validateFileSize(pdfBytes.byteLength, maxFileSize);

  // Upload to R2
  const key = generateExportKey(userId, 'pdf');

  const uploadResult = await uploadToR2(
    bucket,
    key,
    pdfBytes,
    getMimeType('pdf'),
    isPrivate,
    r2Config,
    {
      latex: expressions.join(' | '),
      pageSize,
      title,
      pages: expressions.length.toString(),
      createdAt: new Date().toISOString(),
      userId: userId ?? 'anonymous',
    },
  );

  return {
    ...uploadResult,
    format: 'pdf',
    pages: expressions.length,
    pageSize,
  };
}

// ---------------------------------------------------------------------------
// LaTeX document utilities
// ---------------------------------------------------------------------------

/**
 * Creates a LaTeX document template
 *
 * @param content - LaTeX content to include
 * @param options - Document options
 * @returns Complete LaTeX document source
 */
export function createLatexDocument(
  content: string,
  options: {
    documentClass?: string;
    packages?: string[];
    title?: string;
    author?: string;
  } = {},
): string {
  const documentClass = options.documentClass ?? 'article';
  const packages = options.packages ?? ['amsmath', 'amssymb', 'amsfonts'];
  const title = options.title ?? 'Mathematical Expressions';
  const author = options.author ?? 'NextCalc Pro';

  const packageImports = packages.map((pkg) => `\\usepackage{${pkg}}`).join('\n');

  return `\\documentclass{${documentClass}}

${packageImports}

\\title{${title}}
\\author{${author}}
\\date{\\today}

\\begin{document}

\\maketitle

${content}

\\end{document}`;
}

/**
 * Validates LaTeX syntax (basic check)
 *
 * @param latex - LaTeX source
 * @returns True if basic syntax appears valid
 */
export function validateLatexSyntax(latex: string): boolean {
  // Basic validation checks
  const checks = [
    // Check for balanced braces
    () => {
      const openBraces = (latex.match(/\{/g) ?? []).length;
      const closeBraces = (latex.match(/\}/g) ?? []).length;
      return openBraces === closeBraces;
    },
    // Check for balanced math delimiters
    () => {
      const dollarSigns = (latex.match(/\$/g) ?? []).length;
      return dollarSigns % 2 === 0;
    },
    // Check for common LaTeX commands
    () => {
      return /\\[a-zA-Z]+/.test(latex) || !latex.includes('\\');
    },
  ];

  return checks.every((check) => check());
}

/**
 * PNG export handler
 *
 * Converts LaTeX math expressions to PNG format via a two-stage pipeline:
 *
 *   1. LaTeX → SVG   (text-based raster SVG, generateRasterSvgFromLatex in svg-internal.ts)
 *   2. SVG   → PNG   (@cf-wasm/resvg, WebAssembly running inside Workers)
 *
 * The @cf-wasm/resvg package provides a Cloudflare-Workers-compatible WASM
 * build of resvg. The bare import resolves through its conditional exports:
 * Wrangler's bundler picks the `workerd` build and Node (Vitest) picks the
 * `node` build, so the same code is rasterised for real in tests.
 * `Resvg.async()` waits for the WASM module before constructing.
 *
 * Resolution: resvg's `dpi` option only converts physical units (mm, in, pt);
 * the SVGs here are sized in CSS px, so output resolution is set with
 * `fitTo: { mode: 'zoom' }`. One SVG px is 1/96 in, so `dpi` maps to a zoom
 * of `dpi / 96`.
 */

import { Resvg } from '@cf-wasm/resvg';
import {
  generateExportKey,
  getMimeType,
  type R2S3Config,
  type UploadResult,
  uploadToR2,
  validateFileSize,
} from '../utils/r2.js';
import { generateRasterSvgFromLatex, type SvgOptions } from './svg-internal.js';

// ---------------------------------------------------------------------------
// Shared encoder — avoids creating a new instance on every call.
// ---------------------------------------------------------------------------
const encoder = new TextEncoder();

// ---------------------------------------------------------------------------
// Public interfaces
// ---------------------------------------------------------------------------

/**
 * Export configuration for PNG generation
 */
export interface PngExportRequest {
  latex: string;
  userId?: string;
  options?: {
    width?: number;
    height?: number;
    dpi?: number;
    backgroundColor?: string;
    transparent?: boolean;
  };
}

/**
 * PNG export result
 */
export interface PngExportResult extends UploadResult {
  format: 'png';
  dimensions: {
    width: number;
    height: number;
  };
  dpi: number;
}

/**
 * Per-item result of a batch PNG export.
 *
 * A discriminated union keyed on `status` so callers can tell, for every
 * input expression, whether the export succeeded or failed — failures are
 * never silently dropped from the returned array.
 */
export type BatchPngExportResult =
  | { latex: string; status: 'ok'; result: PngExportResult }
  | { latex: string; status: 'error'; error: string };

/** Intrinsic size of an SVG in CSS px. */
export interface SvgSize {
  width: number;
  height: number;
}

/** Chooses the zoom (output px per SVG px) from the SVG's intrinsic size. */
export type RasterScale = (intrinsic: SvgSize) => number;

/**
 * Result from a raw SVG → PNG conversion (no R2 upload).
 */
export interface PngConversionResult {
  /** Rendered PNG bytes. */
  png: Uint8Array;
  /** Width in pixels. */
  width: number;
  /** Height in pixels. */
  height: number;
  /** Intrinsic SVG width in CSS px. */
  intrinsicWidth: number;
  /** Intrinsic SVG height in CSS px. */
  intrinsicHeight: number;
  /** Effective resolution: output pixels per inch, one SVG px being 1/96 in. */
  dpi: number;
}

/** CSS reference resolution: one SVG px is 1/96 in. */
export const CSS_PX_PER_INCH = 96;

/**
 * Scale for PNG exports: fit the requested `width` and/or `height` box in
 * pixels (aspect ratio preserved) when given, otherwise render at `dpi`.
 */
export function pngRasterScale(options: {
  dpi: number;
  width?: number | undefined;
  height?: number | undefined;
}): RasterScale {
  const { dpi, width, height } = options;
  return (intrinsic) => {
    const fits = [
      ...(width !== undefined ? [width / intrinsic.width] : []),
      ...(height !== undefined ? [height / intrinsic.height] : []),
    ];
    return fits.length > 0 ? Math.min(...fits) : dpi / CSS_PX_PER_INCH;
  };
}

// ---------------------------------------------------------------------------
// Core export function
// ---------------------------------------------------------------------------

/**
 * Converts a LaTeX expression to PNG and uploads it to R2.
 *
 * Pipeline:
 *   1. Render LaTeX → SVG  via generateRasterSvgFromLatex (text-based)
 *   2. Rasterise SVG → PNG via resvg WASM
 *   3. Extract pixel dimensions from the rendered image
 *   4. Validate file size against the caller-supplied limit
 *   5. Upload the PNG to R2 and return the result
 *
 * @param request      - PNG export request (LaTeX + options)
 * @param bucket       - R2 bucket binding for storage
 * @param maxFileSize  - Maximum allowed PNG size in bytes
 * @param isPrivate    - True for user-scoped private exports (requires r2Config)
 * @param r2Config     - R2 S3 credentials for presigned URL generation
 * @returns Upload result including dimensions, DPI, and download URL
 */
export async function exportToPng(
  request: PngExportRequest,
  bucket: R2Bucket,
  maxFileSize: number,
  isPrivate: boolean,
  r2Config: R2S3Config | undefined,
): Promise<PngExportResult> {
  const { latex, userId, options = {} } = request;

  // Resolve defaults
  const requestedDpi = options.dpi ?? 144; // Retina display
  const transparent = options.transparent ?? false;
  const backgroundColor = transparent ? 'transparent' : (options.backgroundColor ?? '#FFFFFF');

  // ------------------------------------------------------------------
  // Step 1: LaTeX → SVG
  // ------------------------------------------------------------------
  const svgOptions: SvgOptions = {
    fontSize: 16,
    color: '#000000',
    backgroundColor,
    inline: false,
  };

  const svgString = await generateRasterSvgFromLatex(latex, svgOptions);

  // ------------------------------------------------------------------
  // Step 2 + 3: SVG → PNG at the requested dpi, or fitted to the
  // requested width/height box (aspect ratio preserved)
  // ------------------------------------------------------------------
  const { png, width, height, dpi } = await convertSvgToPng(
    svgString,
    backgroundColor,
    pngRasterScale({ dpi: requestedDpi, width: options.width, height: options.height }),
  );

  // ------------------------------------------------------------------
  // Step 4: Validate size
  // ------------------------------------------------------------------
  validateFileSize(png.byteLength, maxFileSize);

  // ------------------------------------------------------------------
  // Step 5: Upload to R2
  // ------------------------------------------------------------------
  const key = generateExportKey(userId, 'png');

  const uploadResult = await uploadToR2(bucket, key, png, getMimeType('png'), isPrivate, r2Config, {
    latex,
    width: width.toString(),
    height: height.toString(),
    dpi: dpi.toString(),
    createdAt: new Date().toISOString(),
    userId: userId ?? 'anonymous',
  });

  return {
    ...uploadResult,
    format: 'png',
    dimensions: { width, height },
    dpi,
  };
}

// ---------------------------------------------------------------------------
// SVG → PNG conversion
// ---------------------------------------------------------------------------

/**
 * Converts an SVG string to PNG using resvg (WASM).
 *
 * The SVG is parsed once to read its intrinsic size, `scale` turns that size
 * into a zoom factor, and a second instance renders at that zoom. WASM-side
 * objects are freed once the PNG bytes are copied out.
 *
 * @param svgString       - Complete SVG markup
 * @param backgroundColor - Background colour; 'transparent' for alpha channel
 * @param scale           - Zoom (output px per SVG px) for the intrinsic size
 * @returns PNG bytes, rendered and intrinsic dimensions, and effective dpi
 */
export async function convertSvgToPng(
  svgString: string,
  backgroundColor: string,
  scale: RasterScale,
): Promise<PngConversionResult> {
  const svgBytes = encoder.encode(svgString);

  const probe = await Resvg.async(svgBytes);
  const intrinsic: SvgSize = { width: probe.width, height: probe.height };
  probe.free();

  const zoom = scale(intrinsic);
  const resvg = await Resvg.async(svgBytes, {
    fitTo: { mode: 'zoom', value: zoom },
    ...(backgroundColor !== 'transparent' ? { background: backgroundColor } : {}),
  });

  try {
    const rendered = resvg.render();
    try {
      return {
        png: rendered.asPng(),
        width: rendered.width,
        height: rendered.height,
        intrinsicWidth: intrinsic.width,
        intrinsicHeight: intrinsic.height,
        dpi: zoom * CSS_PX_PER_INCH,
      };
    } finally {
      rendered.free();
    }
  } finally {
    resvg.free();
  }
}

// ---------------------------------------------------------------------------
// Batch export
// ---------------------------------------------------------------------------

/**
 * Batch export multiple LaTeX expressions to PNG.
 *
 * Expressions are processed sequentially to avoid overwhelming CPU time
 * limits in the Worker.  Every input expression yields exactly one entry in
 * the returned array: a discriminated union that is either a success
 * (`status: 'ok'`) or a failure (`status: 'error'`).  Failures are still
 * logged but are no longer silently dropped, so callers can surface an
 * accurate error count and distinguish partial failure from full success.
 *
 * @param expressions  - Array of LaTeX strings
 * @param userId       - Optional user ID for R2 key namespacing
 * @param bucket       - R2 bucket binding
 * @param maxFileSize  - Maximum file size per PNG in bytes
 * @param isPrivate    - True for user-scoped private exports
 * @param r2Config     - R2 S3 credentials for presigned URL generation
 * @param options      - Common export options applied to every expression
 * @returns One result per expression, each tagged ok or error
 */
export async function batchExportToPng(
  expressions: string[],
  userId: string | undefined,
  bucket: R2Bucket,
  maxFileSize: number,
  isPrivate: boolean,
  r2Config: R2S3Config | undefined,
  options?: PngExportRequest['options'],
): Promise<BatchPngExportResult[]> {
  const results: BatchPngExportResult[] = [];

  for (const latex of expressions) {
    try {
      const result = await exportToPng(
        {
          latex,
          ...(userId !== undefined ? { userId } : {}),
          ...(options ? { options } : {}),
        },
        bucket,
        maxFileSize,
        isPrivate,
        r2Config,
      );
      results.push({ latex, status: 'ok', result });
    } catch (error) {
      console.error(`Failed to export expression "${latex}":`, error);
      results.push({
        latex,
        status: 'error',
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return results;
}

// ---------------------------------------------------------------------------
// Utility helpers
// ---------------------------------------------------------------------------

/**
 * Returns the recommended DPI for a given use case.
 *
 * @param useCase - Target output medium
 * @returns DPI value
 */
export function getRecommendedDpi(useCase: 'web' | 'print' | 'retina' | 'presentation'): number {
  const dpiMap = {
    web: 72,
    retina: 144,
    presentation: 150,
    print: 300,
  };

  return dpiMap[useCase];
}

/**
 * Estimates the uncompressed PNG file size based on pixel dimensions.
 *
 * This is a rough upper-bound estimate.  Actual PNG files will typically
 * be smaller due to DEFLATE compression, especially for math content
 * which is mostly flat colour and large transparent areas.
 *
 * @param width           - Image width in pixels
 * @param height          - Image height in pixels
 * @param hasTransparency - Whether the PNG will include an alpha channel
 * @returns Estimated size in bytes
 */
export function estimatePngSize(width: number, height: number, hasTransparency: boolean): number {
  // RGBA (4 bytes) vs RGB (3 bytes) per pixel, plus PNG header overhead
  const bytesPerPixel = hasTransparency ? 4 : 3;
  const overhead = 1024;

  return width * height * bytesPerPixel + overhead;
}

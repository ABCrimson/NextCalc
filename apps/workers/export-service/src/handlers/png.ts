/**
 * PNG export handler
 *
 * Converts LaTeX math expressions to PNG format via a two-stage pipeline:
 *
 *   1. LaTeX → SVG   (MathJax path-only SVG, generateRasterSvgFromLatex in svg-internal.ts)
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
 * Most pixels one rasterisation may produce: 8 Mpx is 32 MiB of RGBA, which
 * leaves room for the PNG encoder inside a 128 MB isolate. Larger requests
 * are rendered at the zoom that meets the cap, and the reported dpi is the
 * effective one.
 */
export const MAX_OUTPUT_PIXELS = 8_388_608;

/**
 * Largest zoom whose bitmap fits MAX_OUTPUT_PIXELS. resvg rounds each side up
 * to whole pixels, so the bound holds for (w·z + 1)(h·z + 1) ≤ MAX: the
 * positive root of w·h·z² + (w + h)·z + 1 − MAX = 0.
 */
function maxZoom({ width, height }: SvgSize): number {
  const a = width * height;
  const b = width + height;
  return (-b + Math.sqrt(b * b - 4 * a * (1 - MAX_OUTPUT_PIXELS))) / (2 * a);
}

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
 *   1. Render LaTeX → SVG  via generateRasterSvgFromLatex (MathJax, glyphs as paths)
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
 * into a zoom factor (lowered when needed so the bitmap stays within
 * MAX_OUTPUT_PIXELS), and a second instance renders at that zoom. WASM-side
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

  const zoom = Math.min(scale(intrinsic), maxZoom(intrinsic));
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

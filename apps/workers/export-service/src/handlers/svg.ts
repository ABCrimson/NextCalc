/**
 * SVG export handler
 * Converts LaTeX math expressions to SVG format using KaTeX
 */

import type { R2S3Config } from '../utils/r2.js';
import {
  generateExportKey,
  getMimeType,
  type UploadResult,
  uploadToR2,
  validateFileSize,
} from '../utils/r2.js';
import { generateSvgFromLatex as generateSvgInternal } from './svg-internal.js';

/**
 * Export configuration for SVG generation
 */
export interface SvgExportRequest {
  latex: string;
  userId?: string;
  options?: {
    fontSize?: number;
    color?: string;
    backgroundColor?: string;
    inline?: boolean;
    /** BCP 47 language of the SVG accessible name. */
    lang?: string;
  };
}

/**
 * SVG export result
 */
export interface SvgExportResult extends UploadResult {
  format: 'svg';
  dimensions?: {
    width: number;
    height: number;
  };
}

/**
 * Per-item result of a batch SVG export.
 *
 * A discriminated union keyed on `status` so callers can tell, for every
 * input expression, whether the export succeeded or failed — failures are
 * never silently dropped from the returned array.
 */
export type BatchSvgExportResult =
  | { latex: string; status: 'ok'; result: SvgExportResult }
  | { latex: string; status: 'error'; error: string };

/**
 * Converts LaTeX expression to SVG format
 *
 * Features:
 * - High-quality vector graphics
 * - Scalable to any size
 * - Customizable colors and styling
 * - Inline or display mode
 *
 * @param request   - SVG export request
 * @param bucket    - R2 bucket for storage
 * @param maxFileSize - Maximum file size in bytes
 * @param isPrivate - True for user-scoped private exports (requires r2Config)
 * @param r2Config  - R2 S3 credentials for presigned URL generation
 * @returns SVG export result with download URL
 */
export async function exportToSvg(
  request: SvgExportRequest,
  bucket: R2Bucket,
  maxFileSize: number,
  isPrivate: boolean,
  r2Config: R2S3Config | undefined,
): Promise<SvgExportResult> {
  const { latex, userId, options = {} } = request;

  // Default options
  const fontSize = options.fontSize ?? 16;
  const color = options.color ?? '#000000';
  const backgroundColor = options.backgroundColor ?? 'transparent';
  const inline = options.inline ?? false;
  const lang = options.lang ?? 'en';

  // Generate SVG content
  // Uses KaTeX server-side rendering for accurate LaTeX rendering
  const svg = await generateSvgInternal(latex, {
    fontSize,
    color,
    backgroundColor,
    inline,
    lang,
  });

  // Convert SVG string to ArrayBuffer
  const svgBuffer = new TextEncoder().encode(svg);

  // Validate file size
  validateFileSize(svgBuffer.byteLength, maxFileSize);

  // Generate unique key for R2
  const key = generateExportKey(userId, 'svg');

  // Upload to R2
  const uploadResult = await uploadToR2(
    bucket,
    key,
    svgBuffer,
    getMimeType('svg'),
    isPrivate,
    r2Config,
    {
      latex,
      createdAt: new Date().toISOString(),
      userId: userId ?? 'anonymous',
    },
  );

  // Parse SVG dimensions
  const dimensions = extractSvgDimensions(svg);

  return {
    ...uploadResult,
    format: 'svg',
    ...(dimensions ? { dimensions } : {}),
  };
}

/**
 * Reads the width and height attributes of the root `<svg>` element, which
 * svg-internal.ts sizes from KaTeX's layout metrics.
 *
 * @param svg - SVG markup
 * @returns Dimensions object or undefined
 */
function extractSvgDimensions(svg: string): { width: number; height: number } | undefined {
  const root = svg.match(/<svg\b[^>]*>/)?.[0] ?? '';
  const widthMatch = root.match(/\swidth="(\d+(?:\.\d+)?)"/);
  const heightMatch = root.match(/\sheight="(\d+(?:\.\d+)?)"/);

  if (widthMatch?.[1] && heightMatch?.[1]) {
    return {
      width: parseFloat(widthMatch[1]),
      height: parseFloat(heightMatch[1]),
    };
  }

  return undefined;
}

/**
 * Batch export multiple expressions to SVG
 *
 * Every input expression yields exactly one entry in the returned array: a
 * discriminated union that is either a success (`status: 'ok'`) or a failure
 * (`status: 'error'`).  Failures are still logged but are no longer silently
 * dropped, so callers can surface an accurate error count and distinguish
 * partial failure from full success.
 *
 * @param expressions - Array of LaTeX expressions
 * @param userId - User ID
 * @param bucket - R2 bucket
 * @param maxFileSize - Maximum file size per SVG
 * @param isPrivate   - True for user-scoped private exports
 * @param r2Config    - R2 S3 credentials for presigned URL generation
 * @returns One result per expression, each tagged ok or error
 */
export async function batchExportToSvg(
  expressions: string[],
  userId: string | undefined,
  bucket: R2Bucket,
  maxFileSize: number,
  isPrivate: boolean,
  r2Config: R2S3Config | undefined,
): Promise<BatchSvgExportResult[]> {
  const results: BatchSvgExportResult[] = [];

  for (const latex of expressions) {
    try {
      const result = await exportToSvg(
        { latex, ...(userId ? { userId } : {}) },
        bucket,
        maxFileSize,
        isPrivate,
        r2Config,
      );
      results.push({ latex, status: 'ok', result });
    } catch (error) {
      // Log error but continue with other exports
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

/**
 * Optimizes SVG output for smaller file size
 *
 * @param svg - SVG markup
 * @returns Optimized SVG markup
 */
export function optimizeSvg(svg: string): string {
  // Remove XML declaration if present
  let optimized = svg.replace(/<\?xml[^?]*\?>\s*/g, '');

  // Remove comments
  optimized = optimized.replace(/<!--[\s\S]*?-->/g, '');

  // Remove unnecessary whitespace
  optimized = optimized.replace(/>\s+</g, '><');

  // Trim
  optimized = optimized.trim();

  return optimized;
}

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

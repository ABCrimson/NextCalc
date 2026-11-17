/**
 * SVG export functionality
 * Re-renders plot data as SVG for vector graphics
 * @module export/svg
 */

import type { Color, ExportSVGOptions, Point2D } from '../types/index';

/**
 * Escapes a string for safe use inside an XML/SVG attribute value.
 */
function escapeXmlAttr(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function colorToString(color: Color): string {
  if (typeof color === 'string') return color;
  return color.a !== undefined
    ? `rgba(${color.r},${color.g},${color.b},${color.a})`
    : `rgb(${color.r},${color.g},${color.b})`;
}

/** Default stroke colours, cycled by series index when a series sets no colour. */
const DEFAULT_SERIES_COLORS: readonly string[] = [
  '#2563eb',
  '#dc2626',
  '#16a34a',
  '#d97706',
  '#7c3aed',
  '#0891b2',
  '#db2777',
  '#4b5563',
];

/** Default stroke width in pixels. */
const DEFAULT_STROKE_WIDTH = 2;

/**
 * A series with its own stroke style.
 */
export interface SVGSeries {
  /** Data points; non-finite points mark gaps in the curve. */
  points: Point2D[];
  /** Stroke colour; defaults to a palette entry chosen by series index. */
  color?: Color;
  /** Stroke width in pixels; defaults to 2. */
  width?: number;
  /** Dash pattern (`stroke-dasharray`) in pixels; solid when absent or empty. */
  dash?: number[];
}

/** Viewport bounds in data coordinates. */
interface SVGViewport {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

/** Rounds a pixel coordinate to three decimals so paths stay compact. */
function roundPx(v: number): number {
  return Math.round(v * 1000) / 1000;
}

/**
 * Converts pixel-space points to an SVG path string. Non-finite points (the
 * sampler's break markers) end the current subpath; the next finite point
 * starts a new `M` subpath. A lone finite point between gaps draws nothing,
 * except when it is the only point of the series.
 */
function pointsToPath(points: readonly Point2D[]): string {
  const subpaths: string[] = [];
  let run: Point2D[] = [];

  const flush = (): void => {
    if (run.length >= 2 || (run.length === 1 && points.length === 1)) {
      subpaths.push(run.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' '));
    }
    run = [];
  };

  for (const p of points) {
    if (Number.isFinite(p.x) && Number.isFinite(p.y)) {
      run.push(p);
    } else {
      flush();
    }
  }
  flush();

  return subpaths.join(' ');
}

/**
 * Exports 2D plot data to SVG
 * @param series Series to draw: bare point arrays (default palette) or {@link SVGSeries}
 * @param viewport Data-space bounds mapped onto the canvas
 * @param options Export options
 * @returns SVG string
 */
export function exportToSVG(
  series: ReadonlyArray<Point2D[] | SVGSeries>,
  viewport: SVGViewport,
  options: ExportSVGOptions,
): string {
  const { width, height, backgroundColor } = options;

  // Calculate scaling factors
  const scaleX = width / (viewport.xMax - viewport.xMin);
  const scaleY = height / (viewport.yMax - viewport.yMin);

  // Generate SVG
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`;

  // Background
  if (backgroundColor) {
    svg += `\n  <rect width="${width}" height="${height}" fill="${escapeXmlAttr(colorToString(backgroundColor))}"/>`;
  }

  // Plot each series
  series.forEach((entry, index) => {
    const spec: SVGSeries = Array.isArray(entry) ? { points: entry } : entry;
    if (spec.points.length === 0) return;

    // Transform points to SVG coordinates (y-axis flipped)
    const pixels = spec.points.map((p) => ({
      x: roundPx((p.x - viewport.xMin) * scaleX),
      y: roundPx(height - (p.y - viewport.yMin) * scaleY),
    }));
    const path = pointsToPath(pixels);
    if (path === '') return;

    const color =
      spec.color !== undefined
        ? colorToString(spec.color)
        : (DEFAULT_SERIES_COLORS[index % DEFAULT_SERIES_COLORS.length] ?? '#2563eb');
    const strokeWidth =
      spec.width !== undefined && Number.isFinite(spec.width) && spec.width > 0
        ? spec.width
        : DEFAULT_STROKE_WIDTH;
    const dash = (spec.dash ?? []).filter((d) => Number.isFinite(d) && d >= 0);
    const dashAttr = dash.length > 0 ? ` stroke-dasharray="${dash.join(' ')}"` : '';

    svg += `\n  <path d="${path}" fill="none" stroke="${escapeXmlAttr(color)}" stroke-width="${strokeWidth}"${dashAttr}/>`;
  });

  svg += '\n</svg>';

  return svg;
}

/**
 * Downloads plot data as SVG file
 * @param series Series to draw: bare point arrays or {@link SVGSeries}
 * @param viewport Viewport bounds
 * @param filename Output filename
 * @param options Export options
 */
export function downloadAsSVG(
  series: ReadonlyArray<Point2D[] | SVGSeries>,
  viewport: SVGViewport,
  filename: string,
  options: ExportSVGOptions,
): void {
  const svg = exportToSVG(series, viewport, options);

  // Create blob and download
  const blob = new Blob([svg], { type: 'image/svg+xml' });
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.download = filename.endsWith('.svg') ? filename : `${filename}.svg`;
  link.href = url;
  document.body.appendChild(link);
  link.click();
  link.remove();

  // Defer revocation to the next tick — revoking synchronously can race the
  // browser's own read of `link.href` when it kicks off the download.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

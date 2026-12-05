'use client';

/**
 * Export toolbar for mathematical plots.
 * Supports PNG (with 1x/2x/4x resolution), SVG (vector), and CSV (data points).
 *
 * PNG export: copies the live frame through the `renderer` prop
 * (`IRenderer.drawFrameInto`, which re-renders and copies in one task, so a
 * WebGPU canvas exports its frame instead of a blank image).
 * SVG export: re-derives point series from `plotConfig` at the live `viewport`
 * (the panned/zoomed view reported by Plot2D's `onViewportChange`); relation
 * plots export each relation's boundary F(x, y) = 0 as marching-squares polylines.
 * CSV export: the same point series as raw x,y data.
 * Raster and vector exports both use the theme's `--color-background` token.
 *
 * Accessibility: full keyboard navigation, ARIA labels, focus rings per project conventions.
 * @module components/plots/PlotExportToolbar
 */

import { downloadAsPNG, downloadAsSVG, exportToCSV2D } from '@nextcalc/plot-engine/export';
import { sampleScalarField } from '@nextcalc/plot-engine/implicit-field';
import { marchingSquares } from '@nextcalc/plot-engine/marching-squares';
import type {
  ExportPNGOptions,
  ExportSVGOptions,
  IRenderer,
  Plot2DCartesianConfig,
  Plot2DParametricConfig,
  Plot2DPolarConfig,
  Plot2DRelationConfig,
  Point2D,
} from '@nextcalc/plot-engine/types';
import { ChevronDown, Download, FileCode, FileText, Image, Loader2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useCallback, useLayoutEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** The subset of PlotConfig variants that this toolbar knows how to export. */
type SupportedPlotConfig =
  | Plot2DCartesianConfig
  | Plot2DPolarConfig
  | Plot2DParametricConfig
  | Plot2DRelationConfig;

/** A 2D viewport in math coordinates. */
export interface ExportViewport {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

/** PNG scale factor (device-pixel-ratio multiplier for the export canvas). */
type PNGScale = 1 | 2 | 4;

export interface PlotExportToolbarProps {
  /**
   * The live renderer of the plot (Plot2D's or Plot3D's `onRendererReady`).
   * Required for PNG export. When null the PNG option is shown but disabled.
   */
  renderer: IRenderer | null;
  /**
   * The current plot configuration.
   * Used to derive SVG paths and CSV data points from the function definitions.
   */
  plotConfig: SupportedPlotConfig;
  /**
   * The live viewport after pan/zoom (Plot2D's `onViewportChange`). Cartesian
   * and relation series are sampled over it and it frames the SVG. Defaults to
   * `plotConfig.viewport` (polar plots frame their own sampled points).
   */
  viewport?: ExportViewport;
  /**
   * Human-readable label for the plot, used in the downloaded filename.
   * Defaults to the config title or the plot type.
   */
  label?: string;
  /** Additional CSS class names for the trigger button wrapper. */
  className?: string;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Significant digits of every CSV value, single- or multi-series. */
const CSV_SIGNIFICANT_DIGITS = 8;

/** A CSV value rounded as `exportToCSV2D` rounds with `precision`; non-finite is an empty cell. */
function csvValue(v: number): string {
  return Number.isFinite(v) ? String(Number(v.toPrecision(CSV_SIGNIFICANT_DIGITS))) : '';
}

/** Produces a datestamp string suitable for filenames: YYYY-MM-DD */
function dateStamp(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Converts a label to a safe filename segment. */
function toFilenameSegment(label: string): string {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Builds the base filename without extension. */
function buildBasename(label: string): string {
  const slug = toFilenameSegment(label) || 'plot';
  return `nextcalc-${slug}-${dateStamp()}`;
}

/**
 * Uniformly samples a 1D function over an interval.
 * Returns an array of {x, y} points with NaN values filtered out.
 */
function sampleFunction(
  fn: (x: number) => number,
  min: number,
  max: number,
  samples = 512,
): Point2D[] {
  const points: Point2D[] = [];
  for (let i = 0; i <= samples; i++) {
    const x = min + (i / samples) * (max - min);
    const y = fn(x);
    if (Number.isFinite(y)) {
      points.push({ x, y });
    }
  }
  return points;
}

/**
 * Samples a polar function r(theta) and converts to Cartesian coordinates.
 * Returns an array of {x, y} points.
 */
function samplePolarFunction(
  fn: (theta: number) => number,
  thetaMin: number,
  thetaMax: number,
  samples = 512,
): Point2D[] {
  const points: Point2D[] = [];
  for (let i = 0; i <= samples; i++) {
    const theta = thetaMin + (i / samples) * (thetaMax - thetaMin);
    const r = fn(theta);
    if (Number.isFinite(r)) {
      points.push({ x: r * Math.cos(theta), y: r * Math.sin(theta) });
    }
  }
  return points;
}

/**
 * Samples a parametric function pair x(t), y(t).
 */
function sampleParametricFunction(
  xFn: (t: number) => number,
  yFn: (t: number) => number,
  tMin: number,
  tMax: number,
  samples = 512,
): Point2D[] {
  const points: Point2D[] = [];
  for (let i = 0; i <= samples; i++) {
    const t = tMin + (i / samples) * (tMax - tMin);
    const x = xFn(t);
    const y = yFn(t);
    if (Number.isFinite(x) && Number.isFinite(y)) {
      points.push({ x, y });
    }
  }
  return points;
}

/** Frame for a plot with no points and no viewport of its own. */
const EMPTY_FRAME: ExportViewport = { xMin: -5, xMax: 5, yMin: -5, yMax: 5 };

/** Grid cells per axis when tracing relation boundaries for export. */
const RELATION_GRID = 200;

/**
 * Traces the boundary F(x, y) = 0 of a scalar field over the viewport with
 * marching squares; each closed or open contour is one polyline. The field is
 * sampled with plot-engine's `sampleScalarField`: throws and non-finite samples
 * become NaN holes, as on screen.
 */
function sampleRelationBoundary(
  field: (x: number, y: number) => number,
  viewport: ExportViewport,
): Point2D[][] {
  const grid = sampleScalarField(field, viewport, { x: RELATION_GRID, y: RELATION_GRID });
  return marchingSquares(grid, 0, grid.dx, grid.dy, viewport).map(({ points }) => points);
}

/**
 * Derives all point series from the plot config over the given viewport.
 * Each element in the returned array is one function, curve or contour.
 */
function derivePointSeries(config: SupportedPlotConfig, viewport: ExportViewport): Point2D[][] {
  if (config.type === '2d-cartesian') {
    return config.functions.map(({ fn }) => sampleFunction(fn, viewport.xMin, viewport.xMax));
  }

  if (config.type === '2d-relation') {
    const boundaries = config.relations.flatMap(({ field }) =>
      sampleRelationBoundary(field, viewport),
    );
    const explicit = (config.explicitFunctions ?? []).map(({ fn }) =>
      sampleFunction(fn, viewport.xMin, viewport.xMax),
    );
    return [...boundaries, ...explicit];
  }

  if (config.type === '2d-polar') {
    const { thetaRange, functions } = config;
    return functions.map(({ fn }) => samplePolarFunction(fn, thetaRange.min, thetaRange.max));
  }

  // 2d-parametric
  const { tRange, functions } = config;
  return functions.map(({ x, y }) => sampleParametricFunction(x, y, tRange.min, tRange.max));
}

/**
 * Returns the viewport for SVG scaling: the live viewport for cartesian,
 * parametric and relation plots, and a bounding box of the sampled points for
 * polar plots.
 */
function deriveViewport(
  config: SupportedPlotConfig,
  liveViewport: ExportViewport,
  series: Point2D[][],
): ExportViewport {
  if (config.type !== '2d-polar') {
    return liveViewport;
  }

  // Polar: compute bounding box from sampled points
  const allPoints = series.flat();
  if (allPoints.length === 0) {
    return EMPTY_FRAME;
  }
  let xMin = allPoints[0]!.x;
  let xMax = allPoints[0]!.x;
  let yMin = allPoints[0]!.y;
  let yMax = allPoints[0]!.y;
  for (const p of allPoints) {
    if (p.x < xMin) xMin = p.x;
    if (p.x > xMax) xMax = p.x;
    if (p.y < yMin) yMin = p.y;
    if (p.y > yMax) yMax = p.y;
  }
  // Add 10 % padding
  const padX = (xMax - xMin) * 0.1 || 0.5;
  const padY = (yMax - yMin) * 0.1 || 0.5;
  return { xMin: xMin - padX, xMax: xMax + padX, yMin: yMin - padY, yMax: yMax + padY };
}

/** Used when the theme token cannot be read or resolved to a colour. */
const FALLBACK_BACKGROUND = '#0a0a0f';

/**
 * The active theme's page background as sRGB hex. The body paints
 * var(--color-background), whose light-dark() value a 2D canvas rejects, so
 * this reads the body's computed colour (light-dark() resolved, an oklch()
 * value), paints it to one pixel and reads it back: SVG files stay portable
 * to tools without CSS Color 4 support.
 */
function themeBackground(): string {
  if (typeof document === 'undefined') return FALLBACK_BACKGROUND;
  const token = getComputedStyle(document.body).backgroundColor.trim();
  if (!token) return FALLBACK_BACKGROUND;
  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  if (!ctx) return FALLBACK_BACKGROUND;
  ctx.fillStyle = FALLBACK_BACKGROUND;
  ctx.fillStyle = token;
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
  return `#${[r, g, b].map((c) => c!.toString(16).padStart(2, '0')).join('')}`;
}

/**
 * Downloads a blob. Revocation waits a task so the browser has read the URL
 * when the click starts the download; revoking synchronously can cancel it.
 */
function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.download = filename;
  link.href = url;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

/**
 * Export toolbar rendered as a dropdown button.
 *
 * Keyboard shortcuts (when dropdown is open):
 *   Arrow keys - navigate menu items
 *   Enter / Space - activate focused item
 *   Escape - close dropdown
 *
 * The PNG sub-menu offers 1x, 2x, and 4x scale options.
 * SVG and CSV derive their data from the plotConfig over the live viewport.
 */
export function PlotExportToolbar({
  renderer,
  plotConfig,
  viewport,
  label,
  className = '',
}: PlotExportToolbarProps) {
  // Polar configs carry no viewport; their SVG frame comes from the sampled points.
  const liveViewport =
    viewport ?? (plotConfig.type === '2d-polar' ? EMPTY_FRAME : plotConfig.viewport);
  const t = useTranslations('plots.exportMenu');
  const [isExporting, setIsExporting] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);
  // A failed export's message belongs to the visit that showed it: hiding the page (Activity)
  // drops it (preserving-ui-state.md, "Resetting stale status messages").
  useLayoutEffect(() => () => setLastError(null), []);

  const resolvedLabel = label ?? (plotConfig.title || plotConfig.type);

  const basename = buildBasename(resolvedLabel);

  // ------------------------------------------------------------------
  // PNG export
  // ------------------------------------------------------------------
  const handleExportPNG = useCallback(
    async (scale: PNGScale) => {
      if (!renderer) return;
      setIsExporting(true);
      setLastError(null);
      try {
        const options: ExportPNGOptions = {
          width: renderer.canvas.width,
          height: renderer.canvas.height,
          scale,
          transparent: false,
          backgroundColor: themeBackground(),
        };
        await downloadAsPNG(renderer, `${basename}@${scale}x.png`, options);
      } catch (err) {
        const message = err instanceof Error ? err.message : t('errorPng');
        setLastError(message);
        console.error('[PlotExportToolbar] PNG export error:', err);
      } finally {
        setIsExporting(false);
      }
    },
    [renderer, basename, t],
  );

  // ------------------------------------------------------------------
  // SVG export
  // ------------------------------------------------------------------
  const handleExportSVG = useCallback(() => {
    setIsExporting(true);
    setLastError(null);
    try {
      const series = derivePointSeries(plotConfig, liveViewport);
      const svgViewport = deriveViewport(plotConfig, liveViewport, series);
      const options: ExportSVGOptions = {
        width: 800,
        height: 600,
        backgroundColor: themeBackground(),
      };
      downloadAsSVG(series, svgViewport, `${basename}.svg`, options);
    } catch (err) {
      const message = err instanceof Error ? err.message : t('errorSvg');
      setLastError(message);
      console.error('[PlotExportToolbar] SVG export error:', err);
    } finally {
      setIsExporting(false);
    }
  }, [plotConfig, liveViewport, basename, t]);

  // ------------------------------------------------------------------
  // CSV export
  // ------------------------------------------------------------------
  const handleExportCSV = useCallback(() => {
    setIsExporting(true);
    setLastError(null);
    try {
      const series = derivePointSeries(plotConfig, liveViewport);

      if (series.length === 0) {
        setLastError(t('errorNoData'));
        return;
      }

      if (series.length === 1) {
        // Single series: simple x,y CSV
        const points = series[0] ?? [];
        const csv = exportToCSV2D(points, {
          delimiter: ',',
          includeHeader: true,
          precision: CSV_SIGNIFICANT_DIGITS,
        });
        downloadBlob(new Blob([csv], { type: 'text/csv' }), `${basename}.csv`);
      } else {
        // Multiple series: interleaved columns x0,y0,x1,y1,..., written with the
        // single-series conventions (CRLF records as in RFC 4180, same rounding)
        const functionCount = series.length;
        const maxRows = Math.max(...series.map((s) => s.length));

        // Build header
        const headers = series.map((_, i) => `x${i},y${i}`).join(',');

        const rows: string[] = [headers];
        for (let row = 0; row < maxRows; row++) {
          const cells: string[] = [];
          for (let col = 0; col < functionCount; col++) {
            const pt = series[col]?.[row];
            if (pt !== undefined) {
              cells.push(csvValue(pt.x), csvValue(pt.y));
            } else {
              cells.push('', '');
            }
          }
          rows.push(cells.join(','));
        }

        const csv = `${rows.join('\r\n')}\r\n`;
        downloadBlob(new Blob([csv], { type: 'text/csv' }), `${basename}.csv`);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : t('errorCsv');
      setLastError(message);
      console.error('[PlotExportToolbar] CSV export error:', err);
    } finally {
      setIsExporting(false);
    }
  }, [plotConfig, liveViewport, basename, t]);

  // ------------------------------------------------------------------
  // Render
  // ------------------------------------------------------------------
  const pngDisabled = renderer === null;

  return (
    <div className={`relative inline-flex flex-col items-end gap-1 ${className}`}>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="outline"
            size="sm"
            aria-label={t('label')}
            aria-haspopup="menu"
            disabled={isExporting}
            className="
              border-border/60
              hover:bg-accent/80 hover:border-border
              text-foreground
              focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring
              gap-1.5 bg-background
            "
          >
            {isExporting ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="size-4" aria-hidden="true" />
            )}
            <span>{t('trigger')}</span>
            <ChevronDown className="size-3 opacity-60" aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>

        <DropdownMenuContent
          align="end"
          sideOffset={6}
          className="
            min-w-[180px]
            bg-popover/95 backdrop-blur-md
            border-border/70
          "
        >
          <DropdownMenuLabel className="text-xs text-muted-foreground font-normal">
            {t('heading')}
          </DropdownMenuLabel>
          <DropdownMenuSeparator />

          {/* PNG sub-menu with resolution options */}
          <DropdownMenuSub>
            <DropdownMenuSubTrigger
              disabled={pngDisabled}
              aria-disabled={pngDisabled}
              className="gap-2"
            >
              <Image className="size-4 text-muted-foreground" aria-hidden="true" />
              <span>{t('png')}</span>
              {pngDisabled && (
                <span className="ml-auto text-xs text-muted-foreground">{t('pngLoading')}</span>
              )}
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent
              className="
                bg-popover/95 backdrop-blur-md
                border-border/70
              "
            >
              <DropdownMenuLabel className="text-xs text-muted-foreground font-normal">
                {t('resolution')}
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={() => {
                  void handleExportPNG(1);
                }}
                className="gap-2 cursor-pointer"
              >
                <span className="text-xs font-mono text-muted-foreground w-6">1x</span>
                {t('standard')}
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => {
                  void handleExportPNG(2);
                }}
                className="gap-2 cursor-pointer"
              >
                <span className="text-xs font-mono text-muted-foreground w-6">2x</span>
                {t('retina')}
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => {
                  void handleExportPNG(4);
                }}
                className="gap-2 cursor-pointer"
              >
                <span className="text-xs font-mono text-muted-foreground w-6">4x</span>
                {t('highRes')}
              </DropdownMenuItem>
            </DropdownMenuSubContent>
          </DropdownMenuSub>

          {/* SVG export */}
          <DropdownMenuItem onSelect={handleExportSVG} className="gap-2 cursor-pointer">
            <FileCode className="size-4 text-muted-foreground" aria-hidden="true" />
            {t('svg')}
          </DropdownMenuItem>

          {/* CSV export */}
          <DropdownMenuItem onSelect={handleExportCSV} className="gap-2 cursor-pointer">
            <FileText className="size-4 text-muted-foreground" aria-hidden="true" />
            {t('csv')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Inline error message — announced to screen readers via role="alert" */}
      {lastError !== null && (
        <p
          role="alert"
          aria-live="assertive"
          className="text-xs text-destructive max-w-[200px] text-right"
        >
          {lastError}
        </p>
      )}
    </div>
  );
}

'use client';

/**
 * Analysis panel shown below 2D plots.
 *
 * Computes numerically:
 *  - X-intercepts  (where f(x) ≈ 0) via bisection
 *  - Y-intercepts  (f(0) if x=0 is in domain)
 *  - Local minima and maxima (first-derivative sign changes + second-derivative test)
 *  - Inflection points (second-derivative sign changes)
 *  - Vertical asymptotes (where |f(x)| → ∞ with sign change detection)
 *  - Pairwise intersections between multiple functions
 *
 * Uses bisection-based root finding throughout (poles are rejected, tangent
 * roots are detected). All work is done inside a single `useMemo` over a
 * deferred viewport, so panning stays responsive.
 *
 * @module components/plots/PlotAnalysisPanel
 */

import {
  ArrowDownUp,
  ChevronDown,
  ChevronRight,
  Crosshair,
  GitCommitHorizontal,
  MoveHorizontal,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { AnimatePresence, m } from 'motion/react';
import { useFormatter, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { useDeferredValue, useId, useMemo, useState } from 'react';

// --------------------------------------------------------------------------
// Types
// --------------------------------------------------------------------------

export interface AnalysisFunction {
  fn: (x: number) => number;
  label?: string;
  color: string;
}

export interface PlotAnalysisPanelProps {
  functions: AnalysisFunction[];
  viewport: {
    xMin: number;
    xMax: number;
    yMin: number;
    yMax: number;
  };
  /** Number of initial uniform samples for root / extrema detection */
  samples?: number;
  className?: string;
}

interface FoundPoint {
  x: number;
  y: number;
}

interface AsymptoteInfo {
  /** x value of the vertical asymptote */
  value: number;
}

interface FunctionAnalysis {
  label: string;
  color: string;
  xIntercepts: FoundPoint[];
  yIntercept: FoundPoint | null;
  localMinima: FoundPoint[];
  localMaxima: FoundPoint[];
  inflectionPoints: FoundPoint[];
  asymptotes: AsymptoteInfo[];
}

interface IntersectionPoint {
  x: number;
  y: number;
  labels: [string, string];
  colors: [string, string];
}

// --------------------------------------------------------------------------
// Numerical helpers
// --------------------------------------------------------------------------

const EPSILON = 1e-10;

/** Relative residual a bisection result may carry to count as a genuine zero. */
const ROOT_RESIDUAL_TOLERANCE = 1e-6;

/** |f(root)| beyond this multiple of the neighbouring samples marks a pole. */
const POLE_RATIO = 1e3;

/**
 * Bisection root finder.  Finds x in [a, b] such that f(x) ≈ 0.
 * Returns null if f(a) and f(b) do not bracket a root, or if the bracket
 * collapses onto a discontinuity (pole): a genuine zero leaves a residual
 * |f(x)| that is tiny relative to the end-point magnitudes, a pole does not.
 */
export function bisect(
  f: (x: number) => number,
  a: number,
  b: number,
  maxIter = 40,
): number | null {
  let fa = f(a);
  const fb0 = f(b);
  const scale = Math.max(1, Math.abs(fa), Math.abs(fb0));

  if (!Number.isFinite(fa) || !Number.isFinite(fb0)) return null;
  if (fa * fb0 > 0) return null; // no sign change

  const accept = (x: number, fx: number): number | null =>
    Math.abs(fx) <= ROOT_RESIDUAL_TOLERANCE * scale ? x : null;

  for (let i = 0; i < maxIter; i++) {
    const mid = (a + b) / 2;
    const fm = f(mid);
    if (!Number.isFinite(fm)) return null;
    if (Math.abs(fm) < EPSILON || (b - a) / 2 < EPSILON) return accept(mid, fm);
    if (fa * fm < 0) {
      b = mid;
    } else {
      a = mid;
      fa = fm;
    }
  }
  const mid = (a + b) / 2;
  return accept(mid, f(mid));
}

/**
 * Minimises |f| over [lo, hi] by ternary search and returns the abscissa.
 * Used to locate even-multiplicity (tangent) roots that never change sign.
 */
function minimiseAbs(f: (x: number) => number, lo: number, hi: number): number {
  let a = lo;
  let b = hi;
  for (let i = 0; i < 80; i++) {
    const m1 = a + (b - a) / 3;
    const m2 = b - (b - a) / 3;
    if (Math.abs(f(m1)) <= Math.abs(f(m2))) b = m2;
    else a = m1;
  }
  return (a + b) / 2;
}

/**
 * Finds all roots of f in [xMin, xMax] by scanning with `samples` uniform
 * intervals. Three kinds of root are reported:
 *  - sign changes between samples, refined by bisection (poles are rejected);
 *  - isolated samples where f is exactly 0 (zero plateaus are not roots);
 *  - tangent roots (even multiplicity, e.g. x^2): a local minimum of |f| over
 *    three same-sign samples that refines to |f| ≈ 0.
 * Results are sorted ascending.
 */
export function findRoots(
  f: (x: number) => number,
  xMin: number,
  xMax: number,
  samples: number,
): number[] {
  const roots: number[] = [];
  const step = (xMax - xMin) / samples;
  const addRoot = (root: number) => {
    if (!roots.some((r) => Math.abs(r - root) < step * 0.5)) {
      roots.push(root);
    }
  };

  const slack = step * 1e-9;
  const isFiniteNonzero = (x: number): boolean => {
    const v = f(x);
    return Number.isFinite(v) && v !== 0;
  };
  // A zero sample is a root only when every in-range neighbouring sample is finite and nonzero;
  // a zero plateau (for example underflow of exp(-x^2)) is not a list of roots.
  const isIsolatedZero = (x: number): boolean =>
    (x - step < xMin - slack || isFiniteNonzero(x - step)) &&
    (x + step > xMax + slack || isFiniteNonzero(x + step));

  let prev2Y = Number.NaN;
  let prevX = xMin;
  let prevY = f(xMin);
  if (prevY === 0 && isIsolatedZero(xMin)) addRoot(xMin);

  for (let i = 1; i <= samples; i++) {
    const x = xMin + i * step;
    const y = f(x);

    if (y === 0) {
      if (isIsolatedZero(x)) addRoot(x);
    } else if (Number.isFinite(prevY) && Number.isFinite(y) && prevY * y < 0) {
      const root = bisect(f, prevX, x);
      if (root !== null) addRoot(root);
    } else if (
      Number.isFinite(prev2Y) &&
      Number.isFinite(prevY) &&
      Number.isFinite(y) &&
      prev2Y * prevY > 0 &&
      prevY * y > 0 &&
      Math.abs(prevY) <= Math.abs(prev2Y) &&
      Math.abs(prevY) <= Math.abs(y)
    ) {
      // |f| has a sampled local minimum with no sign change: look for a tangent root
      const candidate = minimiseAbs(f, x - 2 * step, x);
      const fc = f(candidate);
      const scale = Math.max(Math.abs(prev2Y), Math.abs(y));
      if (Number.isFinite(fc) && Math.abs(fc) <= 1e-9 * scale) addRoot(candidate);
    }

    prev2Y = prevY;
    prevX = x;
    prevY = y;
  }

  return roots.sort((p, q) => p - q);
}

/**
 * Finds local extrema of f in [xMin, xMax] by detecting sign changes in the
 * numerical first derivative (central differences) and classifying via the
 * second derivative.
 */
export function findExtrema(
  f: (x: number) => number,
  xMin: number,
  xMax: number,
  samples: number,
): { minima: number[]; maxima: number[] } {
  const h = (xMax - xMin) / (samples * 10); // finer grid for derivative
  const minima: number[] = [];
  const maxima: number[] = [];

  const deriv = (x: number) => (f(x + h) - f(x - h)) / (2 * h);

  const step = (xMax - xMin) / samples;
  let prevX = xMin + h;
  let prevD = deriv(prevX);

  for (let i = 1; i <= samples; i++) {
    const x = xMin + i * step;
    const d = deriv(x);

    if (Number.isFinite(prevD) && Number.isFinite(d) && prevD * d < 0) {
      const root = bisect(deriv, prevX, x);
      // A pole of f (e.g. x = 0 for 1/x^2) flips the sign of f' without being an
      // extremum: f(root) dwarfs the neighbouring samples.
      const fRoot = root === null ? Number.NaN : f(root);
      const isPole =
        !Number.isFinite(fRoot) ||
        Math.abs(fRoot) > POLE_RATIO * Math.max(1, Math.abs(f(prevX)), Math.abs(f(x)));
      if (root !== null && !isPole) {
        const isDuplicate =
          minima.some((r) => Math.abs(r - root) < step * 0.5) ||
          maxima.some((r) => Math.abs(r - root) < step * 0.5);

        if (!isDuplicate) {
          // Second derivative sign to classify
          const d2 = (deriv(root + h) - deriv(root - h)) / (2 * h);
          if (Number.isFinite(d2)) {
            if (d2 > 0) minima.push(root);
            else maxima.push(root);
          }
        }
      }
    }

    prevX = x;
    prevD = d;
  }

  return { minima, maxima };
}

/**
 * Finds inflection points of f by detecting sign changes in the numerical
 * second derivative.  An inflection point is where f''(x) changes sign.
 */
function findInflectionPoints(
  f: (x: number) => number,
  xMin: number,
  xMax: number,
  samples: number,
): number[] {
  const h = (xMax - xMin) / (samples * 10);
  const step = (xMax - xMin) / samples;
  const inflections: number[] = [];

  // Second derivative via central differences
  const d2 = (x: number) => (f(x + h) - 2 * f(x) + f(x - h)) / (h * h);

  let prevX = xMin + 2 * h;
  let prevD2 = d2(prevX);

  for (let i = 1; i <= samples; i++) {
    const x = xMin + i * step;
    const dd = d2(x);

    if (Number.isFinite(prevD2) && Number.isFinite(dd) && prevD2 * dd < 0) {
      const root = bisect(d2, prevX, x);
      if (root !== null) {
        const isDuplicate = inflections.some((r) => Math.abs(r - root) < step * 0.5);
        if (!isDuplicate) {
          // Confirm f''(x) actually changes sign (not just a touching zero)
          const leftD2 = d2(root - step * 0.1);
          const rightD2 = d2(root + step * 0.1);
          if (Number.isFinite(leftD2) && Number.isFinite(rightD2) && leftD2 * rightD2 < 0) {
            inflections.push(root);
          }
        }
      }
    }

    prevX = x;
    prevD2 = dd;
  }

  return inflections;
}

/**
 * Detects vertical asymptotes by looking for x values where the function
 * transitions between finite and infinite values (or very large values with
 * a sign change, suggesting a pole).
 *
 * Returns x-coordinates of suspected vertical asymptotes within [xMin, xMax].
 */
function findVerticalAsymptotes(
  f: (x: number) => number,
  xMin: number,
  xMax: number,
  samples: number,
): number[] {
  const LARGE = 1e6;
  const step = (xMax - xMin) / samples;
  const asymptotes: number[] = [];

  for (let i = 0; i < samples; i++) {
    const x0 = xMin + i * step;
    const x1 = xMin + (i + 1) * step;
    const y0 = f(x0);
    const y1 = f(x1);

    // Detect: one side finite, other infinite — or magnitude blows up with sign change
    const bothFinite = Number.isFinite(y0) && Number.isFinite(y1);
    const oneBlow =
      (Number.isFinite(y0) && !Number.isFinite(y1)) ||
      (!Number.isFinite(y0) && Number.isFinite(y1));
    const largeMagnitudeSignChange =
      bothFinite && Math.abs(y0) > LARGE && Math.abs(y1) > LARGE && y0 * y1 < 0;

    if (oneBlow || largeMagnitudeSignChange) {
      // Binary search for the discontinuity location
      let lo = x0;
      let hi = x1;
      for (let iter = 0; iter < 30; iter++) {
        const mid = (lo + hi) / 2;
        const ym = f(mid);
        if (!Number.isFinite(ym) || Math.abs(ym) > LARGE) {
          hi = mid;
        } else {
          lo = mid;
        }
      }
      const xAsym = (lo + hi) / 2;
      const isDuplicate = asymptotes.some((a) => Math.abs(a - xAsym) < step);
      if (!isDuplicate) {
        asymptotes.push(xAsym);
      }
    }
  }

  return asymptotes;
}

type NumberFormatter = ReturnType<typeof useFormatter>['number'];

/**
 * Formats a number to a compact, locale-aware string: 5 significant figures
 * with trailing zeros dropped, scientific notation below 1e-4.
 */
function formatValue(format: NumberFormatter, n: number): string {
  if (!Number.isFinite(n)) return '—';
  if (Math.abs(n) < 1e-4 && n !== 0) {
    return format(n, { notation: 'scientific', maximumFractionDigits: 3 });
  }
  return format(n, { maximumSignificantDigits: 5 });
}

// --------------------------------------------------------------------------
// Main analysis hook
// --------------------------------------------------------------------------

function useAnalysis(
  functions: AnalysisFunction[],
  viewport: PlotAnalysisPanelProps['viewport'],
  samples: number,
): { fnAnalyses: FunctionAnalysis[]; intersections: IntersectionPoint[] } {
  // The root/extrema scan is O(samples) per function per viewport; deferring
  // the viewport keeps pan and zoom gestures off the critical path.
  const deferredViewport = useDeferredValue(viewport);
  return useMemo(() => {
    const { xMin, xMax } = deferredViewport;

    const fnAnalyses: FunctionAnalysis[] = functions.map(({ fn, label, color }) => {
      const lbl = label ?? 'f(x)';

      // X-intercepts
      const xRoots = findRoots(fn, xMin, xMax, samples);
      const xIntercepts: FoundPoint[] = xRoots.map((x) => ({ x, y: 0 }));

      // Y-intercept: f(0) if 0 is in domain
      let yIntercept: FoundPoint | null = null;
      if (xMin <= 0 && 0 <= xMax) {
        const y0 = fn(0);
        if (Number.isFinite(y0)) {
          yIntercept = { x: 0, y: y0 };
        }
      }

      // Extrema
      const { minima, maxima } = findExtrema(fn, xMin, xMax, samples);
      const localMinima: FoundPoint[] = minima.map((x) => ({ x, y: fn(x) }));
      const localMaxima: FoundPoint[] = maxima.map((x) => ({ x, y: fn(x) }));

      // Inflection points
      const inflectionXs = findInflectionPoints(fn, xMin, xMax, samples);
      const inflectionPoints: FoundPoint[] = inflectionXs.map((x) => ({ x, y: fn(x) }));

      // Asymptotes
      const verticalAsymptoteXs = findVerticalAsymptotes(fn, xMin, xMax, samples);
      const asymptotes: AsymptoteInfo[] = verticalAsymptoteXs.map((value) => ({ value }));

      return {
        label: lbl,
        color,
        xIntercepts,
        yIntercept,
        localMinima,
        localMaxima,
        inflectionPoints,
        asymptotes,
      };
    });

    // Pairwise intersections
    const intersections: IntersectionPoint[] = [];
    for (let i = 0; i < functions.length - 1; i++) {
      for (let j = i + 1; j < functions.length; j++) {
        const fi = functions[i]!;
        const fj = functions[j]!;
        const diff = (x: number) => fi.fn(x) - fj.fn(x);
        const roots = findRoots(diff, xMin, xMax, samples);
        for (const x of roots) {
          const y = fi.fn(x);
          if (!Number.isFinite(y)) continue;
          const isDuplicate = intersections.some(
            (pt) => Math.abs(pt.x - x) < (xMax - xMin) / samples,
          );
          if (!isDuplicate) {
            intersections.push({
              x,
              y,
              labels: [fi.label ?? 'f', fj.label ?? 'g'],
              colors: [fi.color, fj.color],
            });
          }
        }
      }
    }

    return { fnAnalyses, intersections };
  }, [functions, deferredViewport, samples]);
}

// --------------------------------------------------------------------------
// Sub-components
// --------------------------------------------------------------------------

function PointBadge({ label, color }: { label: string; color: string }) {
  return (
    <span
      className="
        inline-flex items-center px-2 py-0.5 rounded-md text-xs font-mono
        bg-background/60 border border-border
        text-foreground/90
      "
      style={{ borderLeftColor: color, borderLeftWidth: 2 }}
    >
      {label}
    </span>
  );
}

function SectionRow({
  icon,
  title,
  points,
  color,
  emptyText,
  formatPoint,
}: {
  icon: ReactNode;
  title: string;
  points: FoundPoint[];
  color: string;
  emptyText: string;
  formatPoint: (point: FoundPoint) => string;
}) {
  return (
    <div className="flex items-start gap-2 text-xs">
      <span className="mt-0.5 shrink-0" style={{ color }}>
        {icon}
      </span>
      <div className="flex-1 min-w-0">
        <span className="font-medium text-foreground/80 mr-2">{title}:</span>
        {points.length === 0 ? (
          <span className="text-muted-foreground italic">{emptyText}</span>
        ) : (
          <span className="flex flex-wrap gap-1 mt-0.5">
            {points.map((p, index) => (
              <PointBadge key={`${p.x}-${index}`} label={formatPoint(p)} color={color} />
            ))}
          </span>
        )}
      </div>
    </div>
  );
}

function AsymptoteRow({
  asymptotes,
  color,
  title,
  emptyText,
  formatAsymptote,
}: {
  asymptotes: AsymptoteInfo[];
  color: string;
  title: string;
  emptyText: string;
  formatAsymptote: (asymptote: AsymptoteInfo) => string;
}) {
  return (
    <div className="flex items-start gap-2 text-xs">
      <span className="mt-0.5 shrink-0" style={{ color }}>
        <MoveHorizontal className="size-3 rotate-90" />
      </span>
      <div className="flex-1 min-w-0">
        <span className="font-medium text-foreground/80 mr-2">{title}:</span>
        {asymptotes.length === 0 ? (
          <span className="text-muted-foreground italic">{emptyText}</span>
        ) : (
          <span className="flex flex-wrap gap-1 mt-0.5">
            {asymptotes.map((a, index) => (
              <span
                key={`${a.value}-${index}`}
                className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-mono bg-orange-950/40 border border-orange-500/30 text-orange-200"
                style={{ borderLeftColor: color, borderLeftWidth: 2 }}
              >
                {formatAsymptote(a)}
              </span>
            ))}
          </span>
        )}
      </div>
    </div>
  );
}

// --------------------------------------------------------------------------
// Main component
// --------------------------------------------------------------------------

export function PlotAnalysisPanel({
  functions,
  viewport,
  samples = 400,
  className = '',
}: PlotAnalysisPanelProps) {
  const t = useTranslations('plots.analysisPanel');
  const format = useFormatter();
  const [isOpen, setIsOpen] = useState(true);
  const bodyId = useId();
  const { fnAnalyses, intersections } = useAnalysis(functions, viewport, samples);

  const num = (n: number): string => formatValue(format.number, n);
  const formatPoint = (p: FoundPoint): string => `(${num(p.x)}, ${num(p.y)})`;
  const formatAsymptote = (a: AsymptoteInfo): string => `x = ${num(a.value)}`;

  const hasAnyData =
    fnAnalyses.some(
      (a) =>
        a.xIntercepts.length > 0 ||
        a.yIntercept ||
        a.localMinima.length > 0 ||
        a.localMaxima.length > 0 ||
        a.inflectionPoints.length > 0 ||
        a.asymptotes.length > 0,
    ) || intersections.length > 0;

  return (
    <section
      className={[
        'rounded-xl overflow-hidden',
        'bg-linear-to-br/oklab from-background/60 via-card/50 to-background/60',
        'backdrop-blur-md border border-border',
        'shadow-[0_8px_32px_0_oklch(0_0_0_/_0.37)]',
        className,
      ].join(' ')}
      aria-label={t('panelLabel')}
    >
      {/* Header / toggle */}
      <button
        type="button"
        onClick={() => setIsOpen((o) => !o)}
        className="
          w-full flex items-center justify-between gap-2
          px-4 py-3
          text-sm font-semibold text-foreground/90
          hover:bg-white/5 transition-colors duration-150
          focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring
        "
        aria-expanded={isOpen}
        aria-controls={bodyId}
      >
        <div className="flex items-center gap-2">
          <Crosshair className="size-4 text-cyan-400" />
          <span>{t('title')}</span>
          {!hasAnyData && (
            <span className="text-xs text-muted-foreground font-normal">{t('noPoints')}</span>
          )}
        </div>
        {isOpen ? (
          <ChevronDown className="size-4 text-muted-foreground" />
        ) : (
          <ChevronRight className="size-4 text-muted-foreground" />
        )}
      </button>

      <AnimatePresence initial={false}>
        {isOpen && (
          <m.div
            id={bodyId}
            key="body"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25, ease: [0.4, 0, 0.2, 1] }}
            className="overflow-hidden"
          >
            <div className="px-4 pb-4 space-y-4 border-t border-border/50 pt-3">
              {/* Per-function analysis */}
              {fnAnalyses.map((analysis, fnIndex) => (
                <section
                  key={`${analysis.label}-${fnIndex}`}
                  className="space-y-2"
                  aria-label={t('functionLabel', { label: analysis.label })}
                >
                  {/* Function header with color swatch */}
                  <div className="flex items-center gap-2">
                    <span
                      className="inline-block size-3 rounded-full ring-1 ring-white/20"
                      style={{ background: analysis.color }}
                      aria-hidden="true"
                    />
                    <span
                      className="text-xs font-semibold font-mono"
                      style={{ color: analysis.color }}
                    >
                      {analysis.label}
                    </span>
                  </div>

                  <div className="pl-5 space-y-1.5">
                    {/* X-intercepts */}
                    <SectionRow
                      icon={<ArrowDownUp className="size-3" />}
                      title={t('xIntercepts')}
                      points={analysis.xIntercepts}
                      color={analysis.color}
                      emptyText={t('noneInViewport')}
                      formatPoint={formatPoint}
                    />

                    {/* Y-intercept */}
                    <div className="flex items-start gap-2 text-xs">
                      <span className="mt-0.5 shrink-0" style={{ color: analysis.color }}>
                        <ArrowDownUp className="size-3 rotate-90" />
                      </span>
                      <div className="flex-1 min-w-0">
                        <span className="font-medium text-foreground/80 mr-2">
                          {t('yIntercept')}:
                        </span>
                        {analysis.yIntercept ? (
                          <PointBadge
                            label={formatPoint(analysis.yIntercept)}
                            color={analysis.color}
                          />
                        ) : (
                          <span className="text-muted-foreground italic">
                            {viewport.xMin > 0 || viewport.xMax < 0
                              ? t('zeroNotInViewport')
                              : t('undefinedAtZero')}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Local maxima */}
                    <SectionRow
                      icon={<TrendingUp className="size-3" />}
                      title={t('localMaxima')}
                      points={analysis.localMaxima}
                      color={analysis.color}
                      emptyText={t('noneInViewport')}
                      formatPoint={formatPoint}
                    />

                    {/* Local minima */}
                    <SectionRow
                      icon={<TrendingDown className="size-3" />}
                      title={t('localMinima')}
                      points={analysis.localMinima}
                      color={analysis.color}
                      emptyText={t('noneInViewport')}
                      formatPoint={formatPoint}
                    />

                    {/* Inflection points */}
                    <SectionRow
                      icon={<GitCommitHorizontal className="size-3" />}
                      title={t('inflections')}
                      points={analysis.inflectionPoints}
                      color={analysis.color}
                      emptyText={t('noneInViewport')}
                      formatPoint={formatPoint}
                    />

                    {/* Asymptotes */}
                    <AsymptoteRow
                      asymptotes={analysis.asymptotes}
                      color={analysis.color}
                      title={t('verticalAsymptotes')}
                      emptyText={t('noneDetected')}
                      formatAsymptote={formatAsymptote}
                    />
                  </div>
                </section>
              ))}

              {/* Pairwise intersections (only when > 1 function) */}
              {functions.length > 1 && (
                <section
                  className="space-y-2 border-t border-border/40 pt-3"
                  aria-label={t('intersectionsLabel')}
                >
                  <div className="flex items-center gap-2">
                    <Crosshair className="size-3.5 text-amber-400" />
                    <span className="text-xs font-semibold text-amber-300">
                      {t('intersections')}
                    </span>
                  </div>

                  {intersections.length === 0 ? (
                    <p className="text-xs text-muted-foreground italic pl-5">
                      {t('noIntersections')}
                    </p>
                  ) : (
                    <div className="pl-5 flex flex-wrap gap-1.5">
                      {intersections.map((pt, index) => (
                        <span
                          key={`${pt.labels[0]}∩${pt.labels[1]}-${index}`}
                          className="
                            inline-flex items-center gap-1
                            px-2 py-0.5 rounded-md text-xs font-mono
                            bg-amber-950/40 border border-amber-500/30 text-amber-200
                          "
                          title={`${pt.labels[0]} ∩ ${pt.labels[1]}`}
                        >
                          {/* Tiny dual color dot */}
                          <span className="flex gap-0.5">
                            <span
                              className="size-1.5 rounded-full"
                              style={{ background: pt.colors[0] }}
                            />
                            <span
                              className="size-1.5 rounded-full"
                              style={{ background: pt.colors[1] }}
                            />
                          </span>
                          {formatPoint(pt)}
                        </span>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {/* Numerical note */}
              <p className="text-[10px] text-muted-foreground/60 border-t border-border/30 pt-2">
                {t('note')}
              </p>
            </div>
          </m.div>
        )}
      </AnimatePresence>
    </section>
  );
}

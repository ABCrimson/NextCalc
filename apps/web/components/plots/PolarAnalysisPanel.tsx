'use client';

/**
 * Polar Analysis Panel
 *
 * Shown below polar plots. Computes numerically:
 *  - Curve type classification (rose, cardioid, limacon, spiral, lemniscate, circle, etc.)
 *  - Symmetry detection (x-axis, y-axis, origin)
 *  - Number of petals / loops
 *  - Maximum radius
 *  - Swept area via the trapezoidal rule: A = (1/2) * integral(r^2, theta) over one full
 *    trace of the curve ([0, pi] when r(theta + pi) = -r(theta), otherwise [0, 2*pi])
 *
 * @module components/plots/PolarAnalysisPanel
 */

import {
  ChevronDown,
  ChevronRight,
  Compass,
  FlipHorizontal,
  Flower2,
  Maximize2,
  Radar,
  Shapes,
} from 'lucide-react';
import { AnimatePresence, m } from 'motion/react';
import { useFormatter, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { useId, useMemo, useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';

// --------------------------------------------------------------------------
// Types
// --------------------------------------------------------------------------

export interface PolarAnalysisFunction {
  fn: (theta: number) => number;
  label?: string;
  color: string;
  expression?: string;
}

export interface PolarAnalysisPanelProps {
  functions: PolarAnalysisFunction[];
  /** Number of uniform samples for numerical analysis */
  samples?: number;
  className?: string;
}

interface SymmetryInfo {
  xAxis: boolean;
  yAxis: boolean;
  origin: boolean;
}

/** Language-neutral curve classification; the panel translates it at render. */
export type PolarCurveType =
  | 'circle'
  | 'spiral'
  | 'lemniscate'
  | 'rose'
  | 'cardioid'
  | 'limaconInnerLoop'
  | 'limaconDimpled'
  | 'limaconConvex'
  | 'roseLike'
  | 'twoLobed'
  | 'polar';

interface PolarAnalysisResult {
  label: string;
  color: string;
  curveType: PolarCurveType;
  symmetry: SymmetryInfo;
  petalCount: number;
  maxRadius: number;
  enclosedArea: number;
  expression: string;
}

// --------------------------------------------------------------------------
// Numerical helpers
// --------------------------------------------------------------------------

const SYMMETRY_TOLERANCE = 0.05;

/** A radius below this fraction of the maximum radius counts as "at the pole". */
const CUSP_THRESHOLD = 0.02;

/**
 * Check symmetry about x-axis: f(theta) === f(-theta)
 * In polar, x-axis symmetry means r(theta) = r(-theta).
 */
export function checkXAxisSymmetry(fn: (theta: number) => number, samples: number): boolean {
  let totalDiff = 0;
  let totalMag = 0;

  for (let i = 1; i <= samples; i++) {
    const theta = (i / samples) * 2 * Math.PI;
    const r1 = fn(theta);
    const r2 = fn(-theta);

    if (!Number.isFinite(r1) || !Number.isFinite(r2)) continue;

    totalDiff += Math.abs(r1 - r2);
    totalMag += Math.abs(r1) + Math.abs(r2);
  }

  if (totalMag < 1e-10) return true;
  return totalDiff / totalMag < SYMMETRY_TOLERANCE;
}

/**
 * Check symmetry about y-axis: f(pi - theta) === f(theta)
 */
export function checkYAxisSymmetry(fn: (theta: number) => number, samples: number): boolean {
  let totalDiff = 0;
  let totalMag = 0;

  for (let i = 1; i <= samples; i++) {
    const theta = (i / samples) * 2 * Math.PI;
    const r1 = fn(theta);
    const r2 = fn(Math.PI - theta);

    if (!Number.isFinite(r1) || !Number.isFinite(r2)) continue;

    totalDiff += Math.abs(r1 - r2);
    totalMag += Math.abs(r1) + Math.abs(r2);
  }

  if (totalMag < 1e-10) return true;
  return totalDiff / totalMag < SYMMETRY_TOLERANCE;
}

/**
 * Check symmetry about origin: f(theta + pi) === f(theta)
 * or equivalently f(theta + pi) === -f(theta) (point symmetry through origin).
 */
export function checkOriginSymmetry(fn: (theta: number) => number, samples: number): boolean {
  let totalDiffSame = 0;
  let totalDiffNeg = 0;
  let totalMag = 0;

  for (let i = 1; i <= samples; i++) {
    const theta = (i / samples) * 2 * Math.PI;
    const r1 = fn(theta);
    const r2 = fn(theta + Math.PI);

    if (!Number.isFinite(r1) || !Number.isFinite(r2)) continue;

    totalDiffSame += Math.abs(r1 - r2);
    totalDiffNeg += Math.abs(r1 + r2);
    totalMag += Math.abs(r1) + Math.abs(r2);
  }

  if (totalMag < 1e-10) return true;
  // Origin symmetric if f(theta+pi) = f(theta) OR f(theta+pi) = -f(theta)
  return (
    totalDiffSame / totalMag < SYMMETRY_TOLERANCE || totalDiffNeg / totalMag < SYMMETRY_TOLERANCE
  );
}

/**
 * Counts petals over one full trace of the curve (see tracePeriod). Samples
 * r(theta) at i * period / samples, treats non-finite values and
 * |r| <= 1e-9 * max|r| as zero, and counts maximal runs of constant nonzero
 * sign. When |r(0)| is nonzero the first and last runs are one petal across
 * theta = 0, so one run is subtracted. A curve whose r never changes sign
 * falls back to countDistinctLobes.
 */
export function countPetals(fn: (theta: number) => number, samples: number): number {
  const period = tracePeriod(fn, samples);
  const values: number[] = [];
  let maxAbs = 0;
  for (let i = 0; i <= samples; i++) {
    const r = fn((i * period) / samples);
    values.push(r);
    if (Number.isFinite(r) && Math.abs(r) > maxAbs) maxAbs = Math.abs(r);
  }
  const eps = 1e-9 * maxAbs;

  let runs = 0;
  let lastSign = 0;
  let signChanges = 0;
  for (const r of values) {
    const sign = Number.isFinite(r) && Math.abs(r) > eps ? Math.sign(r) : 0;
    if (sign === 0) continue;
    if (sign !== lastSign) {
      runs++;
      if (lastSign !== 0) signChanges++;
      lastSign = sign;
    }
  }

  if (signChanges === 0) {
    return countDistinctLobes(fn, samples);
  }

  const first = values[0];
  const startsNonzero = first !== undefined && Number.isFinite(first) && Math.abs(first) > eps;
  return startsNonzero ? runs - 1 : runs;
}

/**
 * For functions that stay positive (like cardioids, limacons without inner loop),
 * count the number of distinct radial maxima as "lobes".
 */
function countDistinctLobes(fn: (theta: number) => number, samples: number): number {
  const step = (2 * Math.PI) / samples;
  let lobes = 0;
  let wasDecreasing = false;

  let prevR = fn(0);

  for (let i = 1; i <= samples; i++) {
    const theta = i * step;
    const r = fn(theta);
    if (!Number.isFinite(r) || !Number.isFinite(prevR)) {
      prevR = r;
      continue;
    }

    const isDecreasing = r < prevR;
    // Detect a transition from increasing to decreasing = a local max = a lobe peak
    if (isDecreasing && !wasDecreasing && i > 1) {
      lobes++;
    }
    wasDecreasing = isDecreasing;
    prevR = r;
  }

  return lobes;
}

/** Relative tolerance for r(theta + pi) = -r(theta). */
const HALF_TURN_TOLERANCE = 1e-6;

/**
 * Length of one full trace of the curve: pi when r(theta + pi) = -r(theta)
 * (odd-n roses r = cos(n*theta) are traced twice over [0, 2*pi]), 2*pi otherwise.
 */
function tracePeriod(fn: (theta: number) => number, samples: number): number {
  let diff = 0;
  let mag = 0;
  for (let i = 0; i < samples; i++) {
    const theta = (i / samples) * 2 * Math.PI;
    const r1 = fn(theta);
    const r2 = fn(theta + Math.PI);
    if (!Number.isFinite(r1) || !Number.isFinite(r2)) return 2 * Math.PI;
    diff += Math.abs(r1 + r2);
    mag += Math.abs(r1) + Math.abs(r2);
  }
  return mag > 0 && diff / mag < HALF_TURN_TOLERANCE ? Math.PI : 2 * Math.PI;
}

/**
 * Area swept by the radius vector over one full trace of the curve:
 * A = (1/2) * integral(r^2 dtheta), by the trapezoidal rule. Regions the curve
 * overlaps itself on (a limacon's inner loop) are counted once per pass.
 */
export function computeArea(fn: (theta: number) => number, samples: number): number {
  const period = tracePeriod(fn, samples);
  const step = period / samples;
  let area = 0;

  for (let i = 0; i <= samples; i++) {
    const r = fn(i * step);
    if (!Number.isFinite(r)) continue;
    const weight = i === 0 || i === samples ? 0.5 : 1;
    area += weight * r * r * step;
  }

  return area / 2;
}

/**
 * Find max |r| over [0, 2*pi].
 */
function computeMaxRadius(fn: (theta: number) => number, samples: number): number {
  const step = (2 * Math.PI) / samples;
  let maxR = 0;

  for (let i = 0; i <= samples; i++) {
    const theta = i * step;
    const r = fn(theta);

    if (Number.isFinite(r)) {
      maxR = Math.max(maxR, Math.abs(r));
    }
  }

  return maxR;
}

/**
 * Classify the polar curve type by analyzing its shape and expression. The
 * result is a type code; the petal or lobe count of the rose types travels
 * separately as `petalCount`.
 */
export function classifyCurve(
  fn: (theta: number) => number,
  petalCount: number,
  _maxR: number,
  symmetry: SymmetryInfo,
  expression: string,
  samples: number,
): PolarCurveType {
  const expr = expression.toLowerCase().replace(/\s/g, '');

  // Check if it's a constant (circle)
  const step = (2 * Math.PI) / samples;
  let isConstant = true;
  const firstR = fn(0);
  for (let i = 1; i <= samples; i++) {
    const theta = i * step;
    const r = fn(theta);
    if (Number.isFinite(r) && Math.abs(r - firstR) > 0.01 * Math.max(1, Math.abs(firstR))) {
      isConstant = false;
      break;
    }
  }
  if (isConstant && Number.isFinite(firstR)) return 'circle';

  // Check for spiral: r increases or decreases monotonically with theta
  if (isSpiral(fn, samples)) return 'spiral';

  // Check for lemniscate pattern: r^2 = a*cos(2*theta) or r^2 = a*sin(2*theta)
  if (expr.includes('sqrt') && (expr.includes('cos(2') || expr.includes('sin(2'))) {
    return 'lemniscate';
  }

  // Rose curves: r = a*cos(n*theta) or r = a*sin(n*theta)
  // Characterized by having multiple symmetric petals with zero crossings
  if (petalCount >= 3 && (symmetry.xAxis || symmetry.yAxis || symmetry.origin)) {
    return 'rose';
  }

  // Cardioid: r = a(1 + cos(theta)) or r = a(1 + sin(theta))
  // Has exactly one cusp (r touches zero once) and one lobe
  if (isCardioid(fn, samples)) return 'cardioid';

  // Limacon with inner loop: r = a + b*cos(theta) where |b| > |a|
  // Has an inner loop (r goes negative)
  if (hasInnerLoop(fn, samples) && petalCount <= 2) return 'limaconInnerLoop';

  // Dimpled limacon: r = a + b*cos(theta) where |a| > |b| but close
  // No inner loop, but has a dimple
  if (petalCount <= 2 && isDimpled(fn, samples)) return 'limaconDimpled';

  // Convex limacon: r = a + b*cos(theta) where |a| >> |b|
  if (petalCount <= 2 && !isConstant) return 'limaconConvex';

  // Rose with offset (e.g., r = 2 + sin(3*theta))
  if (petalCount >= 3) return 'roseLike';

  // Generic fallback
  if (petalCount === 2) return 'twoLobed';
  return 'polar';
}

/**
 * Detect if the curve is a spiral (r monotonically increases or decreases).
 */
function isSpiral(fn: (theta: number) => number, samples: number): boolean {
  const step = (2 * Math.PI) / samples;
  let increasing = 0;
  let decreasing = 0;
  let prevR = fn(0);

  for (let i = 1; i <= samples; i++) {
    const theta = i * step;
    const r = fn(theta);
    if (!Number.isFinite(r) || !Number.isFinite(prevR)) {
      prevR = r;
      continue;
    }

    if (r > prevR + 0.001) increasing++;
    else if (r < prevR - 0.001) decreasing++;
    prevR = r;
  }

  const total = increasing + decreasing;
  if (total === 0) return false;
  // Spiral if predominantly one direction (>85% increasing or decreasing)
  return increasing / total > 0.85 || decreasing / total > 0.85;
}

/**
 * Detect if curve is a cardioid: r touches zero in exactly one contiguous angular
 * region (a cusp) and has a single lobe. "Near zero" is relative to the curve's
 * own maximum radius so the answer does not depend on the sampling density.
 */
function isCardioid(fn: (theta: number) => number, samples: number): boolean {
  const step = (2 * Math.PI) / samples;
  const radii: number[] = [];
  let maxR = 0;

  for (let i = 0; i < samples; i++) {
    const r = Math.abs(fn(i * step));
    radii.push(r);
    if (Number.isFinite(r)) maxR = Math.max(maxR, r);
  }
  if (maxR === 0) return false;

  const threshold = CUSP_THRESHOLD * maxR;
  const isNearZero = (i: number) => radii[i]! < threshold;

  // Count contiguous near-zero runs on the circular sample ring.
  let runs = 0;
  for (let i = 0; i < samples; i++) {
    if (isNearZero(i) && !isNearZero((i - 1 + samples) % samples)) runs++;
  }
  return runs === 1;
}

/**
 * Detect if the function has an inner loop (r goes negative).
 */
function hasInnerLoop(fn: (theta: number) => number, samples: number): boolean {
  const step = (2 * Math.PI) / samples;
  let negativeCount = 0;

  for (let i = 0; i <= samples; i++) {
    const theta = i * step;
    const r = fn(theta);
    if (Number.isFinite(r) && r < -0.01) negativeCount++;
  }

  return negativeCount > samples * 0.05;
}

/**
 * Detect if the curve is dimpled (has a local minimum that doesn't reach zero).
 */
function isDimpled(fn: (theta: number) => number, samples: number): boolean {
  const step = (2 * Math.PI) / samples;
  let minR = Infinity;
  let maxR = 0;

  for (let i = 0; i <= samples; i++) {
    const theta = i * step;
    const r = fn(theta);
    if (!Number.isFinite(r)) continue;
    minR = Math.min(minR, r);
    maxR = Math.max(maxR, r);
  }

  // Dimpled if min is positive but close to zero relative to max
  return minR > 0 && minR < maxR * 0.4;
}

type NumberFormatter = ReturnType<typeof useFormatter>['number'];

/**
 * Formats a number to a compact, locale-aware string: up to 4 decimals with
 * trailing zeros dropped, scientific notation below 1e-3.
 */
function formatValue(format: NumberFormatter, n: number): string {
  if (!Number.isFinite(n)) return '--';
  if (Math.abs(n) < 1e-10) return format(0);
  if (Math.abs(n) < 1e-3) return format(n, { notation: 'scientific', maximumFractionDigits: 3 });
  return format(n, { maximumFractionDigits: 4 });
}

// --------------------------------------------------------------------------
// Analysis hook
// --------------------------------------------------------------------------

/** Runs the full numerical analysis of one polar curve. */
export function analyzePolarCurve(
  fn: (theta: number) => number,
  expression: string,
  samples: number,
): Omit<PolarAnalysisResult, 'label' | 'color' | 'expression'> {
  const symmetry: SymmetryInfo = {
    xAxis: checkXAxisSymmetry(fn, samples),
    yAxis: checkYAxisSymmetry(fn, samples),
    origin: checkOriginSymmetry(fn, samples),
  };

  const petalCount = countPetals(fn, samples);
  const maxRadius = computeMaxRadius(fn, samples);
  const enclosedArea = computeArea(fn, samples);
  const curveType = classifyCurve(fn, petalCount, maxRadius, symmetry, expression, samples);

  return { curveType, symmetry, petalCount, maxRadius, enclosedArea };
}

function usePolarAnalysis(
  functions: PolarAnalysisFunction[],
  samples: number,
): PolarAnalysisResult[] {
  return useMemo(() => {
    return functions.map(({ fn, label, color, expression }) => {
      const expr = expression ?? '';
      return {
        label: label ?? 'r(theta)',
        color,
        expression: expr,
        ...analyzePolarCurve(fn, expr, samples),
      };
    });
  }, [functions, samples]);
}

// --------------------------------------------------------------------------
// Sub-components
// --------------------------------------------------------------------------

function AnalysisRow({
  icon,
  label,
  value,
  color,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  color: string;
}) {
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="shrink-0" style={{ color }}>
        {icon}
      </span>
      <span className="text-muted-foreground">{label}</span>
      <span className="ml-auto text-foreground font-medium">{value}</span>
    </div>
  );
}

function SymmetryBadges({ symmetry, color }: { symmetry: SymmetryInfo; color: string }) {
  const t = useTranslations('plots.polarAnalysis');
  const badges: { key: string; label: string; active: boolean }[] = [
    { key: 'x', label: t('symmetryXAxis'), active: symmetry.xAxis },
    { key: 'y', label: t('symmetryYAxis'), active: symmetry.yAxis },
    { key: 'origin', label: t('symmetryOrigin'), active: symmetry.origin },
  ];

  return (
    <div className="flex flex-wrap gap-1.5">
      {badges.map((badge) => (
        <span
          key={badge.key}
          className={[
            'inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium',
            'border transition-colors duration-150',
            badge.active
              ? 'bg-purple-950/50 border-purple-500/40 text-purple-200'
              : 'bg-background/40 border-border text-muted-foreground/60',
          ].join(' ')}
          style={badge.active ? { borderLeftColor: color, borderLeftWidth: 2 } : undefined}
        >
          {badge.active && (
            <span className="size-1.5 rounded-full mr-1.5 bg-purple-400 shadow-[0_0_6px_oklch(0.6268_0.2325_303.9_/_0.5)]" />
          )}
          {badge.label}
        </span>
      ))}
    </div>
  );
}

// --------------------------------------------------------------------------
// Main component
// --------------------------------------------------------------------------

export function PolarAnalysisPanel({
  functions,
  samples = 1000,
  className = '',
}: PolarAnalysisPanelProps) {
  const t = useTranslations('plots.polarAnalysis');
  const format = useFormatter();
  const [isOpen, setIsOpen] = useState(true);
  const bodyId = useId();
  const analyses = usePolarAnalysis(functions, samples);
  const num = (n: number): string => formatValue(format.number, n);

  if (analyses.length === 0) return null;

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
          <Compass className="size-4 text-purple-400" />
          <span>{t('title')}</span>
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
              {analyses.map((analysis, index) => (
                <Card
                  key={`${analysis.label}-${index}`}
                  className="bg-card/50 backdrop-blur-sm border-border"
                >
                  <CardContent className="p-4 space-y-3">
                    {/* Function header with color swatch */}
                    <div className="flex items-center gap-2 mb-1">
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

                    <div className="space-y-2">
                      {/* Curve Type */}
                      <AnalysisRow
                        icon={<Shapes className="size-3" />}
                        label={t('curveTypeLabel')}
                        value={t(`curveType.${analysis.curveType}`, { count: analysis.petalCount })}
                        color={analysis.color}
                      />

                      {/* Symmetry */}
                      <div className="flex items-start gap-2 text-xs">
                        <span className="shrink-0 mt-0.5" style={{ color: analysis.color }}>
                          <FlipHorizontal className="size-3" />
                        </span>
                        <span className="text-muted-foreground shrink-0">{t('symmetry')}</span>
                        <div className="ml-auto">
                          <SymmetryBadges symmetry={analysis.symmetry} color={analysis.color} />
                        </div>
                      </div>

                      {/* Petals / Loops */}
                      <AnalysisRow
                        icon={<Flower2 className="size-3" />}
                        label={t('petalsLabel')}
                        value={
                          analysis.petalCount > 0
                            ? format.number(analysis.petalCount)
                            : t('notAvailable')
                        }
                        color={analysis.color}
                      />

                      {/* Max Radius */}
                      <AnalysisRow
                        icon={<Maximize2 className="size-3" />}
                        label={t('maxRadius')}
                        value={num(analysis.maxRadius)}
                        color={analysis.color}
                      />

                      {/* Swept area */}
                      <AnalysisRow
                        icon={<Radar className="size-3" />}
                        label={t('sweptArea')}
                        value={num(analysis.enclosedArea)}
                        color={analysis.color}
                      />
                    </div>
                  </CardContent>
                </Card>
              ))}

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

'use client';

/**
 * Polar axis labels overlay for 2D polar plots, placed in the frame the 2D renderers draw
 * (POLAR_GRID and polarToPixel from @nextcalc/plot-engine/renderers).
 * Tick labels are plain positioned elements; only the origin marker and the two header chips
 * animate once, and the origin pulse stops under prefers-reduced-motion. The overlay is one
 * image whose label summarizes the radial range.
 * @module components/plots/PolarAxisLabels
 */

import { POLAR_GRID, polarToPixel } from '@nextcalc/plot-engine/renderers';
import { m, useReducedMotion } from 'motion/react';
import { useFormatter, useTranslations } from 'next-intl';
import { useMemo } from 'react';

export interface PolarAxisLabelsProps {
  /** Radial range of the plot; the renderers draw the grid out to `rRange.max`. */
  rRange: {
    min: number;
    max: number;
  };
  width: number;
  height: number;
  showDegrees?: boolean; // Show degrees instead of radians
}

/** Pixels between the outer ring and an angle label's centre, along its ray. */
const ANGLE_LABEL_OFFSET = 16;
/** Closest an angle label's centre comes to the overlay edge. */
const EDGE_PADDING = 14;
/** Minimum arc length, in pixels, between neighbouring angle labels. */
const MIN_LABEL_SPACING = 50;

/**
 * Number of angle labels: the largest divisor of `POLAR_GRID.rays` (12, 6, 4)
 * whose labels sit at least MIN_LABEL_SPACING px apart on a ring of `radius` px,
 * so every label marks a ray the renderers draw.
 */
export function angleLabelCount(radius: number): number {
  const maxLabels = Math.floor((2 * Math.PI * radius) / MIN_LABEL_SPACING);
  const counts = [4, 6, POLAR_GRID.rays];
  return counts.findLast((count) => count <= maxLabels) ?? 4;
}

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

/**
 * Label for the angle `index * 2π / divisions` as a reduced fraction of π
 * ("0", "π/6", "2π/3", "π", "11π/6").
 */
export function formatPiFraction(index: number, divisions: number): string {
  const numerator = 2 * index;
  if (numerator === 0) return '0';
  const divisor = gcd(numerator, divisions);
  const n = numerator / divisor;
  const d = divisions / divisor;
  const top = n === 1 ? 'π' : `${n}π`;
  return d === 1 ? top : `${top}/${d}`;
}

// Animation variants for smooth appearance
const centerPointVariants = {
  hidden: { scale: 0, opacity: 0 },
  visible: {
    scale: 1,
    opacity: 1,
    transition: {
      type: 'spring' as const,
      stiffness: 300,
      damping: 20,
      delay: 0.1,
    },
  },
};

const headerVariants = {
  hidden: { opacity: 0, y: -10 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      delay: 0.1,
      duration: 0.4,
      ease: [0.4, 0, 0.2, 1] as const,
    },
  },
};

/**
 * Polar axis labels component.
 * Labels the grid the renderers draw: one "r=" label per ring (POLAR_GRID.circles
 * rings at r = rMax * i / circles) and angle labels on drawn rays, placed with
 * the renderers' own frame (`polarToPixel`): theta = 0 to the right,
 * counter-clockwise, rMax at min(width, height) / 2 px from the pole.
 */
export function PolarAxisLabels({
  rRange,
  width,
  height,
  showDegrees = false,
}: PolarAxisLabelsProps) {
  const t = useTranslations('plots');
  const format = useFormatter();
  const rMax = rRange.max;
  const center = polarToPixel(0, 0, rMax, width, height);
  const reducedMotion = useReducedMotion();

  // One label per drawn ring, where the ring crosses the theta = 0 ray.
  const radialTicks = useMemo(
    () =>
      Array.from({ length: POLAR_GRID.circles }, (_, index) => {
        const value = (rMax * (index + 1)) / POLAR_GRID.circles;
        return { index, value, ...polarToPixel(value, 0, rMax, width, height) };
      }),
    [rMax, width, height],
  );

  // Angle labels on drawn rays, just outside the outer ring, kept inside the box.
  const angularTicks = useMemo(() => {
    const count = angleLabelCount(Math.min(width, height) / 2);
    const raysPerLabel = POLAR_GRID.rays / count;
    return Array.from({ length: count }, (_, k) => {
      const ray = k * raysPerLabel;
      const angle = (2 * Math.PI * ray) / POLAR_GRID.rays;
      const onRing = polarToPixel(rMax, angle, rMax, width, height);
      const x = onRing.x + ANGLE_LABEL_OFFSET * Math.cos(angle);
      const y = onRing.y - ANGLE_LABEL_OFFSET * Math.sin(angle);
      return {
        ray,
        label: showDegrees
          ? `${Math.round((angle * 180) / Math.PI)}°`
          : formatPiFraction(ray, POLAR_GRID.rays),
        x: Math.min(Math.max(x, EDGE_PADDING), Math.max(EDGE_PADDING, width - EDGE_PADDING)),
        y: Math.min(Math.max(y, EDGE_PADDING), Math.max(EDGE_PADDING, height - EDGE_PADDING)),
        // Multiples of pi/2 (0, 90, 180, 270 degrees) get the cardinal style.
        isCardinal: (4 * ray) % POLAR_GRID.rays === 0,
      };
    });
  }, [rMax, width, height, showDegrees]);

  const formatR = (value: number) => format.number(value, { maximumSignificantDigits: 4 });
  const summary = t('axisSummary.polar', {
    rMin: formatR(rRange.min),
    rMax: formatR(rRange.max),
  });

  return (
    <div
      className="absolute inset-0 pointer-events-none select-none"
      style={{ width, height }}
      role="img"
      aria-label={summary}
    >
      <m.div
        variants={centerPointVariants}
        initial="hidden"
        animate="visible"
        className="absolute size-3 rounded-full bg-cyan-400 shadow-[0_0_12px_oklch(0.7148_0.1257_215.22_/_0.6)]"
        style={{
          left: `${center.x}px`,
          top: `${center.y}px`,
          transform: 'translate(-50%, -50%)',
        }}
      >
        {!reducedMotion && (
          <m.div
            className="absolute inset-0 rounded-full bg-cyan-400/30"
            animate={{
              scale: [1, 1.8, 1],
              opacity: [0.5, 0, 0.5],
            }}
            transition={{
              duration: 2,
              repeat: Number.POSITIVE_INFINITY,
              ease: 'easeInOut',
            }}
          />
        )}
      </m.div>

      {radialTicks.map((tick) => (
        <div
          key={`r-${tick.index}`}
          data-radial-tick=""
          className="
              absolute text-xs font-mono font-medium
              text-foreground bg-background/80 backdrop-blur-sm
              px-2 py-1 rounded-md
              border border-cyan-500/40
              shadow-[0_2px_8px_0_oklch(0.7148_0.1257_215.22_/_0.15)]
            "
          style={{
            left: `${tick.x}px`,
            top: `${tick.y - 4}px`,
            transform: 'translate(-100%, -100%)',
          }}
        >
          <span className="text-cyan-300">r=</span>
          <span className="text-cyan-100">{formatR(tick.value)}</span>
        </div>
      ))}

      {angularTicks.map((tick) => (
        <div
          key={`theta-${tick.ray}`}
          data-angular-tick=""
          className={`
              absolute text-xs font-mono px-2 py-1 rounded-md
              backdrop-blur-sm
              shadow-[0_2px_8px_0_oklch(0.7148_0.1257_215.22_/_0.15)]
              ${
                tick.isCardinal
                  ? 'text-cyan-100 bg-linear-to-br/oklab from-cyan-900/90 to-cyan-800/90 border-2 border-cyan-400/60 font-semibold'
                  : 'text-cyan-300/90 bg-background/80 border border-cyan-500/30 font-medium'
              }
            `}
          style={{
            left: `${tick.x}px`,
            top: `${tick.y}px`,
            transform: 'translate(-50%, -50%)',
          }}
        >
          {tick.label}
        </div>
      ))}

      <m.div
        variants={headerVariants}
        initial="hidden"
        animate="visible"
        className="
            absolute text-sm font-semibold
            text-cyan-100 bg-linear-to-br/oklab from-background/90 to-card/90
            backdrop-blur-md px-3 py-1.5 rounded-lg
            border border-cyan-500/40
            shadow-[0_4px_16px_0_oklch(0.7148_0.1257_215.22_/_0.2)]
          "
        style={{ left: '12px', top: '12px' }}
      >
        <span className="tracking-wide">{t('polarOverlay.title')}</span>
      </m.div>

      <m.div
        variants={headerVariants}
        initial="hidden"
        animate="visible"
        className="
            absolute text-xs font-medium
            text-foreground/80 bg-background/80 backdrop-blur-sm
            px-3 py-1.5 rounded-lg
            border border-border
            shadow-[0_2px_8px_0_oklch(0_0_0_/_0.2)]
          "
        style={{ right: '12px', top: '12px' }}
      >
        <span className="text-cyan-400">r</span> ∈ [{formatR(rRange.min)}, {formatR(rRange.max)}]
      </m.div>
    </div>
  );
}

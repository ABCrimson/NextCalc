'use client';

/**
 * Polar axis labels overlay for 2D polar plots.
 * Tick labels are plain positioned elements; only the origin marker and the two header chips
 * animate once, and the origin pulse stops under prefers-reduced-motion. The overlay is one
 * image whose label summarizes the radial range.
 * @module components/plots/PolarAxisLabels
 */

import { m, useReducedMotion } from 'motion/react';
import { useTranslations } from 'next-intl';
import { useMemo } from 'react';

export interface PolarAxisLabelsProps {
  rRange: {
    min: number;
    max: number;
  };
  width: number;
  height: number;
  showDegrees?: boolean; // Show degrees instead of radians
  radialSteps?: number; // Number of radial circles
  angularSteps?: number; // Number of angular divisions
}

/**
 * Calculates adaptive angular step based on viewport size
 * Prevents overcrowding of angular labels
 */
function calculateAdaptiveAngularSteps(radius: number): number {
  const minLabelSpacing = 50; // Minimum pixels between labels
  const circumference = 2 * Math.PI * radius;
  const maxLabels = Math.floor(circumference / minLabelSpacing);

  // Largest common division that fits: 4, 8, 12, 16, 24, 32
  const commonSteps = [4, 8, 12, 16, 24, 32];
  return commonSteps.findLast((step) => step <= maxLabels) ?? 4;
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
 * Displays radial circle values and angular divisions as reduced fractions of π.
 */
export function PolarAxisLabels({
  rRange,
  width,
  height,
  showDegrees = false,
  radialSteps = 4,
  angularSteps: providedAngularSteps,
}: PolarAxisLabelsProps) {
  const t = useTranslations('plots');
  const centerX = width / 2;
  const centerY = height / 2;
  const maxRadius = Math.min(width, height) / 2 - 40; // Leave margin

  // Adaptive angular steps based on viewport size
  const angularSteps = useMemo(
    () => providedAngularSteps ?? calculateAdaptiveAngularSteps(maxRadius),
    [providedAngularSteps, maxRadius],
  );

  const reducedMotion = useReducedMotion();

  // Calculate radial tick marks (circles)
  const radialTicks = useMemo(() => {
    const ticks: Array<{ radius: number; value: number; label: string }> = [];
    const step = (rRange.max - rRange.min) / radialSteps;

    for (let i = 1; i <= radialSteps; i++) {
      const value = rRange.min + i * step;
      const radius = (value / rRange.max) * maxRadius;
      ticks.push({
        radius,
        value,
        label: value.toFixed(1),
      });
    }

    return ticks;
  }, [rRange.min, rRange.max, radialSteps, maxRadius]);

  // Calculate angular tick marks (rays)
  const angularTicks = useMemo(() => {
    const ticks: Array<{
      angle: number;
      label: string;
      x: number;
      y: number;
      isCardinal: boolean;
    }> = [];

    const angleStep = (2 * Math.PI) / angularSteps;

    for (let i = 0; i < angularSteps; i++) {
      const angle = i * angleStep;
      const labelRadius = maxRadius + 25;

      // Position label outside the plot
      const x = centerX + labelRadius * Math.cos(angle - Math.PI / 2);
      const y = centerY + labelRadius * Math.sin(angle - Math.PI / 2);

      let label: string;
      if (showDegrees) {
        const degrees = (angle * 180) / Math.PI;
        label = `${Math.round(degrees)}°`;
      } else {
        label = formatPiFraction(i, angularSteps);
      }

      // Cardinal directions (0°, 90°, 180°, 270°) get special styling
      const isCardinal = i % Math.max(1, angularSteps / 4) === 0;

      ticks.push({ angle, label, x, y, isCardinal });
    }

    return ticks;
  }, [angularSteps, maxRadius, centerX, centerY, showDegrees]);

  const summary = t('axisSummary.polar', {
    rMin: rRange.min.toFixed(1),
    rMax: rRange.max.toFixed(1),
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
          left: `${centerX}px`,
          top: `${centerY}px`,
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
          key={`r-${tick.value}`}
          className="
              absolute text-xs font-mono font-medium
              text-foreground bg-background/80 backdrop-blur-sm
              px-2 py-1 rounded-md
              border border-cyan-500/40
              shadow-[0_2px_8px_0_oklch(0.7148_0.1257_215.22_/_0.15)]
            "
          style={{
            left: `${centerX + tick.radius}px`,
            top: `${centerY - 4}px`,
            transform: 'translateY(-50%)',
          }}
        >
          <span className="text-cyan-300">r=</span>
          <span className="text-cyan-100">{tick.label}</span>
        </div>
      ))}

      {angularTicks.map((tick) => (
        <div
          key={`theta-${tick.angle}`}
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
        <span className="tracking-wide">Polar (r, θ)</span>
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
        <span className="text-cyan-400">r</span> ∈ [{rRange.min.toFixed(1)}, {rRange.max.toFixed(1)}
        ]
      </m.div>
    </div>
  );
}

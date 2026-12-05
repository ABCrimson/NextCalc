'use client';

import { Complex } from '@nextcalc/math-engine/complex';
import { AlertCircle, ArrowLeftRight, Check, Copy, RefreshCw, Zap } from 'lucide-react';
import { AnimatePresence, m } from 'motion/react';
import { useTranslations } from 'next-intl';
import { useCallback, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MathRenderer } from '@/components/ui/math-renderer';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/**
 * Input mode for entering a complex number.
 * - rectangular: a + bi form
 * - polar: r∠θ form (θ in degrees)
 */
type InputMode = 'rectangular' | 'polar';

/**
 * Binary operation supported by the calculator.
 */
type BinaryOp = 'add' | 'subtract' | 'multiply' | 'divide' | 'power';

/**
 * Unary operation supported by the calculator.
 */
type UnaryOp =
  | 'conjugate'
  | 'modulus'
  | 'argument'
  | 'sqrt'
  | 'exp'
  | 'ln'
  | 'sin'
  | 'cos'
  | 'negate';

/**
 * A single complex number in parsed form.
 */
interface ComplexValue {
  real: number;
  imag: number;
}

/**
 * Result package holding both the Complex instance and multiple representations.
 */
interface ComplexResult {
  value: Complex;
  rectangular: string;
  polar: string;
  exponential: string;
  latex: {
    rectangular: string;
    polar: string;
    exponential: string;
  };
}

/**
 * What a history entry computed. Operands are formatted numbers; the sentence around them is
 * built at render time so it follows the active locale.
 */
type HistoryOperation =
  | { kind: 'binary'; op: BinaryOp; z1: string; z2: string }
  | { kind: 'unary'; op: UnaryOp; z: string; note: string | null };

/**
 * A history entry for previous operations.
 */
interface HistoryEntry {
  id: number;
  operation: HistoryOperation;
  result: ComplexResult;
  timestamp: number;
}

// ---------------------------------------------------------------------------
// Precision helpers
// ---------------------------------------------------------------------------

const PRECISION = 6;

function roundToPrecision(n: number): number {
  return Number(n.toPrecision(PRECISION));
}

function fmt(n: number): string {
  const rounded = roundToPrecision(n);
  if (Math.abs(rounded) !== 0 && Math.abs(rounded) >= 1e-4 && Math.abs(rounded) < 1e7) {
    return parseFloat(rounded.toFixed(PRECISION)).toString();
  }
  return rounded.toPrecision(PRECISION).replace(/\.?0+e/, 'e');
}

function toRectangular(z: Complex): string {
  const r = fmt(z.real);
  const i = fmt(z.imag);
  if (z.isZero()) return '0';
  if (z.isReal()) return r;
  if (z.isImaginary()) {
    if (z.imag === 1) return 'i';
    if (z.imag === -1) return '-i';
    return `${i}i`;
  }
  const sign = z.imag >= 0 ? '+' : '-';
  const absImag = Math.abs(z.imag);
  const imagPart = absImag === 1 ? 'i' : `${fmt(absImag)}i`;
  return `${r} ${sign} ${imagPart}`;
}

function toPolar(z: Complex): string {
  const r = fmt(z.magnitude);
  const thetaDeg = fmt((z.argument * 180) / Math.PI);
  return `${r} \u2220 ${thetaDeg}\u00b0`;
}

function toExponential(z: Complex): string {
  const r = fmt(z.magnitude);
  const thetaRad = fmt(z.argument);
  return `${r}·e^(i·${thetaRad})`;
}

function toLatexRectangular(z: Complex): string {
  if (z.isZero()) return '0';
  const rRounded = roundToPrecision(z.real);
  const iRounded = roundToPrecision(z.imag);
  if (z.isReal()) return `${rRounded}`;
  if (z.isImaginary()) {
    if (iRounded === 1) return 'i';
    if (iRounded === -1) return '-i';
    return `${iRounded}i`;
  }
  const sign = iRounded >= 0 ? '+' : '-';
  const absImag = Math.abs(iRounded);
  const imagPart = absImag === 1 ? 'i' : `${absImag}i`;
  return `${rRounded} ${sign} ${imagPart}`;
}

function toLatexPolar(z: Complex): string {
  const r = roundToPrecision(z.magnitude);
  const thetaDeg = roundToPrecision((z.argument * 180) / Math.PI);
  return `${r} \\angle ${thetaDeg}^\\circ`;
}

function toLatexExponential(z: Complex): string {
  const r = roundToPrecision(z.magnitude);
  const thetaRad = roundToPrecision(z.argument);
  return `${r} \\cdot e^{i \\cdot ${thetaRad}}`;
}

function buildResult(z: Complex): ComplexResult {
  return {
    value: z,
    rectangular: toRectangular(z),
    polar: toPolar(z),
    exponential: toExponential(z),
    latex: {
      rectangular: toLatexRectangular(z),
      polar: toLatexPolar(z),
      exponential: toLatexExponential(z),
    },
  };
}

// ---------------------------------------------------------------------------
// Parsing helpers
// ---------------------------------------------------------------------------

/** Unsigned decimal number: digits with an optional fraction (`.5`, `3.`, `2.5`) and exponent. */
const UNSIGNED_NUMBER = '(?:\\d+\\.?\\d*|\\.\\d+)(?:e[+-]?\\d+)?';
const SIGNED_NUMBER = `[+-]?${UNSIGNED_NUMBER}`;

/**
 * Parse rectangular notation such as `3+4i`, `-2i`, `.5` or `1e3-2.5e-1i`.
 */
export function parseRectangular(input: string): ComplexValue | null {
  const s = input.trim().replace(/\s/g, '').toLowerCase();
  if (s === '') return null;

  const pureImag = s.match(new RegExp(`^(${SIGNED_NUMBER}|[+-])?i$`));
  if (pureImag) {
    const coeff = pureImag[1];
    if (coeff === '' || coeff === undefined || coeff === '+') return { real: 0, imag: 1 };
    if (coeff === '-') return { real: 0, imag: -1 };
    const n = parseFloat(coeff);
    if (Number.isNaN(n)) return null;
    return { real: 0, imag: n };
  }

  const pureReal = s.match(new RegExp(`^${SIGNED_NUMBER}$`));
  if (pureReal) {
    const n = parseFloat(s);
    if (Number.isNaN(n)) return null;
    return { real: n, imag: 0 };
  }

  const match = s.match(new RegExp(`^(${SIGNED_NUMBER})([+-](?:${UNSIGNED_NUMBER})?)i$`));
  if (match) {
    const realStr = match[1] ?? '';
    const imagStr = match[2] ?? '';
    const real = parseFloat(realStr);
    let imag: number;
    if (imagStr === '+' || imagStr === '') imag = 1;
    else if (imagStr === '-') imag = -1;
    else imag = parseFloat(imagStr);
    if (Number.isNaN(real) || Number.isNaN(imag)) return null;
    return { real, imag };
  }

  return null;
}

function parsePolar(rStr: string, thetaStr: string): ComplexValue | null {
  const r = parseFloat(rStr.trim());
  const theta = parseFloat(thetaStr.trim());
  if (Number.isNaN(r) || Number.isNaN(theta) || r < 0) return null;
  const thetaRad = (theta * Math.PI) / 180;
  return {
    real: r * Math.cos(thetaRad),
    imag: r * Math.sin(thetaRad),
  };
}

/** Thrown by `complexPower` for 0^w with Re(w) <= 0; the panel maps it to a localized message. */
class ZeroPowerError extends Error {
  constructor() {
    super('0 raised to a power whose real part is not positive is undefined');
    this.name = 'ZeroPowerError';
  }
}

/** Raised by the panel before taking ln(0); mapped to a localized message. */
class LogOfZeroError extends Error {
  constructor() {
    super('The logarithm of zero is undefined');
    this.name = 'LogOfZeroError';
  }
}

/** Raised by the panel before dividing by zero; mapped to a localized message. */
class DivisionByZeroError extends Error {
  constructor() {
    super('Division by zero');
    this.name = 'DivisionByZeroError';
  }
}

/**
 * Raised by the panel when a result has an infinite part (the engine returns a
 * complex infinity on overflow); mapped to a localized message.
 */
class ComplexOverflowError extends Error {
  constructor() {
    super('The result overflows');
    this.name = 'ComplexOverflowError';
  }
}

/** Returns a finite result, or throws ComplexOverflowError for a complex infinity. */
function finiteResult(z: Complex): Complex {
  if (!z.isFinite()) throw new ComplexOverflowError();
  return z;
}

/**
 * Raise a complex base to a complex exponent. A zero base follows the
 * principal-value limits: 0^0 = 1, 0^w = 0 when Re(w) > 0, and every other
 * exponent is undefined. A non-zero base uses the engine's binary
 * exponentiation for an integer exponent and exp(w * ln z) otherwise; an
 * overflow yields a complex infinity, which the caller reports.
 */
export function complexPower(base: Complex, exponent: Complex): Complex {
  if (base.isZero()) {
    if (exponent.isReal() && exponent.real === 0) return new Complex(1, 0);
    if (exponent.real > 0) return new Complex(0, 0);
    throw new ZeroPowerError();
  }
  if (exponent.isReal() && Number.isInteger(exponent.real)) {
    return base.pow(exponent.real);
  }
  return exponent.multiply(base.ln()).exp();
}

/**
 * Argument of a complex number, in degrees and in radians.
 */
export function argumentOf(z: Complex): { degrees: number; radians: number } {
  return { degrees: (z.argument * 180) / Math.PI, radians: z.argument };
}

/** An input is usable only when both parts are finite (`1e400` parses to Infinity). */
function toComplex(cv: ComplexValue): Complex | null {
  if (!Number.isFinite(cv.real) || !Number.isFinite(cv.imag)) return null;
  return new Complex(cv.real, cv.imag);
}

// ---------------------------------------------------------------------------
// Plot colours for the Argand diagram's data marks
// ---------------------------------------------------------------------------

/**
 * Hues for the plotted marks only (chrome and text use semantic utilities). Each value
 * reaches at least 3:1 contrast against --color-card in both the light and the dark
 * theme, the WCAG floor for graphical objects.
 */
const PLOT_COLOURS = {
  z1: 'oklch(0.60 0.14 264)',
  z2: 'oklch(0.62 0.14 320)',
  result: 'oklch(0.58 0.14 155)',
  unaryInput: 'oklch(0.60 0.14 264)',
  unaryResult: 'oklch(0.58 0.14 155)',
} as const;

// ---------------------------------------------------------------------------
// Argand diagram: operands and result on the complex plane, axes and grid in theme tokens
// ---------------------------------------------------------------------------

interface ArgandPoint {
  /** Stable identifier for keys, SVG ids and hover state; `label` is display text. */
  id: string;
  z: Complex;
  label: string;
  /** A `PLOT_COLOURS` value. */
  color: string;
}

interface ArgandDiagramProps {
  points: ArgandPoint[];
  width?: number;
  height?: number;
}

/** Axes and ticks in the muted ink, grid and frame in the border colour, on the card surface. */
const AXIS_INK = 'var(--color-muted-foreground)';
const GRID_INK = 'var(--color-border)';
const PLOT_SURFACE = 'var(--color-card)';

/**
 * SVG Argand diagram: a square grid with labelled axes, the unit circle, one vector per
 * point with its projections onto both axes, and a Re/Im tooltip on pointer hover. Every
 * SVG id carries this instance's `useId()` prefix, so two diagrams on a page never share
 * a marker or clip path.
 */
function ArgandDiagram({ points, width = 420, height = 340 }: ArgandDiagramProps) {
  const t = useTranslations('complexPanel.argand');
  const uid = useId();
  const clipRef = `url(#${uid}-plot-clip)`;
  const [hoveredPoint, setHoveredPoint] = useState<string | null>(null);
  const padding = { top: 36, right: 48, bottom: 36, left: 48 };
  const innerW = width - padding.left - padding.right;
  const innerH = height - padding.top - padding.bottom;

  const finitePoints = points.filter((p) => p.z.isFinite());
  const allReals = finitePoints.map((p) => p.z.real);
  const allImags = finitePoints.map((p) => p.z.imag);
  const rawMax = Math.max(1, ...allReals.map(Math.abs), ...allImags.map(Math.abs));
  // Round up to a nice tick value so the grid looks clean
  const tickStep = rawMax <= 1 ? 1 : rawMax <= 3 ? 1 : rawMax <= 6 ? 2 : rawMax <= 12 ? 3 : 5;
  const maxAbs = Math.ceil(rawMax / tickStep) * tickStep;

  const scaleX = innerW / 2 / (maxAbs * 1.15);
  const scaleY = innerH / 2 / (maxAbs * 1.15);
  const scale = Math.min(scaleX, scaleY);

  const cx = padding.left + innerW / 2;
  const cy = padding.top + innerH / 2;

  const toSvgX = (re: number) => cx + re * scale;
  const toSvgY = (im: number) => cy - im * scale;

  // Ticks: from -maxAbs to +maxAbs in steps
  const tickCount = Math.round(maxAbs / tickStep);
  const ticks: number[] = [];
  for (let t = -tickCount; t <= tickCount; t++) {
    ticks.push(t * tickStep);
  }

  // Radius of the unit circle in SVG pixels
  const unitR = 1 * scale;

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="mx-auto select-none overflow-visible"
      role="img"
      aria-label={t('summary', {
        points: points.map((p) => `${p.label} = ${toRectangular(p.z)}`).join('; ') || t('noPoints'),
      })}
      style={{ fontFamily: 'var(--font-mono, monospace)' }}
    >
      <defs>
        {/* Arrow marker defs — one per point colour */}
        {points.map((p) => (
          <marker
            key={`arrow-${p.id}`}
            id={`${uid}-arrow-${p.id}`}
            markerWidth="8"
            markerHeight="8"
            refX="6"
            refY="3"
            orient="auto"
            markerUnits="strokeWidth"
          >
            <path d="M0,0 L0,6 L8,3 z" fill={p.color} />
          </marker>
        ))}

        {/* Clip the plot region */}
        <clipPath id={`${uid}-plot-clip`}>
          <rect x={padding.left} y={padding.top} width={innerW} height={innerH} rx="6" />
        </clipPath>
      </defs>

      {/* Plot area */}
      <rect
        x={padding.left}
        y={padding.top}
        width={innerW}
        height={innerH}
        rx="6"
        fill={PLOT_SURFACE}
        stroke={GRID_INK}
        strokeWidth="1"
      />

      {/* Unit circle — subtle guide */}
      {unitR > 8 && (
        <circle
          cx={cx}
          cy={cy}
          r={unitR}
          fill="none"
          stroke={AXIS_INK}
          strokeOpacity="0.5"
          strokeWidth="1"
          strokeDasharray="4 4"
          clipPath={clipRef}
        />
      )}

      {/* Grid lines — major; the axes (t = 0) in muted ink */}
      {ticks.map((t) => (
        <g key={`grid-${t}`} clipPath={clipRef}>
          {/* Vertical */}
          <line
            x1={toSvgX(t)}
            y1={padding.top}
            x2={toSvgX(t)}
            y2={padding.top + innerH}
            stroke={t === 0 ? AXIS_INK : GRID_INK}
            strokeWidth={t === 0 ? 1.5 : 1}
          />
          {/* Horizontal */}
          <line
            x1={padding.left}
            y1={toSvgY(t)}
            x2={padding.left + innerW}
            y2={toSvgY(t)}
            stroke={t === 0 ? AXIS_INK : GRID_INK}
            strokeWidth={t === 0 ? 1.5 : 1}
          />
        </g>
      ))}

      {/* Sub-grid (half-steps when tickStep > 1) */}
      {tickStep > 1 &&
        Array.from({ length: tickCount * 2 }, (_, i) => i - tickCount + 0.5).map((t) => (
          <g key={`subgrid-${t}`} clipPath={clipRef}>
            <line
              x1={toSvgX(t * tickStep)}
              y1={padding.top}
              x2={toSvgX(t * tickStep)}
              y2={padding.top + innerH}
              stroke={GRID_INK}
              strokeOpacity="0.5"
              strokeWidth="0.5"
            />
            <line
              x1={padding.left}
              y1={toSvgY(t * tickStep)}
              x2={padding.left + innerW}
              y2={toSvgY(t * tickStep)}
              stroke={GRID_INK}
              strokeOpacity="0.5"
              strokeWidth="0.5"
            />
          </g>
        ))}

      {/* Axis arrow heads */}
      <polygon
        points={`${padding.left + innerW + 7},${cy} ${padding.left + innerW},${cy - 5} ${padding.left + innerW},${cy + 5}`}
        fill={AXIS_INK}
      />
      <polygon
        points={`${cx},${padding.top - 7} ${cx - 5},${padding.top} ${cx + 5},${padding.top}`}
        fill={AXIS_INK}
      />

      {/* Axis labels */}
      <text
        x={padding.left + innerW + 10}
        y={cy + 4}
        fontSize="11"
        fill={AXIS_INK}
        fontWeight="600"
      >
        Re
      </text>
      <text x={cx + 6} y={padding.top - 10} fontSize="11" fill={AXIS_INK} fontWeight="600">
        Im
      </text>

      {/* Tick labels — real axis */}
      {ticks
        .filter((t) => t !== 0 && Math.abs(toSvgX(t) - cx) > 10)
        .map((t) => (
          <text
            key={`re-${t}`}
            x={toSvgX(t)}
            y={cy + 16}
            textAnchor="middle"
            fontSize="9"
            fill={AXIS_INK}
          >
            {t}
          </text>
        ))}

      {/* Tick marks — real axis */}
      {ticks
        .filter((t) => t !== 0)
        .map((t) => (
          <line
            key={`re-tick-${t}`}
            x1={toSvgX(t)}
            y1={cy - 3}
            x2={toSvgX(t)}
            y2={cy + 3}
            stroke={AXIS_INK}
            strokeWidth="1"
          />
        ))}

      {/* Tick labels — imaginary axis */}
      {ticks
        .filter((t) => t !== 0 && Math.abs(toSvgY(t) - cy) > 10)
        .map((t) => (
          <text
            key={`im-${t}`}
            x={cx - 6}
            y={toSvgY(t) + 3.5}
            textAnchor="end"
            fontSize="9"
            fill={AXIS_INK}
          >
            {t}i
          </text>
        ))}

      {/* Tick marks — imaginary axis */}
      {ticks
        .filter((t) => t !== 0)
        .map((t) => (
          <line
            key={`im-tick-${t}`}
            x1={cx - 3}
            y1={toSvgY(t)}
            x2={cx + 3}
            y2={toSvgY(t)}
            stroke={AXIS_INK}
            strokeWidth="1"
          />
        ))}

      {/* Origin */}
      <circle cx={cx} cy={cy} r="3" fill={AXIS_INK} />
      <text x={cx + 5} y={cy + 13} fontSize="8" fill={AXIS_INK}>
        O
      </text>

      {/* Complex number vectors + points */}
      {points.map((p) => {
        const px = toSvgX(p.z.real);
        const py = toSvgY(p.z.imag);
        const dx = px - cx;
        const dy = py - cy;
        const len = Math.sqrt(dx * dx + dy * dy);
        const isHovered = hoveredPoint === p.id;

        // Shorten line a bit so arrowhead tip is at the point
        const arrowShorten = 10;
        const lineEndX = len > arrowShorten ? px - (dx / len) * arrowShorten : px;
        const lineEndY = len > arrowShorten ? py - (dy / len) * arrowShorten : py;

        return (
          <g key={p.id}>
            {/* Projection lines onto both axes */}
            <line
              x1={px}
              y1={cy}
              x2={px}
              y2={py}
              stroke={p.color}
              strokeWidth={isHovered ? 1.5 : 1}
              strokeOpacity={isHovered ? 0.8 : 0.5}
              strokeDasharray="4 4"
            />
            <line
              x1={cx}
              y1={py}
              x2={px}
              y2={py}
              stroke={p.color}
              strokeWidth={isHovered ? 1.5 : 1}
              strokeOpacity={isHovered ? 0.8 : 0.5}
              strokeDasharray="4 4"
            />

            {/* Projection endpoint dots on axes */}
            {len > 2 && (
              <>
                <circle cx={px} cy={cy} r="2.5" fill={p.color} fillOpacity="0.7" />
                <circle cx={cx} cy={py} r="2.5" fill={p.color} fillOpacity="0.7" />
              </>
            )}

            {/* Vector line with arrow marker */}
            {len > 4 && (
              <line
                x1={cx}
                y1={cy}
                x2={lineEndX}
                y2={lineEndY}
                stroke={p.color}
                strokeWidth={isHovered ? 2.5 : 2}
                markerEnd={`url(#${uid}-arrow-${p.id})`}
              />
            )}

            {/* Point halo and dot */}
            <circle cx={px} cy={py} r={isHovered ? 8 : 6} fill={p.color} fillOpacity="0.25" />
            {/* biome-ignore lint/a11y/noStaticElementInteractions: pointer-only highlight target; each point's value is in the svg aria-label */}
            <circle
              cx={px}
              cy={py}
              r={isHovered ? 5 : 4.5}
              fill={p.color}
              stroke={PLOT_SURFACE}
              strokeWidth="1.5"
              onMouseEnter={() => setHoveredPoint(p.id)}
              onMouseLeave={() => setHoveredPoint(null)}
              className="cursor-pointer"
            />

            {/* Label */}
            <text
              x={px + 9}
              y={py - 8}
              fontSize="11"
              fill="var(--color-foreground)"
              fontWeight="700"
            >
              {p.label}
            </text>

            {/* Hover tooltip */}
            {isHovered && (
              <g>
                <rect
                  x={px + 12}
                  y={py + 4}
                  width={100}
                  height={30}
                  rx="5"
                  fill={PLOT_SURFACE}
                  stroke={p.color}
                  strokeWidth="1"
                />
                <text
                  x={px + 18}
                  y={py + 17}
                  fontSize="9"
                  fill="var(--color-foreground)"
                  fontWeight="600"
                >
                  Re: {fmt(p.z.real)}
                </text>
                <text
                  x={px + 18}
                  y={py + 29}
                  fontSize="9"
                  fill="var(--color-foreground)"
                  fontWeight="600"
                >
                  Im: {fmt(p.z.imag)}
                </text>
              </g>
            )}
          </g>
        );
      })}
    </svg>
  );
}

// ---------------------------------------------------------------------------
// ResultDisplay component
// ---------------------------------------------------------------------------

interface ResultDisplayProps {
  result: ComplexResult;
}

function ResultDisplay({ result }: ResultDisplayProps) {
  const t = useTranslations('complexPanel.result');
  const [copied, setCopied] = useState<string | null>(null);
  const [copyFailed, setCopyFailed] = useState(false);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mounted = useRef(false);

  // A hide (Activity) clears the 2 s reset timer, so its cleanup also drops the 'copied' check and the copy-failed alert (preserving-ui-state.md, "Resetting stale status messages").
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (copyTimer.current !== null) {
        clearTimeout(copyTimer.current);
        copyTimer.current = null;
      }
      setCopied(null);
      setCopyFailed(false);
    };
  }, []);

  const handleCopy = useCallback(async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // The Clipboard API is unavailable or denied (insecure context, permission policy).
      if (mounted.current) {
        setCopied(null);
        setCopyFailed(true);
      }
      return;
    }
    if (!mounted.current) return;
    setCopyFailed(false);
    setCopied(key);
    if (copyTimer.current !== null) clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => {
      copyTimer.current = null;
      setCopied(null);
    }, 2000);
  }, []);

  const rows: Array<{
    label: string;
    text: string;
    latex: string;
    key: string;
  }> = [
    {
      label: t('rectangular'),
      text: result.rectangular,
      latex: result.latex.rectangular,
      key: 'rect',
    },
    {
      label: t('polar'),
      text: result.polar,
      latex: result.latex.polar,
      key: 'polar',
    },
    {
      label: t('exponential'),
      text: result.exponential,
      latex: result.latex.exponential,
      key: 'exp',
    },
  ];

  return (
    <m.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: [0.4, 0, 0.2, 1] }}
      className="space-y-3"
    >
      {rows.map((row, idx) => (
        <m.div
          key={row.key}
          initial={{ opacity: 0, x: -8 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: idx * 0.06, duration: 0.3 }}
          className="group flex items-center justify-between gap-3 p-3 rounded-xl border border-border bg-muted"
        >
          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold mb-1 uppercase tracking-wide text-muted-foreground">
              {row.label}
            </p>
            <div className="text-sm font-mono overflow-x-auto text-foreground">
              <MathRenderer expression={row.latex} displayMode={false} />
            </div>
          </div>
          <Button
            variant="ghost"
            size="icon"
            className={cn(
              'size-8 shrink-0',
              copied === row.key ? 'bg-background text-foreground' : 'text-muted-foreground',
            )}
            onClick={() => handleCopy(row.text, row.key)}
            aria-label={t('copy', { form: row.label })}
          >
            {copied === row.key ? <Check className="size-4" /> : <Copy className="size-4" />}
          </Button>
        </m.div>
      ))}

      {copyFailed && (
        <Alert variant="destructive" live="assertive">
          <AlertCircle className="size-4" />
          <AlertDescription>{t('copyFailed')}</AlertDescription>
        </Alert>
      )}

      {/* Modulus and Argument chips */}
      <m.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.22, duration: 0.3 }}
        className="grid grid-cols-2 gap-3 pt-1"
      >
        <div className="p-3 rounded-xl border border-border bg-muted">
          <p className="text-xs font-semibold mb-1 text-muted-foreground">{t('modulus')}</p>
          <p className="text-base font-mono font-bold text-foreground">
            {fmt(result.value.magnitude)}
          </p>
        </div>
        <div className="p-3 rounded-xl border border-border bg-muted">
          <p className="text-xs font-semibold mb-1 text-muted-foreground">{t('argument')}</p>
          <p className="text-base font-mono font-bold text-foreground">
            {fmt((result.value.argument * 180) / Math.PI)}&deg;
          </p>
        </div>
      </m.div>
    </m.div>
  );
}

// ---------------------------------------------------------------------------
// ArgandDiagramCard — the diagram with a title bar and a legend
// ---------------------------------------------------------------------------

interface ArgandDiagramCardProps {
  points: ArgandPoint[];
}

function ArgandDiagramCard({ points }: ArgandDiagramCardProps) {
  const t = useTranslations('complexPanel.argand');
  return (
    <m.div
      initial={{ opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.4, ease: [0.4, 0, 0.2, 1] }}
      className="relative rounded-2xl border border-border bg-card overflow-hidden"
    >
      {/* Header bar */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-border">
        <h3 className="text-sm font-semibold text-foreground">{t('title')}</h3>
        <span className="text-xs text-muted-foreground">{t('subtitle')}</span>
      </div>

      {/* SVG plot */}
      <div className="relative p-2">
        <ArgandDiagram points={points} width={420} height={320} />
      </div>

      {/* Legend: the swatch carries the point's plot colour; the text stays foreground */}
      <div className="flex flex-wrap justify-center gap-4 px-4 py-3 border-t border-border">
        {points.map((p) => (
          <span
            key={p.id}
            className="flex items-center gap-1.5 text-xs font-mono text-muted-foreground"
          >
            <span
              className="inline-block size-2.5 rounded-full"
              style={{ background: p.color }}
              aria-hidden="true"
            />
            <span className="font-bold text-foreground">{p.label}:</span>
            {toRectangular(p.z)}
          </span>
        ))}
      </div>
    </m.div>
  );
}

// ---------------------------------------------------------------------------
// ComplexInput component
// ---------------------------------------------------------------------------

interface ComplexInputProps {
  label: string;
  mode: InputMode;
  onModeChange: (mode: InputMode) => void;
  rectValue: string;
  onRectChange: (v: string) => void;
  polarR: string;
  onPolarRChange: (v: string) => void;
  polarTheta: string;
  onPolarThetaChange: (v: string) => void;
  parsed: Complex | null;
  error: string | null;
}

function ComplexInput({
  label,
  mode,
  onModeChange,
  rectValue,
  onRectChange,
  polarR,
  onPolarRChange,
  polarTheta,
  onPolarThetaChange,
  parsed,
  error,
}: ComplexInputProps) {
  const t = useTranslations('complexPanel.input');
  const id = useId();
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <Label htmlFor={id} className="text-sm font-bold text-foreground">
          {label}
        </Label>
        <div className="flex items-center gap-0.5 text-xs rounded-lg overflow-hidden border border-border">
          {(['rectangular', 'polar'] as InputMode[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => onModeChange(m)}
              className={cn(
                'px-2.5 py-1 transition-colors duration-150',
                mode === m ? 'bg-muted text-foreground font-bold' : 'text-muted-foreground',
              )}
              aria-pressed={mode === m}
            >
              {m === 'rectangular' ? 'a+bi' : 'r∠θ'}
            </button>
          ))}
        </div>
      </div>

      {mode === 'rectangular' ? (
        <div>
          <Input
            id={id}
            value={rectValue}
            onChange={(e) => onRectChange(e.target.value)}
            placeholder={t('rectangularPlaceholder')}
            className={cn(
              'font-mono',
              error && 'border-destructive focus-visible:outline-destructive',
            )}
            aria-describedby={error ? `${id}-error` : `${id}-hint`}
            aria-invalid={!!error}
          />
          <p id={`${id}-hint`} className="text-xs text-muted-foreground mt-1">
            {t('rectangularHint')}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <Input
            id={`${id}-r`}
            value={polarR}
            onChange={(e) => onPolarRChange(e.target.value)}
            placeholder={t('magnitudePlaceholder')}
            className="font-mono"
            aria-label={t('magnitudeLabel', { label })}
            type="number"
            min="0"
            step="any"
          />
          <Input
            id={`${id}-theta`}
            value={polarTheta}
            onChange={(e) => onPolarThetaChange(e.target.value)}
            placeholder={t('anglePlaceholder')}
            className="font-mono"
            aria-label={t('angleLabel', { label })}
            type="number"
            step="any"
          />
          <p className="col-span-2 text-xs text-muted-foreground -mt-1">{t('polarHint')}</p>
        </div>
      )}

      {error && (
        <p id={`${id}-error`} className="text-xs text-destructive" role="alert">
          {error}
        </p>
      )}

      {parsed && !error && (
        <p className="text-xs font-mono text-muted-foreground">= {toRectangular(parsed)}</p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Quick examples
// ---------------------------------------------------------------------------

interface QuickExample {
  description: string;
  z1: string;
  z2: string;
  op: BinaryOp;
}

const QUICK_EXAMPLES: QuickExample[] = [
  { description: '(3+4i)(1-2i)', z1: '3+4i', z2: '1-2i', op: 'multiply' },
  { description: '(1+i)/(1-i)', z1: '1+i', z2: '1-i', op: 'divide' },
  { description: '(2+3i)+(4-i)', z1: '2+3i', z2: '4-i', op: 'add' },
  { description: 'i^4', z1: 'i', z2: '4', op: 'power' },
];

/** Example chips; `label` is notation shown verbatim, `null` selects the localized conjugate label. */
const UNARY_EXAMPLES: Array<{ label: string | null; z: string; op: UnaryOp }> = [
  { label: null, z: '3+4i', op: 'conjugate' },
  { label: '|3+4i| = 5', z: '3+4i', op: 'modulus' },
  { label: 'sqrt(-1) = i', z: '-1', op: 'sqrt' },
  { label: 'e^(iπ) = -1', z: '0+3.14159i', op: 'exp' },
];

// ---------------------------------------------------------------------------
// Operation label maps
// ---------------------------------------------------------------------------

/** Operand names: mathematical notation, identical in every locale. */
const Z1_LABEL = 'z₁';
const Z2_LABEL = 'z₂';

/** Operator symbols; the spoken names come from `complexPanel.binaryOps`. */
const BINARY_OP_LABELS: Record<BinaryOp, string> = {
  add: '+',
  subtract: '−',
  multiply: '×',
  divide: '÷',
  power: '^',
};

/** Unary operations in display order; their names come from `complexPanel.unaryOps`. */
const UNARY_OPS: readonly UnaryOp[] = [
  'conjugate',
  'modulus',
  'argument',
  'sqrt',
  'exp',
  'ln',
  'sin',
  'cos',
  'negate',
];

// ---------------------------------------------------------------------------
// Main ComplexPanel
// ---------------------------------------------------------------------------

/**
 * Complex Number Calculator Panel
 *
 * Provides:
 * - Binary operations on two complex numbers (add, subtract, multiply, divide, power)
 * - Unary operations on one complex number
 * - Argand diagram of the operands and result, with Re/Im tooltips on hover
 * - Results in rectangular, polar, and exponential forms with KaTeX
 * - Operation history
 */
export function ComplexPanel() {
  const t = useTranslations('complexPanel');
  // -------------------------------------------------------------------------
  // Binary operation state
  // -------------------------------------------------------------------------
  const [z1Mode, setZ1Mode] = useState<InputMode>('rectangular');
  const [z1Rect, setZ1Rect] = useState('3+4i');
  const [z1PolarR, setZ1PolarR] = useState('5');
  const [z1PolarTheta, setZ1PolarTheta] = useState('53.13');

  const [z2Mode, setZ2Mode] = useState<InputMode>('rectangular');
  const [z2Rect, setZ2Rect] = useState('1-2i');
  const [z2PolarR, setZ2PolarR] = useState('2.236');
  const [z2PolarTheta, setZ2PolarTheta] = useState('-63.43');

  const [binaryOp, setBinaryOp] = useState<BinaryOp>('multiply');
  const [binaryResult, setBinaryResult] = useState<ComplexResult | null>(null);
  const [binaryError, setBinaryError] = useState<string | null>(null);

  // -------------------------------------------------------------------------
  // Unary operation state
  // -------------------------------------------------------------------------
  const [uzRect, setUzRect] = useState('3+4i');
  const [uzMode, setUzMode] = useState<InputMode>('rectangular');
  const [uzPolarR, setUzPolarR] = useState('5');
  const [uzPolarTheta, setUzPolarTheta] = useState('53.13');
  const [unaryOp, setUnaryOp] = useState<UnaryOp>('conjugate');
  const [unaryResult, setUnaryResult] = useState<ComplexResult | null>(null);
  const [unaryError, setUnaryError] = useState<string | null>(null);
  const [unaryNote, setUnaryNote] = useState<string | null>(null);

  // -------------------------------------------------------------------------
  // History
  // -------------------------------------------------------------------------
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const historyId = useRef(0);

  // -------------------------------------------------------------------------
  // Parse helpers
  // -------------------------------------------------------------------------

  const parseZ1 = useCallback((): Complex | null => {
    if (z1Mode === 'rectangular') {
      const cv = parseRectangular(z1Rect);
      return cv ? toComplex(cv) : null;
    }
    const cv = parsePolar(z1PolarR, z1PolarTheta);
    return cv ? toComplex(cv) : null;
  }, [z1Mode, z1Rect, z1PolarR, z1PolarTheta]);

  const parseZ2 = useCallback((): Complex | null => {
    if (z2Mode === 'rectangular') {
      const cv = parseRectangular(z2Rect);
      return cv ? toComplex(cv) : null;
    }
    const cv = parsePolar(z2PolarR, z2PolarTheta);
    return cv ? toComplex(cv) : null;
  }, [z2Mode, z2Rect, z2PolarR, z2PolarTheta]);

  const parseUZ = useCallback((): Complex | null => {
    if (uzMode === 'rectangular') {
      const cv = parseRectangular(uzRect);
      return cv ? toComplex(cv) : null;
    }
    const cv = parsePolar(uzPolarR, uzPolarTheta);
    return cv ? toComplex(cv) : null;
  }, [uzMode, uzRect, uzPolarR, uzPolarTheta]);

  const parsedZ1 = useMemo(() => parseZ1(), [parseZ1]);
  const parsedZ2 = useMemo(() => parseZ2(), [parseZ2]);
  const parsedUZ = useMemo(() => parseUZ(), [parseUZ]);

  const z1Error = useMemo(() => {
    if (z1Mode === 'rectangular' && z1Rect.trim() !== '' && !parsedZ1)
      return t('input.invalidComplex');
    if (z1Mode === 'polar' && (z1PolarR.trim() !== '' || z1PolarTheta.trim() !== '') && !parsedZ1)
      return t('input.invalidPolar');
    return null;
  }, [t, z1Mode, z1Rect, z1PolarR, z1PolarTheta, parsedZ1]);

  const z2Error = useMemo(() => {
    if (z2Mode === 'rectangular' && z2Rect.trim() !== '' && !parsedZ2)
      return t('input.invalidComplex');
    if (z2Mode === 'polar' && (z2PolarR.trim() !== '' || z2PolarTheta.trim() !== '') && !parsedZ2)
      return t('input.invalidPolar');
    return null;
  }, [t, z2Mode, z2Rect, z2PolarR, z2PolarTheta, parsedZ2]);

  const uzError = useMemo(() => {
    if (uzMode === 'rectangular' && uzRect.trim() !== '' && !parsedUZ)
      return t('input.invalidComplex');
    if (uzMode === 'polar' && (uzPolarR.trim() !== '' || uzPolarTheta.trim() !== '') && !parsedUZ)
      return t('input.invalidPolar');
    return null;
  }, [t, uzMode, uzRect, uzPolarR, uzPolarTheta, parsedUZ]);

  // -------------------------------------------------------------------------
  // Mode sync
  // -------------------------------------------------------------------------

  const handleZ1ModeChange = useCallback(
    (newMode: InputMode) => {
      if (parsedZ1) {
        if (newMode === 'polar') {
          setZ1PolarR(fmt(parsedZ1.magnitude));
          setZ1PolarTheta(fmt((parsedZ1.argument * 180) / Math.PI));
        } else {
          setZ1Rect(toRectangular(parsedZ1));
        }
      }
      setZ1Mode(newMode);
    },
    [parsedZ1],
  );

  const handleZ2ModeChange = useCallback(
    (newMode: InputMode) => {
      if (parsedZ2) {
        if (newMode === 'polar') {
          setZ2PolarR(fmt(parsedZ2.magnitude));
          setZ2PolarTheta(fmt((parsedZ2.argument * 180) / Math.PI));
        } else {
          setZ2Rect(toRectangular(parsedZ2));
        }
      }
      setZ2Mode(newMode);
    },
    [parsedZ2],
  );

  const handleUZModeChange = useCallback(
    (newMode: InputMode) => {
      if (parsedUZ) {
        if (newMode === 'polar') {
          setUzPolarR(fmt(parsedUZ.magnitude));
          setUzPolarTheta(fmt((parsedUZ.argument * 180) / Math.PI));
        } else {
          setUzRect(toRectangular(parsedUZ));
        }
      }
      setUzMode(newMode);
    },
    [parsedUZ],
  );

  // -------------------------------------------------------------------------
  // Binary calculation
  // -------------------------------------------------------------------------

  const calculationErrorMessage = useCallback(
    (err: unknown): string => {
      if (err instanceof DivisionByZeroError) return t('errors.divisionByZero');
      if (err instanceof ZeroPowerError) return t('errors.zeroPower');
      if (err instanceof LogOfZeroError) return t('errors.logOfZero');
      if (err instanceof ComplexOverflowError) return t('errors.overflow');
      return t('errors.calculation');
    },
    [t],
  );

  const describeOperation = useCallback(
    (operation: HistoryOperation): string =>
      operation.kind === 'binary'
        ? `(${operation.z1}) ${BINARY_OP_LABELS[operation.op]} (${operation.z2})`
        : `${t(`unaryOps.${operation.op}`)}(${operation.z})${operation.note ? ` = ${operation.note}` : ''}`,
    [t],
  );

  const handleBinaryCalculate = useCallback(() => {
    setBinaryError(null);
    setBinaryResult(null);

    const z1 = parseZ1();
    const z2 = parseZ2();

    if (!z1) {
      setBinaryError(t('errors.invalidZ1'));
      return;
    }
    if (!z2) {
      setBinaryError(t('errors.invalidZ2'));
      return;
    }

    try {
      let resultZ: Complex;
      switch (binaryOp) {
        case 'add':
          resultZ = z1.add(z2);
          break;
        case 'subtract':
          resultZ = z1.subtract(z2);
          break;
        case 'multiply':
          resultZ = z1.multiply(z2);
          break;
        case 'divide':
          if (z2.isZero()) throw new DivisionByZeroError();
          resultZ = z1.divide(z2);
          break;
        case 'power': {
          resultZ = complexPower(z1, z2);
          break;
        }
      }

      const res = buildResult(finiteResult(resultZ));
      setBinaryResult(res);

      const entry: HistoryEntry = {
        id: ++historyId.current,
        operation: { kind: 'binary', op: binaryOp, z1: toRectangular(z1), z2: toRectangular(z2) },
        result: res,
        timestamp: Date.now(),
      };
      setHistory((prev) => [entry, ...prev].slice(0, 20));
    } catch (err) {
      setBinaryError(calculationErrorMessage(err));
    }
  }, [parseZ1, parseZ2, binaryOp, calculationErrorMessage, t]);

  // -------------------------------------------------------------------------
  // Unary calculation
  // -------------------------------------------------------------------------

  const handleUnaryCalculate = useCallback(() => {
    setUnaryError(null);
    setUnaryResult(null);
    setUnaryNote(null);

    const z = parseUZ();
    if (!z) {
      setUnaryError(t('input.invalidComplex'));
      return;
    }

    try {
      let resultZ: Complex;
      let note: string | null = null;
      switch (unaryOp) {
        case 'conjugate':
          resultZ = z.conjugate;
          break;
        case 'modulus':
          resultZ = new Complex(z.magnitude, 0);
          break;
        case 'argument': {
          const { degrees, radians } = argumentOf(z);
          resultZ = new Complex(degrees, 0);
          note = `${fmt(degrees)}\u00b0 = ${fmt(radians)} rad`;
          break;
        }
        case 'sqrt':
          resultZ = z.sqrt();
          break;
        case 'exp':
          resultZ = z.exp();
          break;
        case 'ln':
          if (z.isZero()) throw new LogOfZeroError();
          resultZ = z.ln();
          break;
        case 'sin':
          resultZ = z.sin();
          break;
        case 'cos':
          resultZ = z.cos();
          break;
        case 'negate':
          resultZ = z.negate();
          break;
      }

      const res = buildResult(finiteResult(resultZ));
      setUnaryResult(res);
      setUnaryNote(note);

      const entry: HistoryEntry = {
        id: ++historyId.current,
        operation: { kind: 'unary', op: unaryOp, z: toRectangular(z), note },
        result: res,
        timestamp: Date.now(),
      };
      setHistory((prev) => [entry, ...prev].slice(0, 20));
    } catch (err) {
      setUnaryError(calculationErrorMessage(err));
    }
  }, [parseUZ, unaryOp, calculationErrorMessage, t]);

  // -------------------------------------------------------------------------
  // Argand diagram data — with typed OKLCH colors
  // -------------------------------------------------------------------------

  const argandPoints = useMemo((): ArgandPoint[] => {
    const pts: ArgandPoint[] = [];
    if (parsedZ1)
      pts.push({
        id: 'z1',
        z: parsedZ1,
        label: Z1_LABEL,
        color: PLOT_COLOURS.z1,
      });
    if (parsedZ2)
      pts.push({
        id: 'z2',
        z: parsedZ2,
        label: Z2_LABEL,
        color: PLOT_COLOURS.z2,
      });
    if (binaryResult)
      pts.push({
        id: 'result',
        z: binaryResult.value,
        label: t('argand.result'),
        color: PLOT_COLOURS.result,
      });
    return pts;
  }, [t, parsedZ1, parsedZ2, binaryResult]);

  const unaryArgandPoints = useMemo((): ArgandPoint[] => {
    const pts: ArgandPoint[] = [];
    if (parsedUZ)
      pts.push({
        id: 'z',
        z: parsedUZ,
        label: 'z',
        color: PLOT_COLOURS.unaryInput,
      });
    if (unaryResult && unaryNote === null)
      pts.push({
        id: 'result',
        z: unaryResult.value,
        label: t('argand.result'),
        color: PLOT_COLOURS.unaryResult,
      });
    return pts;
  }, [t, parsedUZ, unaryResult, unaryNote]);

  // -------------------------------------------------------------------------
  // Load quick examples
  // -------------------------------------------------------------------------

  const loadBinaryExample = useCallback((ex: QuickExample) => {
    setZ1Mode('rectangular');
    setZ1Rect(ex.z1);
    setZ2Mode('rectangular');
    setZ2Rect(ex.z2);
    setBinaryOp(ex.op);
    setBinaryResult(null);
    setBinaryError(null);
  }, []);

  const loadUnaryExample = useCallback((ex: { z: string; op: UnaryOp }) => {
    setUzMode('rectangular');
    setUzRect(ex.z);
    setUnaryOp(ex.op);
    setUnaryResult(null);
    setUnaryError(null);
  }, []);

  const swapOperands = useCallback(() => {
    const tmpMode = z1Mode;
    const tmpRect = z1Rect;
    const tmpR = z1PolarR;
    const tmpTheta = z1PolarTheta;

    setZ1Mode(z2Mode);
    setZ1Rect(z2Rect);
    setZ1PolarR(z2PolarR);
    setZ1PolarTheta(z2PolarTheta);

    setZ2Mode(tmpMode);
    setZ2Rect(tmpRect);
    setZ2PolarR(tmpR);
    setZ2PolarTheta(tmpTheta);

    setBinaryResult(null);
    setBinaryError(null);
  }, [z1Mode, z1Rect, z1PolarR, z1PolarTheta, z2Mode, z2Rect, z2PolarR, z2PolarTheta]);

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------

  return (
    <m.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: [0.4, 0, 0.2, 1] }}
      className="w-full rounded-2xl border border-border bg-card overflow-hidden"
    >
      {/* Panel header */}
      <div className="flex items-center gap-3 px-6 py-4 border-b border-border">
        <div className="flex items-center justify-center size-10 rounded-xl border border-border bg-muted">
          <span className="text-2xl font-mono leading-none text-foreground" aria-hidden="true">
            &#x2102;
          </span>
        </div>
        <div>
          <h2 className="text-lg font-bold text-foreground">{t('title')}</h2>
          <p className="text-xs text-muted-foreground">{t('subtitle')}</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="p-5">
        <Tabs defaultValue="binary">
          <TabsList className="grid w-full grid-cols-3 mb-6 p-1 rounded-xl border border-border bg-muted">
            {(['binary', 'unary', 'history'] as const).map((tab) => (
              <TabsTrigger key={tab} value={tab} className="rounded-lg text-sm">
                {t(`tabs.${tab}`)}
              </TabsTrigger>
            ))}
          </TabsList>

          {/* ---------------------------------------------------------------- */}
          {/* Binary Tab                                                        */}
          {/* ---------------------------------------------------------------- */}
          <TabsContent value="binary" className="space-y-6">
            {/* Quick examples row */}
            <div className="flex flex-wrap gap-2">
              {QUICK_EXAMPLES.map((ex) => (
                <button
                  key={ex.description}
                  type="button"
                  onClick={() => loadBinaryExample(ex)}
                  className="px-3 py-1 rounded-lg text-xs font-mono border border-border bg-muted text-foreground transition-colors duration-150 hover:bg-background"
                >
                  {ex.description}
                </button>
              ))}
            </div>

            {/* Inputs grid */}
            <div className="grid gap-6 md:grid-cols-[1fr_auto_1fr]">
              <div className="p-4 rounded-xl border border-border bg-muted">
                <ComplexInput
                  label={Z1_LABEL}
                  mode={z1Mode}
                  onModeChange={handleZ1ModeChange}
                  rectValue={z1Rect}
                  onRectChange={(v) => {
                    setZ1Rect(v);
                    setBinaryResult(null);
                  }}
                  polarR={z1PolarR}
                  onPolarRChange={(v) => {
                    setZ1PolarR(v);
                    setBinaryResult(null);
                  }}
                  polarTheta={z1PolarTheta}
                  onPolarThetaChange={(v) => {
                    setZ1PolarTheta(v);
                    setBinaryResult(null);
                  }}
                  parsed={parsedZ1}
                  error={z1Error}
                />
              </div>

              {/* Operation selector */}
              <div className="flex flex-col items-center justify-center gap-2">
                <div className="flex flex-col gap-1.5">
                  {(['add', 'subtract', 'multiply', 'divide', 'power'] as BinaryOp[]).map((op) => (
                    <button
                      key={op}
                      type="button"
                      onClick={() => {
                        setBinaryOp(op);
                        setBinaryResult(null);
                      }}
                      className={cn(
                        'size-10 rounded-lg text-lg font-bold transition-colors duration-150 border',
                        binaryOp === op
                          ? 'border-foreground bg-muted text-foreground'
                          : 'border-border bg-background text-muted-foreground',
                      )}
                      aria-label={t(`binaryOps.${op}`)}
                      aria-pressed={binaryOp === op}
                    >
                      {BINARY_OP_LABELS[op]}
                    </button>
                  ))}
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-8 mt-1 text-muted-foreground hover:text-foreground"
                  onClick={swapOperands}
                  aria-label={t('swap.label')}
                  title={t('swap.title')}
                >
                  <ArrowLeftRight className="size-4" />
                </Button>
              </div>

              <div className="p-4 rounded-xl border border-border bg-muted">
                <ComplexInput
                  label={Z2_LABEL}
                  mode={z2Mode}
                  onModeChange={handleZ2ModeChange}
                  rectValue={z2Rect}
                  onRectChange={(v) => {
                    setZ2Rect(v);
                    setBinaryResult(null);
                  }}
                  polarR={z2PolarR}
                  onPolarRChange={(v) => {
                    setZ2PolarR(v);
                    setBinaryResult(null);
                  }}
                  polarTheta={z2PolarTheta}
                  onPolarThetaChange={(v) => {
                    setZ2PolarTheta(v);
                    setBinaryResult(null);
                  }}
                  parsed={parsedZ2}
                  error={z2Error}
                />
              </div>
            </div>

            {/* Calculate button */}
            <button
              type="button"
              className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl font-semibold text-sm transition-opacity duration-200 border border-foreground bg-foreground text-background disabled:opacity-40 disabled:cursor-not-allowed"
              onClick={handleBinaryCalculate}
              disabled={!parsedZ1 || !parsedZ2}
            >
              <Zap className="size-4" />
              {t('calculateBinary', { op: BINARY_OP_LABELS[binaryOp] })}
            </button>

            {/* Error */}
            <AnimatePresence>
              {binaryError && (
                <m.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                >
                  <Alert variant="destructive" live="assertive">
                    <AlertCircle className="size-4" />
                    <AlertDescription>{binaryError}</AlertDescription>
                  </Alert>
                </m.div>
              )}
            </AnimatePresence>

            {/* Result */}
            <AnimatePresence>
              {binaryResult && (
                <m.div
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.35 }}
                  className="space-y-5"
                >
                  <div className="rounded-xl border border-border bg-background p-4">
                    <h3 className="text-xs font-semibold mb-3 uppercase tracking-wider text-muted-foreground">
                      {t('result.heading')}
                    </h3>
                    <ResultDisplay result={binaryResult} />
                  </div>
                  <ArgandDiagramCard points={argandPoints} />
                </m.div>
              )}
            </AnimatePresence>
          </TabsContent>

          {/* ---------------------------------------------------------------- */}
          {/* Unary Tab                                                          */}
          {/* ---------------------------------------------------------------- */}
          <TabsContent value="unary" className="space-y-6">
            {/* Quick examples */}
            <div className="flex flex-wrap gap-2">
              {UNARY_EXAMPLES.map((ex) => (
                <button
                  key={ex.op}
                  type="button"
                  onClick={() => loadUnaryExample(ex)}
                  className="px-3 py-1 rounded-lg text-xs font-mono border border-border bg-muted text-foreground transition-colors duration-150 hover:bg-background"
                >
                  {ex.label ?? t('unaryExampleConjugate', { z: ex.z })}
                </button>
              ))}
            </div>

            {/* Input */}
            <div className="p-4 rounded-xl border border-border bg-muted">
              <ComplexInput
                label="z"
                mode={uzMode}
                onModeChange={handleUZModeChange}
                rectValue={uzRect}
                onRectChange={(v) => {
                  setUzRect(v);
                  setUnaryResult(null);
                }}
                polarR={uzPolarR}
                onPolarRChange={(v) => {
                  setUzPolarR(v);
                  setUnaryResult(null);
                }}
                polarTheta={uzPolarTheta}
                onPolarThetaChange={(v) => {
                  setUzPolarTheta(v);
                  setUnaryResult(null);
                }}
                parsed={parsedUZ}
                error={uzError}
              />
            </div>

            {/* Operation selector */}
            <div>
              <Label className="text-sm font-semibold mb-2 block text-muted-foreground">
                {t('operation')}
              </Label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {UNARY_OPS.map((op) => (
                  <button
                    key={op}
                    type="button"
                    onClick={() => {
                      setUnaryOp(op);
                      setUnaryResult(null);
                    }}
                    className={cn(
                      'px-3 py-2 rounded-lg text-xs font-medium transition-colors duration-150 border text-left',
                      unaryOp === op
                        ? 'border-foreground bg-muted text-foreground'
                        : 'border-border bg-background text-muted-foreground',
                    )}
                    aria-pressed={unaryOp === op}
                  >
                    {t(`unaryOps.${op}`)}
                  </button>
                ))}
              </div>
            </div>

            {/* Calculate button */}
            <button
              type="button"
              className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl font-semibold text-sm transition-opacity duration-200 border border-foreground bg-foreground text-background disabled:opacity-40 disabled:cursor-not-allowed"
              onClick={handleUnaryCalculate}
              disabled={!parsedUZ}
            >
              <Zap className="size-4" />
              {t('calculateUnary', { operation: t(`unaryOps.${unaryOp}`) })}
            </button>

            {/* Error */}
            <AnimatePresence>
              {unaryError && (
                <m.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                >
                  <Alert variant="destructive" live="assertive">
                    <AlertCircle className="size-4" />
                    <AlertDescription>{unaryError}</AlertDescription>
                  </Alert>
                </m.div>
              )}
            </AnimatePresence>

            {/* Result */}
            <AnimatePresence>
              {unaryResult && (
                <m.div
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.35 }}
                  className="space-y-5"
                >
                  <div className="rounded-xl border border-border bg-background p-4">
                    <h3 className="text-xs font-semibold mb-3 uppercase tracking-wider text-muted-foreground">
                      {t('result.heading')}
                    </h3>
                    {unaryNote && (
                      <p className="mb-3 font-mono text-sm text-foreground">{unaryNote}</p>
                    )}
                    <ResultDisplay result={unaryResult} />
                  </div>
                  <ArgandDiagramCard points={unaryArgandPoints} />
                </m.div>
              )}
            </AnimatePresence>
          </TabsContent>

          {/* ---------------------------------------------------------------- */}
          {/* History Tab                                                        */}
          {/* ---------------------------------------------------------------- */}
          <TabsContent value="history" className="space-y-3">
            {history.length === 0 ? (
              <div className="text-center py-16 text-muted-foreground">
                <div className="size-16 rounded-2xl mx-auto mb-4 flex items-center justify-center border border-border bg-muted">
                  <span className="text-3xl font-mono text-muted-foreground" aria-hidden="true">
                    &#x2102;
                  </span>
                </div>
                <p className="text-sm">{t('history.empty')}</p>
                <p className="text-xs mt-1">{t('history.emptyHint')}</p>
              </div>
            ) : (
              <>
                <div className="flex justify-between items-center py-1">
                  <p className="text-sm text-muted-foreground">
                    {t('history.count', { count: history.length })}
                  </p>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setHistory([])}
                    className="text-xs text-muted-foreground gap-1"
                  >
                    <RefreshCw className="size-3" />
                    {t('history.clear')}
                  </Button>
                </div>
                <div className="space-y-2 max-h-[560px] overflow-y-auto pr-1">
                  {history.map((entry, idx) => (
                    <m.div
                      key={entry.id}
                      initial={{ opacity: 0, x: -12 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ duration: 0.25, delay: idx * 0.02 }}
                      className="rounded-xl border border-border bg-muted p-3"
                    >
                      <p className="text-xs font-mono text-muted-foreground mb-1.5 truncate">
                        {describeOperation(entry.operation)}
                      </p>
                      <p className="text-sm font-mono font-bold text-foreground">
                        = {entry.result.rectangular}
                      </p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {t('history.polar', { value: entry.result.polar })}
                      </p>
                    </m.div>
                  ))}
                </div>
              </>
            )}
          </TabsContent>
        </Tabs>

        {/* Reference card */}
        <details className="text-sm rounded-xl border border-border bg-muted mt-4 overflow-hidden">
          <summary className="cursor-pointer font-semibold px-4 py-3 text-foreground select-none">
            {t('reference.title')}
          </summary>
          <div className="px-4 pb-4 space-y-3 border-t border-border pt-3">
            <div className="grid sm:grid-cols-2 gap-4">
              {[
                {
                  title: t('reference.forms.title'),
                  items: [
                    t('reference.forms.rectangular'),
                    t('reference.forms.polar'),
                    t('reference.forms.exponential'),
                  ],
                },
                {
                  title: t('reference.identities.title'),
                  items: [
                    'i² = −1',
                    t('reference.identities.euler'),
                    '|z| = √(a²+b²)',
                    'z·ζ = |z||ζ|\u2220(\u03b8+\u03c6)',
                  ],
                },
                {
                  title: t('reference.arithmetic.title'),
                  items: [
                    t('reference.arithmetic.add'),
                    t('reference.arithmetic.multiply'),
                    t('reference.arithmetic.divide'),
                  ],
                },
                {
                  title: t('reference.conjugate.title'),
                  items: ['z̄ of a+bi = a−bi', 'z·z̄ = |z|²', 'arg(z) ∈ (−π, π] = (−180°, 180°]'],
                },
              ].map(({ title, items }) => (
                <div key={title}>
                  <p className="font-semibold mb-1 text-xs text-foreground">{title}</p>
                  <ul className="text-xs space-y-1 text-muted-foreground">
                    {items.map((item) => (
                      <li key={item} className="flex items-start gap-1.5">
                        <span
                          className="mt-1.5 size-1 rounded-full shrink-0 bg-muted-foreground"
                          aria-hidden="true"
                        />
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </details>
      </div>
    </m.div>
  );
}

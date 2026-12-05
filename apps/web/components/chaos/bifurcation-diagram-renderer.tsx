'use client';

import { ChevronDown, Cpu, Zap } from 'lucide-react';
import { AnimatePresence, m } from 'motion/react';
import { useFormatter, useTranslations } from 'next-intl';
import {
  type MouseEvent,
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useCanvasSize } from '@/components/plots/use-canvas-size';
import { useHidePresenceKey } from '@/lib/hooks/use-hide-presence-key';
import { plexMono, plexSans } from '@/styles/fonts';
import {
  BIFURCATION_DEFAULTS,
  type BifurcationGPUParams,
  type BifurcationMapType,
  type BifurcationPoint,
  bifurcationRValue,
  computeBifurcationGPU,
  packBifurcationPoints,
} from './webgpu-bifurcation';

export type { BifurcationMapType, BifurcationPoint };

interface BifurcationDiagramRendererProps {
  data: BifurcationPoint[];
  /**
   * When true the component computes its own data on the GPU (CPU fallback), when false
   * on the CPU. Either way a finished computation replaces the `data` prop it finished
   * over, and a new `data` array (the chaos page passes its CPU dataset, again on each
   * Regenerate) replaces the last computation.
   */
  enableGPU?: boolean;
  /** Sampling params used for both the GPU and the CPU path. Defaults to the standard full diagram. */
  gpuParams?: BifurcationGPUParams;
}

const MARGIN = { top: 50, right: 48, bottom: 62, left: 72 } as const;

/** Largest zoom factor of the wheel, pinch and button controls. */
const MAX_ZOOM = 12;

/** Radius, in CSS pixels, within which the hover tooltip snaps to a point. */
const HOVER_RADIUS_PX = 16;

/** Number of r-buckets in the hover index. */
const HOVER_BINS = 1024;

/**
 * High-performance Bifurcation Diagram Renderer.
 *
 * Rendering stack (in priority order):
 *
 * 1. **WebGPU compute** (when `enableGPU` is true and the browser supports it):
 *    A WGSL compute shader runs ALL r-values simultaneously on the GPU,
 *    achieving 100-1000x speedup versus the CPU loop.  The GPU result
 *    replaces the `data` prop once available.
 *
 * 2. **Canvas 2D ImageData** (CPU fallback):
 *    Pixel-level writes to a Uint8ClampedArray, flushed with a single
 *    putImageData() call — typically 20-50x faster than arc() per point.
 *
 * Visual:
 * - Multi-stop hue gradient: emerald → cyan → indigo → violet
 * - Soft 3×3 additive-blend glow per point for natural bloom.
 * - Zoom + pan via scroll wheel / pinch / drag; the canvas redraws when its container resizes.
 * - Hover tooltip snapping to the nearest point (bucketed index, O(points per bucket)).
 * - GPU/CPU backend badge in the top-left corner.
 */
// ── Map metadata ─────────────────────────────────────────────────────────────

interface MapMeta {
  defaultRMin: number;
  defaultRMax: number;
  description: string;
  /** Message keys (namespace `chaos.bifurcationRenderer.axis`) for the x- and y-axis titles. */
  rAxisKey: 'rLogistic' | 'rGeneric' | 'rGauss' | 'rCircle';
  xAxisKey: 'xLogistic' | 'xGeneric';
}

const MAP_META: Record<BifurcationMapType, MapMeta> = {
  logistic: {
    defaultRMin: 2.5,
    defaultRMax: 4.0,
    description: 'x_{n+1} = r·x·(1−x)',
    rAxisKey: 'rLogistic',
    xAxisKey: 'xLogistic',
  },
  sine: {
    defaultRMin: 0.0,
    defaultRMax: 1.0,
    description: 'x_{n+1} = r·sin(π·x)',
    rAxisKey: 'rGeneric',
    xAxisKey: 'xGeneric',
  },
  tent: {
    defaultRMin: 0.0,
    defaultRMax: 2.0,
    description: 'x_{n+1} = r·min(x, 1−x)',
    rAxisKey: 'rGeneric',
    xAxisKey: 'xGeneric',
  },
  cubic: {
    defaultRMin: 0.0,
    defaultRMax: 3.0,
    description: 'x_{n+1} = r·x − x³',
    rAxisKey: 'rGeneric',
    xAxisKey: 'xGeneric',
  },
  gauss: {
    defaultRMin: -1,
    defaultRMax: 1.0,
    description: 'x_{n+1} = exp(−αx²) + β',
    rAxisKey: 'rGauss',
    xAxisKey: 'xGeneric',
  },
  circle: {
    defaultRMin: 0.0,
    defaultRMax: 3.0,
    description: 'x_{n+1} = x + Ω − k/(2π)·sin(2πx)',
    rAxisKey: 'rCircle',
    xAxisKey: 'xGeneric',
  },
};

const MAP_TYPES: BifurcationMapType[] = ['logistic', 'sine', 'tent', 'cubic', 'gauss', 'circle'];

// ── Presets ──────────────────────────────────────────────────────────────────

type PresetId =
  | 'logisticClassic'
  | 'logisticFull'
  | 'periodDoubling'
  | 'onsetOfChaos'
  | 'bandMerging'
  | 'sine'
  | 'cubic'
  | 'tent'
  | 'gauss'
  | 'circle';

interface BifurcationPreset {
  id: PresetId;
  rMin: number;
  rMax: number;
  xMin: number;
  xMax: number;
  equation: string;
  mapType: BifurcationMapType;
  x0: number;
}

const BIFURCATION_PRESETS: readonly BifurcationPreset[] = [
  {
    id: 'logisticClassic',
    rMin: 2.5,
    rMax: 4.0,
    xMin: 0,
    xMax: 1,
    equation: 'r*x*(1-x)',
    mapType: 'logistic',
    x0: 0.5,
  },
  {
    id: 'logisticFull',
    rMin: 0,
    rMax: 4.0,
    xMin: 0,
    xMax: 1,
    equation: 'r*x*(1-x)',
    mapType: 'logistic',
    x0: 0.5,
  },
  {
    id: 'periodDoubling',
    rMin: 3.4,
    rMax: 3.6,
    xMin: 0.3,
    xMax: 0.9,
    equation: 'r*x*(1-x)',
    mapType: 'logistic',
    x0: 0.5,
  },
  {
    id: 'onsetOfChaos',
    rMin: 3.54,
    rMax: 3.58,
    xMin: 0.34,
    xMax: 0.9,
    equation: 'r*x*(1-x)',
    mapType: 'logistic',
    x0: 0.5,
  },
  {
    id: 'bandMerging',
    rMin: 3.57,
    rMax: 3.83,
    xMin: 0.1,
    xMax: 0.95,
    equation: 'r*x*(1-x)',
    mapType: 'logistic',
    x0: 0.5,
  },
  {
    id: 'sine',
    rMin: 0,
    rMax: 1,
    xMin: 0,
    xMax: 1,
    equation: 'r*sin(pi*x)',
    mapType: 'sine',
    x0: 0.5,
  },
  {
    id: 'cubic',
    rMin: 0,
    rMax: 3,
    xMin: -2,
    xMax: 2,
    equation: 'r*x-x^3',
    mapType: 'cubic',
    x0: 0.5,
  },
  {
    id: 'tent',
    rMin: 0,
    rMax: 2,
    xMin: 0,
    xMax: 1,
    equation: 'r*min(x,1-x)',
    mapType: 'tent',
    x0: 0.5,
  },
  {
    id: 'gauss',
    rMin: -1,
    rMax: 1,
    xMin: -1,
    xMax: 1,
    equation: 'exp(-alpha*x^2)+beta',
    mapType: 'gauss',
    x0: 0.5,
  },
  {
    id: 'circle',
    rMin: 0,
    rMax: 3,
    xMin: 0,
    xMax: 1,
    equation: 'x+omega-k/(2*pi)*sin(2*pi*x)',
    mapType: 'circle',
    x0: 0.5,
  },
];

/**
 * CPU evaluation of a single iteration of the chosen map. Mirrors the WGSL kernel.
 */
function cpuIterateMap(mapType: BifurcationMapType, r: number, x: number): number {
  switch (mapType) {
    case 'logistic':
      return r * x * (1 - x);
    case 'sine':
      return r * Math.sin(Math.PI * x);
    case 'tent':
      return r * Math.min(x, 1 - x);
    case 'cubic':
      return r * x - x * x * x;
    case 'gauss':
      return Math.exp(-6.2 * x * x) + r; // alpha=6.2, beta=r
    case 'circle': {
      // fract(): the fractional part in [0, 1), also for negative arguments.
      const v = x + r - (0.5 / Math.PI) * Math.sin(2 * Math.PI * x);
      return v - Math.floor(v);
    }
  }
}

/**
 * Synchronous CPU bifurcation computation (fallback path). Samples the same inclusive
 * r-grid as the WebGPU kernel and returns interleaved `[r0, x0, r1, x1, …]` pairs.
 */
export function computeBifurcationCPU(
  mapType: BifurcationMapType,
  rMin: number,
  rMax: number,
  x0: number,
  rSteps: number = BIFURCATION_DEFAULTS.rSteps,
  warmup: number = BIFURCATION_DEFAULTS.warmup,
  plotPoints: number = BIFURCATION_DEFAULTS.plotPoints,
): Float32Array {
  const out = new Float32Array(rSteps * plotPoints * 2);
  let n = 0;
  for (let i = 0; i < rSteps; i++) {
    const r = bifurcationRValue(rMin, rMax, rSteps, i);
    let x = x0;
    let diverged = false;
    for (let j = 0; j < warmup; j++) {
      x = cpuIterateMap(mapType, r, x);
      if (!Number.isFinite(x) || Math.abs(x) > 1e6) {
        diverged = true;
        break;
      }
    }
    if (diverged) continue;
    for (let j = 0; j < plotPoints; j++) {
      x = cpuIterateMap(mapType, r, x);
      if (!Number.isFinite(x) || Math.abs(x) > 1e6) break;
      out[n++] = r;
      out[n++] = x;
    }
  }
  return out.slice(0, n);
}

// ── View + hover helpers ─────────────────────────────────────────────────────

interface Bounds {
  minR: number;
  maxR: number;
  minX: number;
  maxX: number;
  rangeR: number;
  rangeX: number;
}

interface ViewWindow {
  dispMinR: number;
  dispMaxR: number;
  dispMinX: number;
  dispMaxX: number;
}

/**
 * The visible data window at the current zoom level. `pan` is in data units: a positive
 * `pan.r` shifts the window to lower r-values, a positive `pan.x` to lower x-values.
 */
function viewWindow(bounds: Bounds, zoom: { x: number; y: number }, pan: { r: number; x: number }) {
  const visibleRangeR = bounds.rangeR / zoom.x;
  const visibleRangeX = bounds.rangeX / zoom.y;
  const dispMinR = bounds.minR + (bounds.rangeR - visibleRangeR) / 2 - pan.r;
  const dispMinX = bounds.minX + (bounds.rangeX - visibleRangeX) / 2 - pan.x;
  return {
    dispMinR,
    dispMaxR: dispMinR + visibleRangeR,
    dispMinX,
    dispMaxX: dispMinX + visibleRangeX,
  } satisfies ViewWindow;
}

interface HoverIndex {
  minR: number;
  rangeR: number;
  /** `order[binStart[b] … binStart[b + 1])` are the point indices whose r falls in bucket b. */
  binStart: Uint32Array;
  order: Uint32Array;
}

function hoverBin(index: Pick<HoverIndex, 'minR' | 'rangeR'>, r: number): number {
  const b = Math.floor(((r - index.minR) / index.rangeR) * HOVER_BINS);
  return Math.min(HOVER_BINS - 1, Math.max(0, b));
}

/** Buckets the points by r once per dataset (counting sort, O(n)). */
export function buildHoverIndex(data: Float32Array, minR: number, rangeR: number): HoverIndex {
  const count = data.length / 2;
  const binStart = new Uint32Array(HOVER_BINS + 1);
  const order = new Uint32Array(count);
  const index: HoverIndex = { minR, rangeR, binStart, order };
  const bins = new Uint16Array(count);
  for (let i = 0; i < count; i++) {
    const bin = hoverBin(index, data[2 * i] as number);
    bins[i] = bin;
    binStart[bin + 1] = (binStart[bin + 1] as number) + 1;
  }
  for (let bin = 0; bin < HOVER_BINS; bin++) {
    binStart[bin + 1] = (binStart[bin + 1] as number) + (binStart[bin] as number);
  }
  const cursor = binStart.slice(0, HOVER_BINS);
  for (let i = 0; i < count; i++) {
    const bin = bins[i] as number;
    const slot = cursor[bin] as number;
    order[slot] = i;
    cursor[bin] = slot + 1;
  }
  return index;
}

/**
 * The point closest to the cursor, measured in screen pixels, within `radiusPx`.
 * `rPerPx` / `xPerPx` convert pixel offsets to data units.
 */
export function nearestHoverPoint(
  data: Float32Array,
  index: HoverIndex,
  cursor: { r: number; x: number },
  scale: { rPerPx: number; xPerPx: number },
  radiusPx: number,
): BifurcationPoint | null {
  const first = hoverBin(index, cursor.r - radiusPx * scale.rPerPx);
  const last = hoverBin(index, cursor.r + radiusPx * scale.rPerPx);
  let best: BifurcationPoint | null = null;
  let bestDist = radiusPx * radiusPx;
  const from = index.binStart[first] as number;
  const to = index.binStart[last + 1] as number;
  for (let k = from; k < to; k++) {
    const i = index.order[k] as number;
    const r = data[2 * i] as number;
    const x = data[2 * i + 1] as number;
    const dx = (r - cursor.r) / scale.rPerPx;
    const dy = (x - cursor.x) / scale.xPerPx;
    const dist = dx * dx + dy * dy;
    if (dist <= bestDist) {
      bestDist = dist;
      best = { r, x };
    }
  }
  return best;
}

export function BifurcationDiagramRenderer({
  data: propData,
  enableGPU = true,
  gpuParams,
}: BifurcationDiagramRendererProps) {
  const t = useTranslations('chaos.bifurcationRenderer');
  const format = useFormatter();

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const animationFrameRef = useRef<number | null>(null);
  const renderTimeRef = useRef<HTMLSpanElement>(null);
  const imageDataRef = useRef<ImageData | null>(null);
  // The container's size; a change (window resize, sidebar toggle, split-pane drag,
  // a pixel-ratio change where the device-pixel box is observed) resizes the backing
  // store and redraws.
  const size = useCanvasSize(containerRef);
  const pixelWidth = size?.pixelWidth ?? 0;
  const pixelHeight = size?.pixelHeight ?? 0;

  // Resize the backing store only when the device-pixel size changes.
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || pixelWidth === 0 || pixelHeight === 0) return;
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  }, [pixelWidth, pixelHeight]);

  // ── Map/parameter controls ──────────────────────────────────────────────────
  const [mapType, setMapType] = useState<BifurcationMapType>('logistic');
  const [rMin, setRMin] = useState(2.5);
  const [rMax, setRMax] = useState(4.0);
  const [x0, setX0] = useState(0.5);
  // The preset's x-window; null derives the window from the data.
  const [xRange, setXRange] = useState<{ min: number; max: number } | null>(null);
  // String buffers for the numeric inputs (validated on blur/enter)
  const [rMinStr, setRMinStr] = useState('2.5');
  const [rMaxStr, setRMaxStr] = useState('4.0');
  const [x0Str, setX0Str] = useState('0.5');
  const [showControls, setShowControls] = useState(false);
  const [showPresets, setShowPresets] = useState(false);

  // The newer of the two datasets is drawn: a computation (GPU or CPU) replaces the prop
  // dataset it finished over, and a new prop dataset (a Regenerate on the chaos page)
  // replaces the last computation. Both compare the prop by identity.
  const propPacked = useMemo(() => packBifurcationPoints(propData), [propData]);
  const [computed, setComputed] = useState<{
    points: Float32Array;
    over: BifurcationPoint[];
  } | null>(null);
  const activeData = computed?.over === propData ? computed.points : propPacked;
  // Stores a finished computation against the prop dataset it replaces.
  const storeComputed = useEffectEvent((points: Float32Array) => {
    setComputed({ points, over: propData });
  });
  const pointCount = activeData.length / 2;
  const [gpuStatus, setGpuStatus] = useState<'idle' | 'loading' | 'done' | 'unavailable'>('idle');
  const [gpuMs, setGpuMs] = useState<number | null>(null);

  const [zoom, setZoom] = useState({ x: 1, y: 1 });
  // Pan stored in data-space units (r-units, x-units) so zoom changes don't
  // corrupt the pan offset.  Positive panR shifts the view window right
  // (shows lower r-values), positive panX shifts up (shows lower x-values).
  const [pan, setPan] = useState({ r: 0, x: 0 });
  const [isPanning, setIsPanning] = useState(false);
  // dragStart stores the data-space pan value at the moment the drag began,
  // plus the client coordinates so we can compute the delta.
  const [dragStart, setDragStart] = useState({ clientX: 0, clientY: 0, panR: 0, panX: 0 });
  const [hoveredPoint, setHoveredPoint] = useState<{
    r: number;
    x: number;
    screenX: number;
    screenY: number;
  } | null>(null);

  // Activity hides the page instead of unmounting it: close the preset list, drop the hover tooltip and end any drag on hide.
  useLayoutEffect(() => {
    return () => {
      setShowPresets(false);
      setHoveredPoint(null);
      setIsPanning(false);
    };
  }, []);
  // The same hide remounts the preset list's and the tooltip's AnimatePresence, so neither fades out on show.
  const overlayPresenceKey = useHidePresenceKey();

  const lastPinchDistRef = useRef<number | null>(null);

  const rSteps = gpuParams?.rSteps ?? BIFURCATION_DEFAULTS.rSteps;
  const warmup = gpuParams?.warmup ?? BIFURCATION_DEFAULTS.warmup;
  const plotPoints = gpuParams?.plotPoints ?? BIFURCATION_DEFAULTS.plotPoints;
  // Inputs of the last finished sweep, its own or the page's (a new prop dataset); null while
  // one runs or a hide cut it off. A new prop dataset sets it, which drops the run in flight.
  const doneKeyRef = useRef<string | null>(null);

  // ── Compute trigger — re-runs when map params change ────────────────────────
  // Activity re-runs this on every show: skip a sweep already finished for these inputs.
  useEffect(() => {
    const key = JSON.stringify([enableGPU, mapType, rMin, rMax, x0, rSteps, warmup, plotPoints]);
    if (doneKeyRef.current === key) return;
    doneKeyRef.current = null;
    if (!enableGPU) {
      // Pure CPU path — run synchronously and update data
      storeComputed(computeBifurcationCPU(mapType, rMin, rMax, x0, rSteps, warmup, plotPoints));
      doneKeyRef.current = key;
      return;
    }

    setGpuStatus('loading');
    let cancelled = false;

    const runCPU = () => {
      setGpuStatus('unavailable');
      storeComputed(computeBifurcationCPU(mapType, rMin, rMax, x0, rSteps, warmup, plotPoints));
      doneKeyRef.current = key;
    };

    (async () => {
      try {
        const result = await computeBifurcationGPU({
          rMin,
          rMax,
          rSteps,
          warmup,
          plotPoints,
          x0,
          mapType,
        });
        if (cancelled || doneKeyRef.current !== null) return;

        if (result === null) {
          // WebGPU unavailable — run CPU fallback
          runCPU();
          return;
        }

        setGpuMs(result.gpuMs);
        storeComputed(result.points);
        setGpuStatus('done');
        doneKeyRef.current = key;
      } catch (_err) {
        if (!cancelled && doneKeyRef.current === null) runCPU();
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [enableGPU, mapType, rMin, rMax, x0, rSteps, warmup, plotPoints]);

  // ── Bounds ──────────────────────────────────────────────────────────────────
  const bounds = useMemo<Bounds>(() => {
    let minR: number;
    let maxR: number;
    let minX: number;
    let maxX: number;
    if (pointCount === 0) {
      minR = 2.5;
      maxR = 4.0;
      minX = 0;
      maxX = 1;
    } else {
      minR = maxR = activeData[0] as number;
      minX = maxX = activeData[1] as number;
      for (let i = 2; i < activeData.length; i += 2) {
        const r = activeData[i] as number;
        const x = activeData[i + 1] as number;
        if (r < minR) minR = r;
        if (r > maxR) maxR = r;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
      }
    }
    if (xRange) {
      minX = xRange.min;
      maxX = xRange.max;
    }
    return { minR, maxR, minX, maxX, rangeR: maxR - minR || 1, rangeX: maxX - minX || 1 };
  }, [activeData, pointCount, xRange]);

  const hoverIndex = useMemo(
    () => buildHoverIndex(activeData, bounds.minR, bounds.rangeR),
    [activeData, bounds.minR, bounds.rangeR],
  );

  /**
   * Emerald → cyan → indigo → violet palette.
   * Canvas renderers may use dynamic HSL (acceptable per project conventions).
   */
  const progressToRGBA = useCallback((progress: number): [number, number, number] => {
    let hue: number;
    let sat: number;
    let lit: number;

    if (progress < 0.25) {
      const t = progress / 0.25;
      hue = 160 + t * 26;
      sat = 72 + t * 10;
      lit = 56;
    } else if (progress < 0.5) {
      const t = (progress - 0.25) / 0.25;
      hue = 186 + t * 18;
      sat = 82;
      lit = 58 + t * 4;
    } else if (progress < 0.75) {
      const t = (progress - 0.5) / 0.25;
      hue = 204 + t * 35;
      sat = 82 - t * 14;
      lit = 62 - t * 4;
    } else {
      const t = (progress - 0.75) / 0.25;
      hue = 239 + t * 33;
      sat = 68 + t * 14;
      lit = 58 + t * 6;
    }

    const h = hue / 360;
    const s = sat / 100;
    const l = lit / 100;
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    const hue2rgb = (tt: number) => {
      let t = tt;
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    return [
      Math.round(hue2rgb(h + 1 / 3) * 255),
      Math.round(hue2rgb(h) * 255),
      Math.round(hue2rgb(h - 1 / 3) * 255),
    ];
  }, []);

  // ── Helpers to commit string inputs to numeric state ────────────────────────
  const commitRMin = useCallback(() => {
    const v = parseFloat(rMinStr);
    if (!Number.isNaN(v) && v < rMax) {
      setRMin(v);
      setZoom({ x: 1, y: 1 });
      setPan({ r: 0, x: 0 });
    } else {
      setRMinStr(String(rMin));
    }
  }, [rMinStr, rMax, rMin]);

  const commitRMax = useCallback(() => {
    const v = parseFloat(rMaxStr);
    if (!Number.isNaN(v) && v > rMin) {
      setRMax(v);
      setZoom({ x: 1, y: 1 });
      setPan({ r: 0, x: 0 });
    } else {
      setRMaxStr(String(rMax));
    }
  }, [rMaxStr, rMin, rMax]);

  const commitX0 = useCallback(() => {
    const v = parseFloat(x0Str);
    if (!Number.isNaN(v) && v > 0 && v < 1) {
      setX0(v);
    } else {
      setX0Str(String(x0));
    }
  }, [x0Str, x0]);

  const handleMapChange = useCallback((m: BifurcationMapType) => {
    const meta = MAP_META[m];
    setMapType(m);
    setRMin(meta.defaultRMin);
    setRMax(meta.defaultRMax);
    setRMinStr(String(meta.defaultRMin));
    setRMaxStr(String(meta.defaultRMax));
    setX0(0.5);
    setX0Str('0.5');
    setXRange(null);
    setZoom({ x: 1, y: 1 });
    setPan({ r: 0, x: 0 });
  }, []);

  // A new prop dataset is the chaos page's logistic sweep over r 2.5 to 4 (a Regenerate):
  // the controls, the axes, the title and the badge switch to describe it and the zoom and pan
  // return to the full view, and the sweep key is marked done so the compute effect starts no
  // sweep of its own for it and drops one in flight. Picking a map
  // afterwards is a new choice and sweeps. This runs after the compute effect, so a show
  // (Activity) with a dataset that arrived while hidden skips the old map's finished sweep
  // first and then adopts the dataset.
  const shownPropRef = useRef(propData);
  const adoptPropData = useEffectEvent((data: BifurcationPoint[]) => {
    if (shownPropRef.current === data) return;
    shownPropRef.current = data;
    handleMapChange('logistic');
    setGpuStatus('idle');
    setGpuMs(null);
    const logistic = MAP_META.logistic;
    doneKeyRef.current = JSON.stringify([
      enableGPU,
      'logistic',
      logistic.defaultRMin,
      logistic.defaultRMax,
      0.5,
      rSteps,
      warmup,
      plotPoints,
    ]);
  });
  useEffect(() => {
    adoptPropData(propData);
  }, [propData]);

  const handlePresetChange = useCallback((preset: BifurcationPreset) => {
    setMapType(preset.mapType);
    setRMin(preset.rMin);
    setRMax(preset.rMax);
    setRMinStr(String(preset.rMin));
    setRMaxStr(String(preset.rMax));
    setX0(preset.x0);
    setX0Str(String(preset.x0));
    setXRange({ min: preset.xMin, max: preset.xMax });
    setZoom({ x: 1, y: 1 });
    setPan({ r: 0, x: 0 });
    setShowPresets(false);
  }, []);

  // ── Canvas draw ─────────────────────────────────────────────────────────────
  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !size || size.pixelWidth === 0 || pointCount === 0) return;

    const t0 = performance.now();
    const ctx = canvas.getContext('2d', {
      alpha: false,
      desynchronized: true,
      willReadFrequently: false,
    });
    if (!ctx) return;

    // Draw in CSS pixels; the extent comes from the same rounded device-pixel size
    // as the backing store, so the plot fills the canvas exactly.
    const { dpr } = size;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const W = size.pixelWidth / dpr;
    const H = size.pixelHeight / dpr;
    const m = MARGIN;
    const plotW = W - m.left - m.right;
    const plotH = H - m.top - m.bottom;
    const tick = (v: number) =>
      format.number(v, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    // Background
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#060a18');
    bg.addColorStop(0.5, '#0a1020');
    bg.addColorStop(1, '#060a18');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    const plotBg = ctx.createLinearGradient(m.left, m.top, m.left, m.top + plotH);
    plotBg.addColorStop(0, 'rgba(10,18,40,0.90)');
    plotBg.addColorStop(1, 'rgba(6,12,28,0.75)');
    ctx.fillStyle = plotBg;
    ctx.fillRect(m.left, m.top, plotW, plotH);

    ctx.strokeStyle = 'rgba(99,102,241,0.22)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(m.left, m.top, plotW, plotH);

    const { dispMinR, dispMaxR, dispMinX, dispMaxX } = viewWindow(bounds, zoom, pan);

    const rToScreenX = (rv: number) => m.left + ((rv - dispMinR) / (dispMaxR - dispMinR)) * plotW;
    const xToScreenY = (xv: number) =>
      m.top + plotH - ((xv - dispMinX) / (dispMaxX - dispMinX)) * plotH;

    // Grid
    ctx.save();
    const NUM_H = 8;
    const NUM_V = 10;
    for (let i = 0; i <= NUM_H; i++) {
      const y = m.top + (i * plotH) / NUM_H;
      const val = dispMaxX - (i / NUM_H) * (dispMaxX - dispMinX);
      ctx.globalAlpha = i % 2 === 0 ? 0.4 : 0.18;
      ctx.strokeStyle = '#1e2d45';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(m.left, y);
      ctx.lineTo(m.left + plotW, y);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#475569';
      ctx.font = `10px ${plexMono.style.fontFamily}`;
      ctx.textAlign = 'right';
      ctx.fillText(tick(val), m.left - 8, y + 3.5);
    }
    for (let i = 0; i <= NUM_V; i++) {
      const x = m.left + (i * plotW) / NUM_V;
      const rVal = dispMinR + (i / NUM_V) * (dispMaxR - dispMinR);
      ctx.globalAlpha = i % 2 === 0 ? 0.4 : 0.18;
      ctx.strokeStyle = '#1e2d45';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, m.top);
      ctx.lineTo(x, m.top + plotH);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#475569';
      ctx.font = `10px ${plexMono.style.fontFamily}`;
      ctx.textAlign = 'center';
      ctx.fillText(tick(rVal), x, m.top + plotH + 18);
    }
    ctx.restore();
    ctx.globalAlpha = 1;

    // Axes
    const axisGrad = ctx.createLinearGradient(m.left, m.top, m.left, m.top + plotH);
    axisGrad.addColorStop(0, 'rgba(52,211,153,0.9)');
    axisGrad.addColorStop(0.5, 'rgba(129,140,248,0.9)');
    axisGrad.addColorStop(1, 'rgba(167,139,250,0.9)');
    ctx.strokeStyle = axisGrad;
    ctx.lineWidth = 2;
    ctx.shadowBlur = 5;
    ctx.shadowColor = 'rgba(129,140,248,0.4)';
    ctx.beginPath();
    ctx.moveTo(m.left, m.top);
    ctx.lineTo(m.left, m.top + plotH);
    ctx.lineTo(m.left + plotW, m.top + plotH);
    ctx.stroke();
    ctx.shadowBlur = 0;

    // ── ImageData pixel scatter ──────────────────────────────────────────────
    ctx.save();
    ctx.beginPath();
    ctx.rect(m.left, m.top, plotW, plotH);
    ctx.clip();

    const bufW = Math.ceil(plotW * dpr);
    const bufH = Math.ceil(plotH * dpr);
    // The pixel buffer is kept across draws and reallocated only when the plot resizes.
    let imageData = imageDataRef.current;
    if (imageData?.width !== bufW || imageData.height !== bufH) {
      imageData = ctx.createImageData(bufW, bufH);
      imageDataRef.current = imageData;
    }
    const pixels = imageData.data;

    // Fill plot background
    for (let i = 0; i < pixels.length; i += 4) {
      pixels[i] = 8;
      pixels[i + 1] = 14;
      pixels[i + 2] = 30;
      pixels[i + 3] = 255;
    }

    /**
     * 3×3 soft-glow neighbourhood (additive blend).
     * Centre pixel gets full brightness; diagonals get 70/255, ortho 140/255.
     */
    const OFFSETS: ReadonlyArray<readonly [number, number, number]> = [
      [0, 0, 255],
      [-1, 0, 140],
      [1, 0, 140],
      [0, -1, 140],
      [0, 1, 140],
      [-1, -1, 70],
      [1, -1, 70],
      [-1, 1, 70],
      [1, 1, 70],
    ];

    const paintPixel = (px: number, py: number, cr: number, cg: number, cb: number) => {
      const ix = Math.round(px);
      const iy = Math.round(py);
      for (const [dx, dy, alpha] of OFFSETS) {
        const nx = ix + dx;
        const ny = iy + dy;
        if (nx < 0 || ny < 0 || nx >= bufW || ny >= bufH) continue;
        const idx = (ny * bufW + nx) * 4;
        pixels[idx] = Math.min(255, (pixels[idx] ?? 0) + Math.round((cr * alpha) / 255));
        pixels[idx + 1] = Math.min(255, (pixels[idx + 1] ?? 0) + Math.round((cg * alpha) / 255));
        pixels[idx + 2] = Math.min(255, (pixels[idx + 2] ?? 0) + Math.round((cb * alpha) / 255));
      }
    };

    let visibleCount = 0;
    for (let i = 0; i < activeData.length; i += 2) {
      const pr = activeData[i] as number;
      const px = activeData[i + 1] as number;
      if (pr < dispMinR || pr > dispMaxR || px < dispMinX || px > dispMaxX) continue;

      const sx = (rToScreenX(pr) - m.left) * dpr;
      const sy = (xToScreenY(px) - m.top) * dpr;
      if (sx < 0 || sy < 0 || sx >= bufW || sy >= bufH) continue;

      const progress = (pr - bounds.minR) / bounds.rangeR;
      const [cr, cg, cb] = progressToRGBA(progress);
      paintPixel(sx, sy, cr, cg, cb);
      visibleCount++;
    }

    ctx.putImageData(imageData, m.left * dpr, m.top * dpr);
    ctx.restore();

    // Axis labels
    const meta = MAP_META[mapType];
    ctx.save();
    ctx.shadowBlur = 5;
    ctx.shadowColor = 'rgba(52,211,153,0.4)';
    const xAxisGrad = ctx.createLinearGradient(m.left, 0, m.left + plotW, 0);
    xAxisGrad.addColorStop(0, '#34d399');
    xAxisGrad.addColorStop(0.5, '#38bdf8');
    xAxisGrad.addColorStop(1, '#a78bfa');
    ctx.fillStyle = xAxisGrad;
    ctx.font = `bold 13px ${plexSans.style.fontFamily}`;
    ctx.textAlign = 'center';
    ctx.fillText(t(`axis.${meta.rAxisKey}`), m.left + plotW / 2, H - 12);
    ctx.translate(16, m.top + plotH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'center';
    ctx.fillText(t(`axis.${meta.xAxisKey}`), 0, 0);
    ctx.restore();

    // Title
    ctx.save();
    const titleGrad = ctx.createLinearGradient(m.left, 0, m.left + plotW, 0);
    titleGrad.addColorStop(0, '#a5b4fc');
    titleGrad.addColorStop(0.5, '#c4b5fd');
    titleGrad.addColorStop(1, '#a5b4fc');
    ctx.fillStyle = titleGrad;
    ctx.font = `bold 16px ${plexSans.style.fontFamily}`;
    ctx.textAlign = 'center';
    ctx.shadowBlur = 8;
    ctx.shadowColor = 'rgba(129,140,248,0.7)';
    ctx.fillText(t('canvas.title', { map: t(`maps.${mapType}`) }), m.left + plotW / 2, 30);
    ctx.restore();

    // Performance badge. The draw time goes straight to the info bar's text node so
    // that drawing never schedules a React render.
    const elapsed = performance.now() - t0;
    const elapsedText = format.number(elapsed, {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    });
    if (renderTimeRef.current)
      renderTimeRef.current.textContent = t('info.draw', { ms: elapsedText });

    ctx.save();
    ctx.shadowBlur = 0;
    const bx = W - 148,
      by = 8,
      bw = 138,
      bh = 24;
    ctx.fillStyle = 'rgba(6,182,212,0.12)';
    ctx.fillRect(bx, by, bw, bh);
    ctx.strokeStyle = 'rgba(6,182,212,0.45)';
    ctx.lineWidth = 1;
    ctx.strokeRect(bx, by, bw, bh);
    ctx.fillStyle = '#06b6d4';
    ctx.font = `bold 10px ${plexMono.style.fontFamily}`;
    ctx.textAlign = 'center';
    ctx.fillText(
      t('canvas.badge', { points: format.number(visibleCount), ms: elapsedText }),
      bx + bw / 2,
      by + 15,
    );
    ctx.restore();
  }, [activeData, pointCount, zoom, pan, bounds, progressToRGBA, mapType, t, format, size]);

  // Redraw on a data, view or size change
  useEffect(() => {
    if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
    animationFrameRef.current = requestAnimationFrame(draw);
    return () => {
      if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
    };
  }, [draw]);

  const zoomBy = useCallback((factor: number) => {
    setZoom((prev) => ({
      x: Math.max(1, Math.min(MAX_ZOOM, prev.x * factor)),
      y: Math.max(1, Math.min(MAX_ZOOM, prev.y * factor)),
    }));
  }, []);

  // Wheel zoom
  const handleWheel = useCallback(
    (e: WheelEvent) => {
      e.preventDefault();
      zoomBy(e.deltaY < 0 ? 1.12 : 1 / 1.12);
    },
    [zoomBy],
  );

  // Mouse pan — store the data-space pan at drag start plus the client
  // coordinates so we can compute the displacement in data units on move.
  const handleMouseDown = useCallback(
    (e: MouseEvent) => {
      setIsPanning(true);
      setDragStart({ clientX: e.clientX, clientY: e.clientY, panR: pan.r, panX: pan.x });
    },
    [pan],
  );

  const handleMouseMove = useCallback(
    (e: MouseEvent) => {
      if (isPanning) {
        const container = containerRef.current;
        if (container) {
          const rect = container.getBoundingClientRect();
          const plotW = rect.width - MARGIN.left - MARGIN.right;
          const plotH = rect.height - MARGIN.top - MARGIN.bottom;
          // Convert screen-space drag delta to data-space delta.
          // Dragging right (positive dClientX) moves the window left in data
          // space, so dispMinR decreases → pan.r increases.
          const dClientX = e.clientX - dragStart.clientX;
          const dClientY = e.clientY - dragStart.clientY;
          const drPerPx = bounds.rangeR / (zoom.x * plotW);
          const dxPerPx = bounds.rangeX / (zoom.y * plotH);
          setPan({
            r: dragStart.panR + dClientX * drPerPx,
            x: dragStart.panX - dClientY * dxPerPx,
          });
        }
      }

      const canvas = canvasRef.current;
      if (!canvas || pointCount === 0) return;
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const m = MARGIN;
      if (mx < m.left || mx > rect.width - m.right || my < m.top || my > rect.height - m.bottom) {
        setHoveredPoint(null);
        return;
      }
      const plotW = rect.width - m.left - m.right;
      const plotH = rect.height - m.top - m.bottom;
      const { dispMinR, dispMaxR, dispMinX, dispMaxX } = viewWindow(bounds, zoom, pan);
      const rPerPx = (dispMaxR - dispMinR) / plotW;
      const xPerPx = (dispMaxX - dispMinX) / plotH;
      const cursor = {
        r: dispMinR + (mx - m.left) * rPerPx,
        x: dispMaxX - (my - m.top) * xPerPx,
      };
      const pt = nearestHoverPoint(
        activeData,
        hoverIndex,
        cursor,
        { rPerPx, xPerPx },
        HOVER_RADIUS_PX,
      );
      setHoveredPoint(pt ? { r: pt.r, x: pt.x, screenX: mx, screenY: my } : null);
    },
    [isPanning, dragStart, activeData, pointCount, hoverIndex, bounds, pan, zoom],
  );

  const handleMouseUp = useCallback(() => setIsPanning(false), []);
  const handleMouseLeave = useCallback(() => {
    setIsPanning(false);
    setHoveredPoint(null);
  }, []);

  const resetView = useCallback(() => {
    setZoom({ x: 1, y: 1 });
    setPan({ r: 0, x: 0 });
  }, []);

  // Wheel and pinch listeners are native and non-passive: React registers its touch
  // listeners as passive, so a React `onTouchMove` could not call preventDefault().
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const pinchDistance = (e: TouchEvent): number | null => {
      const a = e.touches[0];
      const b = e.touches[1];
      if (e.touches.length !== 2 || !a || !b) return null;
      return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    };
    const onTouchStart = (e: TouchEvent) => {
      lastPinchDistRef.current = pinchDistance(e);
    };
    const onTouchMove = (e: TouchEvent) => {
      const dist = pinchDistance(e);
      if (dist === null) return;
      e.preventDefault();
      const last = lastPinchDistRef.current;
      lastPinchDistRef.current = dist;
      if (last !== null && last > 0) zoomBy(dist / last);
    };
    const onTouchEnd = () => {
      lastPinchDistRef.current = null;
    };

    canvas.addEventListener('wheel', handleWheel, { passive: false });
    canvas.addEventListener('touchstart', onTouchStart, { passive: true });
    canvas.addEventListener('touchmove', onTouchMove, { passive: false });
    canvas.addEventListener('touchend', onTouchEnd);
    canvas.addEventListener('touchcancel', onTouchEnd);
    return () => {
      canvas.removeEventListener('wheel', handleWheel);
      canvas.removeEventListener('touchstart', onTouchStart);
      canvas.removeEventListener('touchmove', onTouchMove);
      canvas.removeEventListener('touchend', onTouchEnd);
      canvas.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [handleWheel, zoomBy]);

  const isZoomed = zoom.x !== 1 || zoom.y !== 1 || pan.r !== 0 || pan.x !== 0;

  // ── GPU status badge label ───────────────────────────────────────────────
  const formatMs = (ms: number, digits: number) =>
    format.number(ms, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const gpuBadgeLabel: string = (() => {
    switch (gpuStatus) {
      case 'loading':
        return t('status.computing');
      case 'done':
        return gpuMs !== null
          ? t('status.done', { ms: formatMs(gpuMs, 0) })
          : t('status.doneNoTime');
      case 'unavailable':
        return t('status.unavailable');
      default:
        return enableGPU ? t('status.ready') : t('status.cpuMode');
    }
  })();

  const gpuBadgeColor: string =
    gpuStatus === 'done'
      ? 'from-emerald-500/20 to-cyan-500/20 border-emerald-500/40 text-emerald-300'
      : gpuStatus === 'unavailable'
        ? 'from-amber-500/20 to-orange-500/20 border-amber-500/40 text-amber-300'
        : 'from-indigo-500/20 to-violet-500/20 border-indigo-500/40 text-indigo-300';

  const pointCountText = format.number(pointCount);
  const mapLabel = t(`maps.${mapType}`);

  return (
    <div ref={containerRef} className="relative size-full">
      <canvas
        ref={canvasRef}
        className="size-full"
        style={{ cursor: isPanning ? 'grabbing' : 'grab', touchAction: 'none' }}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseLeave}
        role="img"
        aria-label={t(gpuStatus === 'done' ? 'aria.diagramGpu' : 'aria.diagramCpu', {
          map: mapLabel,
          points: pointCountText,
        })}
      />

      {/* ── Presets dropdown ─────────────────────────────────────────── */}
      <div className="absolute bottom-14 left-3">
        <button
          type="button"
          onClick={() => setShowPresets((v) => !v)}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-mono font-semibold
            bg-black border border-white/10 text-white/70
            hover:border-white/30 hover:text-white transition-colors duration-150
            focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          aria-expanded={showPresets}
          aria-haspopup="listbox"
          aria-label={t('presets.selectLabel')}
        >
          {t('presets.button')}
          <ChevronDown
            className={`size-3 transition-transform duration-150 ${showPresets ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </button>

        <AnimatePresence key={overlayPresenceKey}>
          {showPresets && (
            <m.div
              initial={{ opacity: 0, y: 8, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.97 }}
              transition={{ duration: 0.15 }}
              className="absolute bottom-full left-0 mb-2 w-64 max-h-72 overflow-y-auto rounded-xl
                bg-black border border-white/10 shadow-overlay"
              role="listbox"
              aria-label={t('presets.listLabel')}
            >
              <div className="px-3 py-2 border-b border-white/8">
                <p className="text-[10px] font-semibold text-white/60 uppercase tracking-widest">
                  {t('presets.button')}
                </p>
              </div>
              <div className="py-1">
                {BIFURCATION_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    role="option"
                    aria-selected={
                      mapType === preset.mapType && rMin === preset.rMin && rMax === preset.rMax
                    }
                    onClick={() => handlePresetChange(preset)}
                    className="w-full text-left px-3 py-2 hover:bg-white/8 transition-colors duration-100
                      focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring"
                  >
                    <div className="text-[11px] font-mono font-semibold text-white/85">
                      {t(`presets.names.${preset.id}`)}
                    </div>
                    <div className="text-[9px] font-mono text-white/60 mt-0.5">
                      {preset.equation} |{' '}
                      {t('presets.range', {
                        rMin: format.number(preset.rMin),
                        rMax: format.number(preset.rMax),
                      })}
                    </div>
                  </button>
                ))}
              </div>
            </m.div>
          )}
        </AnimatePresence>
      </div>

      {/* ── Parameter controls panel ────────────────────────────────────── */}
      {/* Toggle button */}
      <button
        type="button"
        onClick={() => setShowControls((v) => !v)}
        className="absolute bottom-14 right-3 px-2.5 py-1.5 rounded-lg text-[11px] font-mono font-semibold
          bg-black border border-white/10 text-white/70
          hover:border-white/30 hover:text-white transition-colors duration-150
          focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        aria-expanded={showControls}
        aria-label={t('controls.toggleLabel')}
      >
        {showControls ? t('controls.hide') : t('controls.show')}
      </button>

      <AnimatePresence>
        {showControls && (
          <m.div
            initial={{ opacity: 0, y: 12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.97 }}
            transition={{ duration: 0.18 }}
            className="absolute bottom-24 right-3 w-72 rounded-xl overflow-hidden
              bg-black border border-white/10"
            role="region"
            aria-label={t('controls.regionLabel')}
          >
            <div className="px-4 py-3 border-b border-white/8">
              <p className="text-[11px] font-semibold text-white/80 uppercase tracking-widest">
                {t('controls.heading')}
              </p>
            </div>
            <div className="px-4 py-3 space-y-4">
              {/* Map type selector */}
              <div className="space-y-1.5">
                <span className="text-[10px] font-mono text-white/50 uppercase tracking-wider">
                  {t('controls.mapFunction')}
                </span>
                <div className="flex gap-1.5 flex-wrap">
                  {MAP_TYPES.map((mt) => (
                    <button
                      key={mt}
                      type="button"
                      onClick={() => handleMapChange(mt)}
                      className={[
                        'px-2.5 py-1 rounded text-[11px] font-mono transition-colors duration-150',
                        'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring',
                        mapType === mt
                          ? 'bg-indigo-500/30 border border-indigo-400/60 text-indigo-200'
                          : 'bg-white/5 border border-white/10 text-white/50 hover:text-white/80 hover:bg-white/10',
                      ].join(' ')}
                      aria-pressed={mapType === mt}
                    >
                      {t(`maps.${mt}`)}
                    </button>
                  ))}
                </div>
                <p className="text-[10px] font-mono text-white/60 italic">
                  {MAP_META[mapType].description}
                </p>
              </div>

              {/* r range */}
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label
                    htmlFor="bifurcation-rmin"
                    className="text-[10px] font-mono text-white/50 uppercase tracking-wider"
                  >
                    {t('controls.rMin')}
                  </label>
                  <input
                    id="bifurcation-rmin"
                    type="number"
                    step="0.1"
                    value={rMinStr}
                    onChange={(e) => setRMinStr(e.target.value)}
                    onBlur={commitRMin}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') commitRMin();
                    }}
                    className="w-full px-2 py-1 rounded bg-white/5 border border-white/10
                      text-[11px] font-mono text-white/80
                      focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="bifurcation-rmax"
                    className="text-[10px] font-mono text-white/50 uppercase tracking-wider"
                  >
                    {t('controls.rMax')}
                  </label>
                  <input
                    id="bifurcation-rmax"
                    type="number"
                    step="0.1"
                    value={rMaxStr}
                    onChange={(e) => setRMaxStr(e.target.value)}
                    onBlur={commitRMax}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') commitRMax();
                    }}
                    className="w-full px-2 py-1 rounded bg-white/5 border border-white/10
                      text-[11px] font-mono text-white/80
                      focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  />
                </div>
              </div>

              {/* Initial condition x₀ */}
              <div className="space-y-1">
                <label
                  htmlFor="bifurcation-x0"
                  className="text-[10px] font-mono text-white/50 uppercase tracking-wider"
                >
                  {t('controls.x0')}
                </label>
                <input
                  id="bifurcation-x0"
                  type="number"
                  step="0.05"
                  min="0.01"
                  max="0.99"
                  value={x0Str}
                  onChange={(e) => setX0Str(e.target.value)}
                  onBlur={commitX0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitX0();
                  }}
                  className="w-full px-2 py-1 rounded bg-white/5 border border-white/10
                    text-[11px] font-mono text-white/80
                    focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                />
              </div>

              <p className="text-[9px] text-white/60 font-mono leading-relaxed">
                {t('controls.hint')}
              </p>
            </div>
          </m.div>
        )}
      </AnimatePresence>

      {/* GPU/CPU backend badge */}
      <m.div
        initial={{ opacity: 0, y: -6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.15 }}
        className={`absolute top-3 left-3 flex items-center gap-1.5 px-2.5 py-1 rounded-lg
          text-[11px] font-mono font-semibold border bg-linear-to-r/oklab ${gpuBadgeColor}
          pointer-events-none`}
        aria-live="polite"
        aria-label={t('status.backendLabel', { status: gpuBadgeLabel })}
      >
        {gpuStatus === 'done' ? (
          <Zap className="size-3" aria-hidden="true" />
        ) : (
          <Cpu className="size-3" aria-hidden="true" />
        )}
        {gpuBadgeLabel}
      </m.div>

      {/* GPU timing detail — shown after compute finishes */}
      <AnimatePresence>
        {gpuStatus === 'done' && gpuMs !== null && (
          <m.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ delay: 0.3 }}
            className="absolute top-10 left-3 px-2.5 py-1.5 rounded-lg pointer-events-none
              bg-black border border-white/10"
          >
            <div className="text-[10px] font-mono space-y-0.5">
              <div className="text-emerald-300">
                {t('gpuDetail.compute', { ms: formatMs(gpuMs, 1) })}
              </div>
              <div className="text-white/70">
                {t('gpuDetail.points', { points: pointCountText })}
              </div>
            </div>
          </m.div>
        )}
      </AnimatePresence>

      {/* GPU loading overlay */}
      <AnimatePresence>
        {gpuStatus === 'loading' && (
          <m.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 flex items-center justify-center pointer-events-none"
          >
            <div
              className="flex flex-col items-center gap-3 px-6 py-4 rounded-xl
              bg-black border border-indigo-500/30"
            >
              <m.div
                animate={{ rotate: 360 }}
                transition={{ duration: 1.2, repeat: Infinity, ease: 'linear' }}
                className="size-7 rounded-full border-2 border-indigo-400 border-t-transparent"
                aria-hidden="true"
              />
              <div className="text-sm font-semibold text-indigo-300">{t('loading.title')}</div>
              <div className="text-xs text-white/70 font-mono">
                {t('loading.detail', { steps: format.number(rSteps) })}
              </div>
            </div>
          </m.div>
        )}
      </AnimatePresence>

      {/* Zoom controls */}
      <fieldset
        className="absolute top-3 right-3 flex flex-col gap-1 border-0 p-0 m-0"
        aria-label={t('zoom.group')}
      >
        <button
          type="button"
          onClick={() => zoomBy(1.3)}
          className="size-8 flex items-center justify-center rounded-lg text-sm font-bold
            bg-black border border-white/10 text-white/80
            hover:bg-white/10 hover:text-white hover:border-white/25
            focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring
            transition-colors duration-150"
          aria-label={t('zoom.in')}
        >
          +
        </button>
        <div
          className="w-8 h-6 flex items-center justify-center rounded text-[10px]
            font-mono text-white/50 bg-black/40 border border-white/5"
          role="status"
          aria-live="polite"
          aria-label={t('zoom.level', { level: formatMs(zoom.x, 1) })}
        >
          {t('zoom.badge', { level: formatMs(zoom.x, 1) })}
        </div>
        <button
          type="button"
          onClick={() => zoomBy(1 / 1.3)}
          className="size-8 flex items-center justify-center rounded-lg text-sm font-bold
            bg-black border border-white/10 text-white/80
            hover:bg-white/10 hover:text-white hover:border-white/25
            focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring
            transition-colors duration-150"
          aria-label={t('zoom.out')}
        >
          −
        </button>
      </fieldset>

      {/* Hover tooltip */}
      <AnimatePresence key={overlayPresenceKey}>
        {hoveredPoint && (
          <m.div
            initial={{ opacity: 0, scale: 0.85, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.85, y: 8 }}
            transition={{ duration: 0.12 }}
            className="absolute pointer-events-none px-3 py-2 rounded-lg shadow-overlay"
            style={{
              left: hoveredPoint.screenX + 16,
              top: hoveredPoint.screenY - 48,
              background: 'linear-gradient(135deg,rgba(10,18,40,0.97),rgba(16,26,50,0.97))',
              border: '1px solid rgba(52,211,153,0.3)',
            }}
          >
            <div className="text-xs font-mono space-y-0.5">
              <div className="text-emerald-300 font-semibold">
                {t('tooltip.r', {
                  value: format.number(hoveredPoint.r, {
                    minimumFractionDigits: 4,
                    maximumFractionDigits: 4,
                  }),
                })}
              </div>
              <div className="text-cyan-300">
                {t('tooltip.x', {
                  value: format.number(hoveredPoint.x, {
                    minimumFractionDigits: 6,
                    maximumFractionDigits: 6,
                  }),
                })}
              </div>
            </div>
          </m.div>
        )}
      </AnimatePresence>

      {/* Reset button — beside the zoom column, clear of the presets button */}
      <AnimatePresence>
        {isZoomed && (
          <m.button
            initial={{ opacity: 0, scale: 0.85, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.85, y: -8 }}
            whileHover={{ scale: 1.04 }}
            whileTap={{ scale: 0.96 }}
            onClick={resetView}
            className="absolute top-3 right-14 px-3 py-1.5 text-xs font-semibold rounded-lg"
            style={{
              background: 'linear-gradient(135deg,rgba(52,211,153,0.16),rgba(129,140,248,0.16))',
              border: '1px solid rgba(52,211,153,0.35)',
              color: '#34d399',
            }}
            aria-label={t('reset.label')}
          >
            {t('reset.text')}
          </m.button>
        )}
      </AnimatePresence>

      {/* Info bar */}
      <m.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2 }}
        className="absolute bottom-3 left-3 px-2.5 py-1.5 rounded-lg text-[10px] font-mono pointer-events-none"
        style={{
          background: 'rgba(6,10,24,0.78)',
          border: '1px solid rgba(100,116,139,0.22)',
          color: '#475569',
        }}
      >
        <span className="text-emerald-300 font-semibold">
          {t('info.points', { points: pointCountText })}
        </span>
        <span className="mx-1.5">·</span>
        {t('info.zoomHint')}
        <span className="mx-1.5">·</span>
        {t('info.panHint')}
        <span className="mx-1.5">·</span>
        <span ref={renderTimeRef} className="text-cyan-400" />
      </m.div>
    </div>
  );
}

'use client';

/**
 * Modernized plot examples and demonstrations
 * Features: Gradient backgrounds, animated patterns, sticky headers, glass-morphism cards
 * Accessibility: semantic landmarks and headings
 *
 * Fixes applied:
 *  1. Auto-refresh on function change (debounced in Plot2D)
 *  2. Axis labels scale with zoom (live viewport in Plot2D / AxisLabels)
 *  3. Polar zoom via mouse wheel (in Plot2D)
 *  4. Analysis panel below each graph (PlotAnalysisPanel)
 *  5. Redesigned preset chips with gradient hover, category headers, 10 per category
 *
 * @module app/plot/page
 */

import { evaluate, parseRelationSystem } from '@nextcalc/math-engine';
import type {
  IRenderer,
  Plot2DCartesianConfig,
  Plot2DParametricConfig,
  Plot2DPolarConfig,
  Plot2DRelationConfig,
} from '@nextcalc/plot-engine';
import { Activity, Layers, Maximize2, Zap } from 'lucide-react';
import { m } from 'motion/react';
import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { useCallback, useMemo, useState } from 'react';
import { VariableSliders } from '@/components/plot/variable-sliders';
import { type FunctionDefinition, FunctionInput } from '@/components/plots/FunctionInput';
import { Plot2D } from '@/components/plots/Plot2D';
import { type AnalysisFunction, PlotAnalysisPanel } from '@/components/plots/PlotAnalysisPanel';
import { PlotContainer } from '@/components/plots/PlotContainer';
import { PlotExportToolbar } from '@/components/plots/PlotExportToolbar';
import {
  type PolarAnalysisFunction,
  PolarAnalysisPanel,
} from '@/components/plots/PolarAnalysisPanel';
import {
  RELATION_COLORS,
  type RelationDefinition,
  RelationInput,
} from '@/components/plots/RelationInput';
import { DataRegressionTab } from '@/components/plots/regression/DataRegressionTab';
import { buildRelationConfig } from '@/components/plots/relation-config';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

// The 3D surface editor pulls in three.js; load it only when its tab renders.
const SurfaceEditor3D = dynamic(
  () =>
    import('@/components/plots/SurfaceEditor3D').then((mod) => ({ default: mod.SurfaceEditor3D })),
  { ssr: false },
);

// ---------------------------------------------------------------------------
// Preset data  (Fix 5: 10 per category)
// ---------------------------------------------------------------------------

interface CartesianPreset {
  label: string;
  functions: FunctionDefinition[];
}

interface PolarPreset {
  label: string;
  functions: FunctionDefinition[];
}

interface ParametricPreset {
  label: string;
  xFunctions: FunctionDefinition[];
  yFunctions: FunctionDefinition[];
}

const CARTESIAN_PRESETS: CartesianPreset[] = [
  {
    label: 'sin(x)',
    functions: [
      { id: 'cart-sin', expression: 'sin(x)', label: 'sin(x)', color: '#2563eb', isValid: true },
    ],
  },
  {
    label: 'cos(x)',
    functions: [
      { id: 'cart-cos', expression: 'cos(x)', label: 'cos(x)', color: '#dc2626', isValid: true },
    ],
  },
  {
    label: 'tan(x)',
    functions: [
      { id: 'cart-tan', expression: 'tan(x)', label: 'tan(x)', color: '#ea580c', isValid: true },
    ],
  },
  {
    label: 'x²',
    functions: [{ id: 'cart-x2', expression: 'x^2', label: 'x²', color: '#059669', isValid: true }],
  },
  {
    label: 'x³',
    functions: [{ id: 'cart-x3', expression: 'x^3', label: 'x³', color: '#7c3aed', isValid: true }],
  },
  {
    label: 'sqrt(x)',
    functions: [
      { id: 'cart-sqrt', expression: 'sqrt(x)', label: 'sqrt(x)', color: '#0891b2', isValid: true },
    ],
  },
  {
    label: '1/x',
    functions: [
      { id: 'cart-inv', expression: '1/x', label: '1/x', color: '#ec4899', isValid: true },
    ],
  },
  {
    label: 'Gaussian',
    functions: [
      {
        id: 'cart-gauss',
        expression: 'exp(-x^2)',
        label: 'e^(−x²)',
        color: '#f59e0b',
        isValid: true,
      },
    ],
  },
  {
    label: 'sinc',
    functions: [
      {
        id: 'cart-sinc',
        expression: 'sin(x)/x',
        label: 'sin(x)/x',
        color: '#8b5cf6',
        isValid: true,
      },
    ],
  },
  {
    label: 'abs(x)',
    functions: [
      { id: 'cart-abs', expression: 'abs(x)', label: 'abs(x)', color: '#10b981', isValid: true },
    ],
  },
];

const POLAR_PRESETS: PolarPreset[] = [
  {
    label: 'Rose 3',
    functions: [
      {
        id: 'pol-rose3',
        expression: 'cos(3*theta)',
        label: 'r=cos(3θ)',
        color: '#8b5cf6',
        isValid: true,
      },
    ],
  },
  {
    label: 'Cardioid',
    functions: [
      {
        id: 'pol-cardioid',
        expression: '1 + cos(theta)',
        label: 'r=1+cos(θ)',
        color: '#2563eb',
        isValid: true,
      },
    ],
  },
  {
    label: 'Spiral',
    functions: [
      { id: 'pol-spiral', expression: 'theta', label: 'r=θ', color: '#059669', isValid: true },
    ],
  },
  {
    label: 'Rose 4',
    functions: [
      {
        id: 'pol-rose4',
        expression: 'sin(2*theta)',
        label: 'r=sin(2θ)',
        color: '#f59e0b',
        isValid: true,
      },
    ],
  },
  {
    label: '2cos(θ)',
    functions: [
      {
        id: 'pol-circle',
        expression: '2*cos(theta)',
        label: 'r=2cos(θ)',
        color: '#dc2626',
        isValid: true,
      },
    ],
  },
  {
    label: 'Limaçon',
    functions: [
      {
        id: 'pol-limacon',
        expression: '1 + 2*sin(theta)',
        label: 'r=1+2sin(θ)',
        color: '#ec4899',
        isValid: true,
      },
    ],
  },
  {
    label: 'Half-rose',
    functions: [
      {
        id: 'pol-halfrose',
        expression: 'cos(theta/2)',
        label: 'r=cos(θ/2)',
        color: '#ea580c',
        isValid: true,
      },
    ],
  },
  {
    label: 'sin²(θ)',
    functions: [
      {
        id: 'pol-sin2',
        expression: 'sin(theta)^2',
        label: 'r=sin²(θ)',
        color: '#0891b2',
        isValid: true,
      },
    ],
  },
  {
    label: '1/θ',
    functions: [
      { id: 'pol-hyp', expression: '1/theta', label: 'r=1/θ', color: '#7c3aed', isValid: true },
    ],
  },
  {
    label: 'Rose 2+3',
    functions: [
      {
        id: 'pol-rose23',
        expression: '2 + sin(3*theta)',
        label: 'r=2+sin(3θ)',
        color: '#10b981',
        isValid: true,
      },
    ],
  },
];

const PARAMETRIC_PRESETS: ParametricPreset[] = [
  {
    label: 'Circle',
    xFunctions: [
      { id: 'par-cir-x', expression: 'sin(t)', label: 'x(t)', color: '#2563eb', isValid: true },
    ],
    yFunctions: [
      { id: 'par-cir-y', expression: 'cos(t)', label: 'y(t)', color: '#2563eb', isValid: true },
    ],
  },
  {
    label: 'Lissajous',
    xFunctions: [
      { id: 'par-lis-x', expression: '2*cos(t)', label: 'x(t)', color: '#8b5cf6', isValid: true },
    ],
    yFunctions: [
      { id: 'par-lis-y', expression: 'sin(2*t)', label: 'y(t)', color: '#8b5cf6', isValid: true },
    ],
  },
  {
    label: 'Spiral',
    xFunctions: [
      { id: 'par-spi-x', expression: 't*cos(t)', label: 'x(t)', color: '#059669', isValid: true },
    ],
    yFunctions: [
      { id: 'par-spi-y', expression: 't*sin(t)', label: 'y(t)', color: '#059669', isValid: true },
    ],
  },
  {
    label: 'Cardioid',
    xFunctions: [
      {
        id: 'par-crd-x',
        expression: 'cos(t)*(1-cos(t))',
        label: 'x(t)',
        color: '#dc2626',
        isValid: true,
      },
    ],
    yFunctions: [
      {
        id: 'par-crd-y',
        expression: 'sin(t)*(1-cos(t))',
        label: 'y(t)',
        color: '#dc2626',
        isValid: true,
      },
    ],
  },
  {
    label: 'Astroid',
    xFunctions: [
      { id: 'par-ast-x', expression: 'cos(t)^3', label: 'x(t)', color: '#ea580c', isValid: true },
    ],
    yFunctions: [
      { id: 'par-ast-y', expression: 'sin(t)^3', label: 'y(t)', color: '#ea580c', isValid: true },
    ],
  },
  {
    label: 'Cycloid',
    xFunctions: [
      { id: 'par-cyc-x', expression: 't - sin(t)', label: 'x(t)', color: '#f59e0b', isValid: true },
    ],
    yFunctions: [
      { id: 'par-cyc-y', expression: '1 - cos(t)', label: 'y(t)', color: '#f59e0b', isValid: true },
    ],
  },
  {
    label: 'Epitrochoid',
    xFunctions: [
      {
        id: 'par-epi-x',
        expression: '3*cos(t) - cos(3*t)',
        label: 'x(t)',
        color: '#ec4899',
        isValid: true,
      },
    ],
    yFunctions: [
      {
        id: 'par-epi-y',
        expression: '3*sin(t) - sin(3*t)',
        label: 'y(t)',
        color: '#ec4899',
        isValid: true,
      },
    ],
  },
  {
    label: 'Hypotrochoid',
    xFunctions: [
      {
        id: 'par-hyp-x',
        expression: '2*cos(t) + cos(2*t)',
        label: 'x(t)',
        color: '#0891b2',
        isValid: true,
      },
    ],
    yFunctions: [
      {
        id: 'par-hyp-y',
        expression: '2*sin(t) - sin(2*t)',
        label: 'y(t)',
        color: '#0891b2',
        isValid: true,
      },
    ],
  },
  {
    label: 'Rose',
    xFunctions: [
      {
        id: 'par-ros-x',
        expression: 'cos(3*t)*cos(t)',
        label: 'x(t)',
        color: '#7c3aed',
        isValid: true,
      },
    ],
    yFunctions: [
      {
        id: 'par-ros-y',
        expression: 'cos(3*t)*sin(t)',
        label: 'y(t)',
        color: '#7c3aed',
        isValid: true,
      },
    ],
  },
  {
    label: 'Figure-8',
    xFunctions: [
      { id: 'par-fig-x', expression: 'sin(t)', label: 'x(t)', color: '#10b981', isValid: true },
    ],
    yFunctions: [
      {
        id: 'par-fig-y',
        expression: 'sin(t)*cos(t)',
        label: 'y(t)',
        color: '#10b981',
        isValid: true,
      },
    ],
  },
];

interface RelationPreset {
  label: string;
  /** One expression per line; a system is 2+ expressions rendered together. */
  expressions: string[];
}

/** Default viewport for the 2D relations tab — a symmetric window around the origin. */
const RELATION_VIEWPORT = { xMin: -10, xMax: 10, yMin: -10, yMax: 10 };

const RELATION_PRESETS: RelationPreset[] = [
  {
    label: 'Circle x²+y²=25',
    expressions: ['x^2 + y^2 = 25'],
  },
  {
    label: 'Parabola region y>x²',
    expressions: ['y > x^2'],
  },
  {
    label: 'Half-disk system',
    expressions: ['x^2 + y^2 < 25', 'y > 0'],
  },
  {
    label: 'Band (chained)',
    expressions: ['-2 < x - y < 2'],
  },
];

// ---------------------------------------------------------------------------
// Fix 5: Redesigned preset chip component
// ---------------------------------------------------------------------------

interface PresetChipProps {
  label: string;
  onClick: () => void;
  accentGradient: string; // Tailwind gradient classes for border/glow on hover
  isActive?: boolean;
}

function PresetChip({ label, onClick, accentGradient, isActive = false }: PresetChipProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={[
        // Base layout
        'relative px-3 py-1.5 rounded-lg text-xs font-medium',
        'transition-all duration-200 ease-out',
        // Focus ring
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
        // Gradient border trick via pseudo-elements is achieved with a wrapper
        // approach: we use box-shadow + border for hover glow instead
        isActive
          ? [
              'text-foreground bg-background/80 border border-transparent',
              'shadow-[0_0_0_1.5px_var(--active-chip-ring),0_0_10px_var(--active-chip-glow)]',
              accentGradient,
            ].join(' ')
          : [
              'text-muted-foreground hover:text-foreground',
              'bg-background/40 hover:bg-background/70',
              'border border-border hover:border-transparent',
              // On hover we create a gradient border by using outline + inner shadow
              'hover:shadow-[0_0_0_1.5px_oklch(0.6056_0.2189_292.72_/_0.5),0_0_12px_oklch(0.6056_0.2189_292.72_/_0.15)]',
              accentGradient,
            ].join(' '),
      ].join(' ')}
      aria-label={`Load ${label} preset`}
      aria-pressed={isActive}
    >
      {label}
    </button>
  );
}

/** Preset chip group with category label + wrap */
function PresetGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="mb-4">
      <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-widest mb-2 flex items-center gap-1.5">
        <span className="h-px flex-1 bg-border/50" />
        {label}
        <span className="h-px flex-1 bg-border/50" />
      </p>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Page component
// ---------------------------------------------------------------------------

export default function PlotsExamplesPage() {
  const t = useTranslations('plots');
  const [activeTab, setActiveTab] = useState('2d-cartesian');

  // Renderers for PNG export, set by Plot2D's onRendererReady callback.
  const [cartesianRenderer, setCartesianRenderer] = useState<IRenderer | null>(null);
  const [polarRenderer, setPolarRenderer] = useState<IRenderer | null>(null);
  const [parametricRenderer, setParametricRenderer] = useState<IRenderer | null>(null);

  // Live viewport state — updated by the Plot2D pan/zoom events so the
  // analysis panel always reflects the current view.
  const [cartesianViewport, setCartesianViewport] = useState({
    xMin: -2 * Math.PI,
    xMax: 2 * Math.PI,
    yMin: -1.5,
    yMax: 1.5,
  });
  const [parametricViewport, setParametricViewport] = useState({
    xMin: -4,
    xMax: 4,
    yMin: -4,
    yMax: 4,
  });
  const [relationRenderer, setRelationRenderer] = useState<IRenderer | null>(null);
  const [relationViewport, setRelationViewport] = useState(RELATION_VIEWPORT);

  // Custom function state
  const [customFunctions, setCustomFunctions] = useState<FunctionDefinition[]>([
    { id: 'default-1', expression: 'sin(x)', label: 'sin(x)', color: '#2563eb', isValid: true },
    { id: 'default-2', expression: 'cos(x)', label: 'cos(x)', color: '#dc2626', isValid: true },
  ]);

  const [polarFunctions, setPolarFunctions] = useState<FunctionDefinition[]>([
    {
      id: 'polar-1',
      expression: '2 + sin(5*theta)',
      label: 'Rose curve',
      color: '#8b5cf6',
      isValid: true,
    },
  ]);

  const [parametricFunctionsX, setParametricFunctionsX] = useState<FunctionDefinition[]>([
    {
      id: 'param-x-1',
      expression: 'cos(t) * (2 + cos(5 * t))',
      label: 'x(t)',
      color: '#059669',
      isValid: true,
    },
  ]);

  const [parametricFunctionsY, setParametricFunctionsY] = useState<FunctionDefinition[]>([
    {
      id: 'param-y-1',
      expression: 'sin(t) * (2 + cos(5 * t))',
      label: 'y(t)',
      color: '#059669',
      isValid: true,
    },
  ]);

  const [relationDefinitions, setRelationDefinitions] = useState<RelationDefinition[]>([
    {
      id: 'relation-1',
      expression: 'x^2 + y^2 = 25',
      label: 'R1',
      color: RELATION_COLORS[0] ?? '#06b6d4',
      isValid: true,
      relationCount: 1,
    },
  ]);

  // Slider parameter values for each tab — keyed by parameter name, value is number
  const [cartesianSliderValues, setCartesianSliderValues] = useState<Record<string, number>>({});
  const [polarSliderValues, setPolarSliderValues] = useState<Record<string, number>>({});
  const [parametricSliderValues, setParametricSliderValues] = useState<Record<string, number>>({});
  const [relationSliderValues, setRelationSliderValues] = useState<Record<string, number>>({});

  // Active preset labels for visual indication
  const [activeCartesian, setActiveCartesian] = useState<string | null>(null);
  const [activePolar, setActivePolar] = useState<string | null>(null);
  const [activeParametric, setActiveParametric] = useState<string | null>(null);
  const [activeRelation, setActiveRelation] = useState<string | null>(null);

  // Preset click handlers
  const handleCartesianPreset = useCallback((preset: CartesianPreset) => {
    setCustomFunctions(preset.functions);
    setActiveCartesian(preset.label);
  }, []);

  const handlePolarPreset = useCallback((preset: PolarPreset) => {
    setPolarFunctions(preset.functions);
    setActivePolar(preset.label);
  }, []);

  const handleParametricPreset = useCallback((preset: ParametricPreset) => {
    setParametricFunctionsX(preset.xFunctions);
    setParametricFunctionsY(preset.yFunctions);
    setActiveParametric(preset.label);
  }, []);

  const handleRelationPreset = useCallback((preset: RelationPreset) => {
    setRelationDefinitions(
      preset.expressions.map((expression, index) => {
        // Presets are hand-written and always parse; the try/catch only
        // guards against a future typo regressing to a crash.
        let relationCount = 1;
        try {
          relationCount = parseRelationSystem(expression).length;
        } catch {
          // fall back to 1 — RelationInput will re-validate on next edit
        }
        return {
          id: `${preset.label}-${index}`,
          expression,
          label: `R${index + 1}`,
          color: RELATION_COLORS[index % RELATION_COLORS.length] ?? '#06b6d4',
          isValid: true,
          relationCount,
        };
      }),
    );
    setActiveRelation(preset.label);
  }, []);

  // Convert custom functions to plot config functions
  const customPlotFunctions = useMemo(() => {
    return customFunctions
      .filter((fn) => fn.isValid && fn.expression.trim())
      .map((fn) => ({
        fn: (x: number) => {
          const result = evaluate(fn.expression, { variables: { x, ...cartesianSliderValues } });
          return result.success ? Number(result.value) : NaN;
        },
        label: fn.label,
        style: { line: { width: 2, color: fn.color } },
      }));
  }, [customFunctions, cartesianSliderValues]);

  const customPolarPlotFunctions = useMemo(() => {
    return polarFunctions
      .filter((fn) => fn.isValid && fn.expression.trim())
      .map((fn) => ({
        fn: (theta: number) => {
          const result = evaluate(fn.expression, { variables: { theta, ...polarSliderValues } });
          return result.success ? Number(result.value) : NaN;
        },
        label: fn.label,
        style: { line: { width: 2, color: fn.color } },
      }));
  }, [polarFunctions, polarSliderValues]);

  // Convert parametric functions to plot config
  const customParametricPlotFunctions = useMemo(() => {
    const xFn = parametricFunctionsX[0];
    const yFn = parametricFunctionsY[0];

    if (!xFn || !yFn || !xFn.isValid || !yFn.isValid) {
      return [
        {
          x: (t: number) => Math.cos(t) * (2 + Math.cos(5 * t)),
          y: (t: number) => Math.sin(t) * (2 + Math.cos(5 * t)),
          label: 'Parametric curve',
          style: { line: { width: 2, color: '#059669' } },
        },
      ];
    }

    return [
      {
        x: (t: number) => {
          const result = evaluate(xFn.expression, { variables: { t, ...parametricSliderValues } });
          return result.success ? Number(result.value) : NaN;
        },
        y: (t: number) => {
          const result = evaluate(yFn.expression, { variables: { t, ...parametricSliderValues } });
          return result.success ? Number(result.value) : NaN;
        },
        label: xFn.label || 'Parametric curve',
        style: { line: { width: 2, color: xFn.color } },
      },
    ];
  }, [parametricFunctionsX, parametricFunctionsY, parametricSliderValues]);

  // Fix 4: Analysis panel functions — memoised AnalysisFunction arrays
  const cartesianAnalysisFunctions = useMemo<AnalysisFunction[]>(() => {
    return customFunctions
      .filter((fn) => fn.isValid && fn.expression.trim())
      .map((fn) => ({
        fn: (x: number) => {
          const result = evaluate(fn.expression, { variables: { x, ...cartesianSliderValues } });
          return result.success ? Number(result.value) : NaN;
        },
        label: fn.label,
        color: fn.color,
      }));
  }, [customFunctions, cartesianSliderValues]);

  // Polar analysis functions — memoised PolarAnalysisFunction arrays
  const polarAnalysisFunctions = useMemo<PolarAnalysisFunction[]>(() => {
    return polarFunctions
      .filter((fn) => fn.isValid && fn.expression.trim())
      .map((fn) => ({
        fn: (theta: number) => {
          const result = evaluate(fn.expression, { variables: { theta, ...polarSliderValues } });
          return result.success ? Number(result.value) : NaN;
        },
        label: fn.label,
        color: fn.color,
        expression: fn.expression,
      }));
  }, [polarFunctions, polarSliderValues]);

  // Configs
  const cartesianConfig: Plot2DCartesianConfig = {
    type: '2d-cartesian',
    functions: customPlotFunctions,
    viewport: {
      xMin: -2 * Math.PI,
      xMax: 2 * Math.PI,
      yMin: -1.5,
      yMax: 1.5,
    },
    xAxis: {
      label: 'x',
      min: -2 * Math.PI,
      max: 2 * Math.PI,
      scale: 'linear',
      grid: { enabled: true, majorStep: Math.PI / 2, color: '#e5e7eb', opacity: 0.5 },
      ticks: {
        enabled: true,
        format: (v) => {
          if (v === 0) return '0';
          if (Math.abs(v - Math.PI) < 0.01) return 'π';
          if (Math.abs(v + Math.PI) < 0.01) return '-π';
          if (Math.abs(v - 2 * Math.PI) < 0.01) return '2π';
          if (Math.abs(v + 2 * Math.PI) < 0.01) return '-2π';
          return Number(v.toPrecision(4)).toString();
        },
      },
    },
    yAxis: {
      label: 'y',
      min: -1.5,
      max: 1.5,
      scale: 'linear',
      grid: { enabled: true, majorStep: 0.5, color: '#e5e7eb', opacity: 0.5 },
      ticks: { enabled: true, format: (v) => Number(v.toPrecision(4)).toString() },
    },
    title: 'Cartesian Functions',
  };

  const polarConfig: Plot2DPolarConfig = {
    type: '2d-polar',
    functions: customPolarPlotFunctions,
    thetaRange: { min: 0, max: 2 * Math.PI },
    rRange: { min: 0, max: 3.5 },
    title: 'Polar Plot',
  };

  const parametricConfig: Plot2DParametricConfig = {
    type: '2d-parametric',
    functions: customParametricPlotFunctions,
    tRange: { min: 0, max: 2 * Math.PI },
    viewport: {
      xMin: -4,
      xMax: 4,
      yMin: -4,
      yMax: 4,
    },
    title: 'Parametric Curve',
  };

  // Fix 6: 2D relations (implicit curves + shaded inequality systems) — parsing
  // and field-compilation are non-trivial, so this is memoized like the other
  // custom-function arrays above.
  const relationConfig: Plot2DRelationConfig = useMemo(
    () =>
      buildRelationConfig(relationDefinitions, {
        viewport: RELATION_VIEWPORT,
        xAxis: {
          label: 'x',
          min: RELATION_VIEWPORT.xMin,
          max: RELATION_VIEWPORT.xMax,
          scale: 'linear',
          grid: { enabled: true, majorStep: 2, color: '#e5e7eb', opacity: 0.5 },
          ticks: { enabled: true, format: (v) => v.toFixed(0) },
        },
        yAxis: {
          label: 'y',
          min: RELATION_VIEWPORT.yMin,
          max: RELATION_VIEWPORT.yMax,
          scale: 'linear',
          grid: { enabled: true, majorStep: 2, color: '#e5e7eb', opacity: 0.5 },
          ticks: { enabled: true, format: (v) => v.toFixed(0) },
        },
        title: t('relation.plotTitle'),
        sliderValues: relationSliderValues,
      }),
    [relationDefinitions, relationSliderValues, t],
  );

  return (
    <div className="relative min-h-screen">
      {/* Animated gradient background */}
      <div className="fixed inset-0 -z-10 overflow-hidden">
        <div className="absolute inset-0 bg-linear-to-br/oklab from-background via-background/95 to-background" />
        <m.div
          className="absolute top-0 right-0 size-[500px] rounded-full bg-linear-to-br/oklab from-cyan-500/10 to-blue-500/10 blur-3xl"
          animate={{ x: [0, 100, 0], y: [0, 50, 0], scale: [1, 1.2, 1] }}
          transition={{ duration: 20, repeat: Number.POSITIVE_INFINITY, ease: 'easeInOut' }}
        />
        <m.div
          className="absolute bottom-0 left-0 size-[600px] rounded-full bg-linear-to-br/oklab from-purple-500/10 to-pink-500/10 blur-3xl"
          animate={{ x: [0, -100, 0], y: [0, -50, 0], scale: [1, 1.1, 1] }}
          transition={{ duration: 25, repeat: Number.POSITIVE_INFINITY, ease: 'easeInOut' }}
        />
        <div
          className="absolute inset-0 opacity-10"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(148, 163, 184, 0.1) 1px, transparent 1px), linear-gradient(to bottom, rgba(148, 163, 184, 0.1) 1px, transparent 1px)',
            backgroundSize: '40px 40px',
          }}
        />
      </div>

      <div className="container mx-auto py-8 px-4 relative">
        {/* Sticky header */}
        <m.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="sticky top-0 z-40 mb-8 -mx-4 px-4 py-6 bg-background/60 backdrop-blur-xl border-b border-border/50"
        >
          <div className="max-w-7xl mx-auto">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
              <div>
                <div className="flex items-center gap-3 mb-2">
                  <div className="p-2 rounded-lg bg-linear-to-br/oklab from-cyan-500/20 to-blue-500/20 border border-cyan-500/30">
                    <Layers className="size-6 text-cyan-700 dark:text-cyan-400" />
                  </div>
                  <h1 className="text-3xl font-bold heading-gradient">{t('pageTitle')}</h1>
                </div>
                <p className="text-muted-foreground text-sm md:text-base ml-14">{t('subtitle')}</p>
              </div>
              <div className="flex flex-wrap gap-2 ml-14 md:ml-0">
                <Badge
                  variant="outline"
                  className="border-accent-algorithms/30 text-accent-algorithms-fg bg-accent-algorithms/10"
                >
                  <Zap className="size-3 mr-1" />
                  {t('badge.fps')}
                </Badge>
                <Badge
                  variant="outline"
                  className="border-accent-symbolic/30 text-accent-symbolic-fg bg-accent-symbolic/10"
                >
                  <Activity className="size-3 mr-1" />
                  {t('badge.interactive')}
                </Badge>
                <Badge
                  variant="outline"
                  className="border-accent-plot/30 text-accent-plot-fg bg-accent-plot/10"
                >
                  <Maximize2 className="size-3 mr-1" />
                  {t('badge.responsive')}
                </Badge>
              </div>
            </div>
          </div>
        </m.div>

        {/* Tabs */}
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <m.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2, duration: 0.4 }}
          >
            <TabsList className="mb-8 p-1.5 rounded-xl bg-linear-to-br/oklab from-background/60 via-card/50 to-background/60 backdrop-blur-md border border-border shadow-[0_8px_32px_0_oklch(0_0_0_/_0.37)]">
              <TabsTrigger
                value="2d-cartesian"
                className="data-[state=active]:bg-linear-to-br/oklab data-[state=active]:from-cyan-900/50 data-[state=active]:to-blue-900/50 data-[state=active]:text-cyan-100 data-[state=active]:border data-[state=active]:border-cyan-500/50 data-[state=active]:shadow-[0_0_15px_oklch(0.7148_0.1257_215.22_/_0.3)] transition-all duration-200"
              >
                {t('tab.2dCartesian')}
              </TabsTrigger>
              <TabsTrigger
                value="2d-polar"
                className="data-[state=active]:bg-linear-to-br/oklab data-[state=active]:from-purple-900/50 data-[state=active]:to-pink-900/50 data-[state=active]:text-purple-100 data-[state=active]:border data-[state=active]:border-purple-500/50 data-[state=active]:shadow-[0_0_15px_oklch(0.6268_0.2325_303.9_/_0.3)] transition-all duration-200"
              >
                {t('tab.2dPolar')}
              </TabsTrigger>
              <TabsTrigger
                value="2d-parametric"
                className="data-[state=active]:bg-linear-to-br/oklab data-[state=active]:from-green-900/50 data-[state=active]:to-teal-900/50 data-[state=active]:text-green-100 data-[state=active]:border data-[state=active]:border-green-500/50 data-[state=active]:shadow-[0_0_15px_oklch(0.596_0.1274_163.23_/_0.3)] transition-all duration-200"
              >
                {t('tab.2dParametric')}
              </TabsTrigger>
              <TabsTrigger
                value="2d-relation"
                className="data-[state=active]:bg-linear-to-br/oklab data-[state=active]:from-amber-900/50 data-[state=active]:to-yellow-900/50 data-[state=active]:text-amber-100 data-[state=active]:border data-[state=active]:border-amber-500/50 data-[state=active]:shadow-[0_0_15px_oklch(0.7686_0.1647_70.08_/_0.3)] transition-all duration-200"
              >
                {t('tab.2dRelation')}
              </TabsTrigger>
              <TabsTrigger
                value="3d-surface"
                className="data-[state=active]:bg-linear-to-br/oklab data-[state=active]:from-orange-900/50 data-[state=active]:to-red-900/50 data-[state=active]:text-orange-100 data-[state=active]:border data-[state=active]:border-orange-500/50 data-[state=active]:shadow-[0_0_15px_oklch(0.7576_0.159_55.93_/_0.3)] transition-all duration-200"
              >
                {t('tab.3dSurface')}
              </TabsTrigger>
              <TabsTrigger
                value="data-regression"
                className="data-[state=active]:bg-linear-to-br/oklab data-[state=active]:from-rose-900/50 data-[state=active]:to-orange-900/50 data-[state=active]:text-rose-100 data-[state=active]:border data-[state=active]:border-rose-500/50 data-[state=active]:shadow-[0_0_15px_oklch(0.645_0.246_16.44_/_0.3)] transition-all duration-200"
              >
                {t('tab.dataRegression')}
              </TabsTrigger>
            </TabsList>
          </m.div>

          {/* ----------------------------------------------------------------
              2D CARTESIAN TAB
          ---------------------------------------------------------------- */}
          <TabsContent value="2d-cartesian" className="space-y-6">
            <m.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1, duration: 0.4 }}
              className="grid grid-cols-1 lg:grid-cols-3 gap-6"
            >
              {/* Sidebar */}
              <div className="lg:col-span-1">
                <div className="sticky top-24 space-y-4">
                  {/* Preset chips card */}
                  <div className="relative p-5 rounded-xl bg-linear-to-br/oklab from-background/60 via-card/50 to-background/60 backdrop-blur-md border border-border shadow-[0_8px_32px_0_oklch(0_0_0_/_0.37)]">
                    <div className="absolute inset-0 rounded-xl bg-linear-to-br/oklab from-cyan-500/5 to-blue-500/5 pointer-events-none" />
                    <div className="relative">
                      <PresetGroup label="Cartesian Presets">
                        {CARTESIAN_PRESETS.map((preset) => (
                          <PresetChip
                            key={preset.label}
                            label={preset.label}
                            onClick={() => handleCartesianPreset(preset)}
                            accentGradient="hover:shadow-[0_0_0_1.5px_oklch(0.7148_0.1257_215.22_/_0.6),0_0_14px_oklch(0.7148_0.1257_215.22_/_0.2)]"
                            isActive={activeCartesian === preset.label}
                          />
                        ))}
                      </PresetGroup>
                    </div>
                  </div>

                  {/* Function input card */}
                  <div className="relative p-5 rounded-xl bg-linear-to-br/oklab from-background/60 via-card/50 to-background/60 backdrop-blur-md border border-border shadow-[0_8px_32px_0_oklch(0_0_0_/_0.37)]">
                    <div className="absolute inset-0 rounded-xl bg-linear-to-br/oklab from-cyan-500/5 to-blue-500/5 pointer-events-none" />
                    <div className="relative">
                      <FunctionInput
                        functions={customFunctions}
                        onChange={(fns) => {
                          setCustomFunctions(fns);
                          setActiveCartesian(null);
                        }}
                        plotType="2d-cartesian"
                        maxFunctions={8}
                      />
                    </div>
                  </div>

                  {/* Variable sliders — shown only when free parameters are detected */}
                  <VariableSliders
                    expressions={customFunctions.map((fn) => fn.expression)}
                    onChange={setCartesianSliderValues}
                  />
                </div>
              </div>

              {/* Plot + analysis */}
              <div className="lg:col-span-2 space-y-4">
                <div className="flex items-center justify-end mb-2">
                  <PlotExportToolbar
                    renderer={cartesianRenderer}
                    plotConfig={cartesianConfig}
                    viewport={cartesianViewport}
                    label="cartesian"
                  />
                </div>
                <PlotContainer
                  title="2D Cartesian Plot"
                  description="Interactive plot with pan and zoom controls. Drag to pan, scroll to zoom."
                >
                  <div className="w-full aspect-[4/3]">
                    <Plot2D
                      config={cartesianConfig}
                      enableInteractions={true}
                      enableAnnotations={true}
                      onRendererReady={setCartesianRenderer}
                      onViewportChange={setCartesianViewport}
                    />
                  </div>
                </PlotContainer>

                {/* Fix 4: Analysis panel */}
                {cartesianAnalysisFunctions.length > 0 && (
                  <PlotAnalysisPanel
                    functions={cartesianAnalysisFunctions}
                    viewport={cartesianViewport}
                    samples={500}
                  />
                )}
              </div>
            </m.div>

            <div className="bg-linear-to-br/oklab from-background/80 to-card/80 p-4 rounded-lg border border-border">
              <h3 className="font-semibold text-foreground mb-2">Example Code</h3>
              <pre className="text-xs bg-background/80 text-foreground/80 p-3 rounded overflow-x-auto border border-border">
                {`import { Plot2D } from '@nextcalc/web/components/plots';

const config = {
  type: '2d-cartesian',
  functions: [
    { fn: (x) => Math.sin(x), label: 'sin(x)' },
    { fn: (x) => Math.cos(x), label: 'cos(x)' },
  ],
  viewport: { xMin: -6.28, xMax: 6.28, yMin: -1.5, yMax: 1.5 },
};

<Plot2D config={config} />`}
              </pre>
            </div>
          </TabsContent>

          {/* ----------------------------------------------------------------
              2D POLAR TAB
          ---------------------------------------------------------------- */}
          <TabsContent value="2d-polar" className="space-y-6">
            <m.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1, duration: 0.4 }}
              className="grid grid-cols-1 lg:grid-cols-3 gap-6"
            >
              {/* Sidebar */}
              <div className="lg:col-span-1">
                <div className="sticky top-24 space-y-4">
                  {/* Preset chips card */}
                  <div className="relative p-5 rounded-xl bg-linear-to-br/oklab from-background/60 via-card/50 to-background/60 backdrop-blur-md border border-border shadow-[0_8px_32px_0_oklch(0_0_0_/_0.37)]">
                    <div className="absolute inset-0 rounded-xl bg-linear-to-br/oklab from-purple-500/5 to-pink-500/5 pointer-events-none" />
                    <div className="relative">
                      <PresetGroup label="Polar Presets">
                        {POLAR_PRESETS.map((preset) => (
                          <PresetChip
                            key={preset.label}
                            label={preset.label}
                            onClick={() => handlePolarPreset(preset)}
                            accentGradient="hover:shadow-[0_0_0_1.5px_oklch(0.6268_0.2325_303.9_/_0.6),0_0_14px_oklch(0.6268_0.2325_303.9_/_0.2)]"
                            isActive={activePolar === preset.label}
                          />
                        ))}
                      </PresetGroup>
                    </div>
                  </div>

                  {/* Function input card */}
                  <div className="relative p-5 rounded-xl bg-linear-to-br/oklab from-background/60 via-card/50 to-background/60 backdrop-blur-md border border-border shadow-[0_8px_32px_0_oklch(0_0_0_/_0.37)]">
                    <div className="absolute inset-0 rounded-xl bg-linear-to-br/oklab from-purple-500/5 to-pink-500/5 pointer-events-none" />
                    <div className="relative">
                      <FunctionInput
                        functions={polarFunctions}
                        onChange={(fns) => {
                          setPolarFunctions(fns);
                          setActivePolar(null);
                        }}
                        plotType="2d-polar"
                        maxFunctions={8}
                      />
                    </div>
                  </div>

                  {/* Variable sliders — shown only when free parameters are detected */}
                  <VariableSliders
                    expressions={polarFunctions.map((fn) => fn.expression)}
                    onChange={setPolarSliderValues}
                  />
                </div>
              </div>

              {/* Plot area + analysis */}
              <div className="lg:col-span-2 space-y-4">
                <div className="flex items-center justify-end mb-2">
                  <PlotExportToolbar
                    renderer={polarRenderer}
                    plotConfig={polarConfig}
                    label="polar"
                  />
                </div>
                <PlotContainer
                  title="2D Polar Plot"
                  description="Polar coordinate plotting. Scroll to zoom in/out, drag to pan."
                >
                  <div className="w-full aspect-[4/3]">
                    <Plot2D
                      config={polarConfig}
                      enableInteractions={true}
                      onRendererReady={setPolarRenderer}
                    />
                  </div>
                </PlotContainer>

                {/* Polar analysis panel */}
                {polarAnalysisFunctions.length > 0 && (
                  <PolarAnalysisPanel functions={polarAnalysisFunctions} samples={1000} />
                )}
              </div>
            </m.div>

            <div className="bg-linear-to-br/oklab from-background/80 to-card/80 p-4 rounded-lg border border-border">
              <h3 className="font-semibold text-foreground mb-2">Example Code</h3>
              <pre className="text-xs bg-background/80 text-foreground/80 p-3 rounded overflow-x-auto border border-border">
                {`const config = {
  type: '2d-polar',
  functions: [
    { fn: (theta) => 2 + Math.sin(5 * theta) },
  ],
  thetaRange: { min: 0, max: 2 * Math.PI },
  rRange: { min: 0, max: 3.5 },
};`}
              </pre>
            </div>
          </TabsContent>

          {/* ----------------------------------------------------------------
              2D PARAMETRIC TAB
          ---------------------------------------------------------------- */}
          <TabsContent value="2d-parametric" className="space-y-6">
            <m.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1, duration: 0.4 }}
              className="grid grid-cols-1 lg:grid-cols-3 gap-6"
            >
              {/* Sidebar */}
              <div className="lg:col-span-1 space-y-4">
                {/* Preset chips card */}
                <div className="relative p-5 rounded-xl bg-linear-to-br/oklab from-background/60 via-card/50 to-background/60 backdrop-blur-md border border-border shadow-[0_8px_32px_0_oklch(0_0_0_/_0.37)]">
                  <div className="absolute inset-0 rounded-xl bg-linear-to-br/oklab from-green-500/5 to-teal-500/5 pointer-events-none" />
                  <div className="relative">
                    <PresetGroup label="Parametric Presets">
                      {PARAMETRIC_PRESETS.map((preset) => (
                        <PresetChip
                          key={preset.label}
                          label={preset.label}
                          onClick={() => handleParametricPreset(preset)}
                          accentGradient="hover:shadow-[0_0_0_1.5px_oklch(0.596_0.1274_163.23_/_0.6),0_0_14px_oklch(0.596_0.1274_163.23_/_0.2)]"
                          isActive={activeParametric === preset.label}
                        />
                      ))}
                    </PresetGroup>
                  </div>
                </div>

                {/* x(t) */}
                <div className="sticky top-24 space-y-4">
                  <div className="relative p-5 rounded-xl bg-linear-to-br/oklab from-background/60 via-card/50 to-background/60 backdrop-blur-md border border-border shadow-[0_8px_32px_0_oklch(0_0_0_/_0.37)]">
                    <div className="absolute inset-0 rounded-xl bg-linear-to-br/oklab from-green-500/5 to-teal-500/5 pointer-events-none" />
                    <div className="relative">
                      <h3 className="text-sm font-semibold text-green-800 dark:text-green-100 mb-3 flex items-center gap-2">
                        <span className="size-1.5 rounded-full bg-green-400 shadow-[0_0_8px_oklch(0.596_0.1274_163.23_/_0.6)]" />
                        x(t) Function
                      </h3>
                      <FunctionInput
                        functions={parametricFunctionsX}
                        onChange={(fns) => {
                          setParametricFunctionsX(fns);
                          setActiveParametric(null);
                        }}
                        plotType="2d-cartesian"
                        maxFunctions={1}
                      />
                    </div>
                  </div>

                  {/* y(t) */}
                  <div className="relative p-5 rounded-xl bg-linear-to-br/oklab from-background/60 via-card/50 to-background/60 backdrop-blur-md border border-border shadow-[0_8px_32px_0_oklch(0_0_0_/_0.37)]">
                    <div className="absolute inset-0 rounded-xl bg-linear-to-br/oklab from-teal-500/5 to-cyan-500/5 pointer-events-none" />
                    <div className="relative">
                      <h3 className="text-sm font-semibold text-teal-800 dark:text-teal-100 mb-3 flex items-center gap-2">
                        <span className="size-1.5 rounded-full bg-teal-400 shadow-[0_0_8px_oklch(0.7038_0.123_182.5_/_0.6)]" />
                        y(t) Function
                      </h3>
                      <FunctionInput
                        functions={parametricFunctionsY}
                        onChange={(fns) => {
                          setParametricFunctionsY(fns);
                          setActiveParametric(null);
                        }}
                        plotType="2d-cartesian"
                        maxFunctions={1}
                      />
                    </div>
                  </div>

                  {/* Variable sliders — shown only when free parameters are detected */}
                  <VariableSliders
                    expressions={[
                      ...parametricFunctionsX.map((fn) => fn.expression),
                      ...parametricFunctionsY.map((fn) => fn.expression),
                    ]}
                    onChange={setParametricSliderValues}
                  />
                </div>
              </div>

              {/* Plot + analysis */}
              <div className="lg:col-span-2 space-y-4">
                <div className="flex items-center justify-end mb-2">
                  <PlotExportToolbar
                    renderer={parametricRenderer}
                    plotConfig={parametricConfig}
                    viewport={parametricViewport}
                    label="parametric"
                  />
                </div>
                <PlotContainer
                  title="2D Parametric Curve"
                  description="Parametric equations with separate functions for x(t) and y(t). Use 't' as the variable."
                >
                  <div className="w-full aspect-[4/3]">
                    <Plot2D
                      config={parametricConfig}
                      enableInteractions={true}
                      onRendererReady={setParametricRenderer}
                      onViewportChange={setParametricViewport}
                    />
                  </div>
                </PlotContainer>

                {/* Analysis panel for x(t) and y(t) component functions */}
                {(parametricFunctionsX[0]?.isValid || parametricFunctionsY[0]?.isValid) &&
                  (() => {
                    const xFn = parametricFunctionsX[0];
                    const yFn = parametricFunctionsY[0];
                    const analysisFns: AnalysisFunction[] = [];
                    if (xFn?.isValid && xFn.expression.trim()) {
                      analysisFns.push({
                        fn: (t: number) => {
                          const r = evaluate(xFn.expression, {
                            variables: { t, ...parametricSliderValues },
                          });
                          return r.success ? Number(r.value) : NaN;
                        },
                        label: `x(t): ${xFn.label || xFn.expression}`,
                        color: xFn.color,
                      });
                    }
                    if (yFn?.isValid && yFn.expression.trim()) {
                      analysisFns.push({
                        fn: (t: number) => {
                          const r = evaluate(yFn.expression, {
                            variables: { t, ...parametricSliderValues },
                          });
                          return r.success ? Number(r.value) : NaN;
                        },
                        label: `y(t): ${yFn.label || yFn.expression}`,
                        color: yFn.color,
                      });
                    }
                    return analysisFns.length > 0 ? (
                      <PlotAnalysisPanel
                        functions={analysisFns}
                        viewport={{ xMin: 0, xMax: 2 * Math.PI, yMin: -4, yMax: 4 }}
                        samples={400}
                      />
                    ) : null;
                  })()}
              </div>
            </m.div>

            <div className="bg-linear-to-br/oklab from-background/80 to-card/80 p-4 rounded-lg border border-border">
              <h3 className="font-semibold text-foreground mb-2">Example Code</h3>
              <pre className="text-xs bg-background/80 text-foreground/80 p-3 rounded overflow-x-auto border border-border">
                {`const config = {
  type: '2d-parametric',
  functions: [{
    x: (t) => Math.cos(t) * (2 + Math.cos(5 * t)),
    y: (t) => Math.sin(t) * (2 + Math.cos(5 * t)),
  }],
  tRange: { min: 0, max: 2 * Math.PI },
};`}
              </pre>
            </div>
          </TabsContent>

          {/* ----------------------------------------------------------------
              2D RELATIONS TAB — implicit curves (F(x,y)=0) and shaded
              inequality regions, including systems of relations.
          ---------------------------------------------------------------- */}
          <TabsContent value="2d-relation" className="space-y-6">
            <m.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1, duration: 0.4 }}
              className="grid grid-cols-1 lg:grid-cols-3 gap-6"
            >
              {/* Sidebar */}
              <div className="lg:col-span-1">
                <div className="sticky top-24 space-y-4">
                  {/* Preset chips card */}
                  <div className="relative p-5 rounded-xl bg-linear-to-br/oklab from-background/60 via-card/50 to-background/60 backdrop-blur-md border border-border shadow-[0_8px_32px_0_oklch(0_0_0_/_0.37)]">
                    <div className="absolute inset-0 rounded-xl bg-linear-to-br/oklab from-amber-500/5 to-yellow-500/5 pointer-events-none" />
                    <div className="relative">
                      <PresetGroup label={t('relation.presetsLabel')}>
                        {RELATION_PRESETS.map((preset) => (
                          <PresetChip
                            key={preset.label}
                            label={preset.label}
                            onClick={() => handleRelationPreset(preset)}
                            accentGradient="hover:shadow-[0_0_0_1.5px_oklch(0.7686_0.1647_70.08_/_0.6),0_0_14px_oklch(0.7686_0.1647_70.08_/_0.2)]"
                            isActive={activeRelation === preset.label}
                          />
                        ))}
                      </PresetGroup>
                    </div>
                  </div>

                  {/* Relation input card */}
                  <div className="relative p-5 rounded-xl bg-linear-to-br/oklab from-background/60 via-card/50 to-background/60 backdrop-blur-md border border-border shadow-[0_8px_32px_0_oklch(0_0_0_/_0.37)]">
                    <div className="absolute inset-0 rounded-xl bg-linear-to-br/oklab from-amber-500/5 to-yellow-500/5 pointer-events-none" />
                    <div className="relative">
                      <RelationInput
                        relations={relationDefinitions}
                        onChange={(rels) => {
                          setRelationDefinitions(rels);
                          setActiveRelation(null);
                        }}
                        maxRelations={6}
                      />
                    </div>
                  </div>

                  {/* Variable sliders — shown only when free parameters are detected */}
                  <VariableSliders
                    expressions={relationDefinitions.map((rel) => rel.expression)}
                    onChange={setRelationSliderValues}
                  />
                </div>
              </div>

              {/* Plot area */}
              <div className="lg:col-span-2 space-y-4">
                <div className="flex items-center justify-end mb-2">
                  <PlotExportToolbar
                    renderer={relationRenderer}
                    plotConfig={relationConfig}
                    viewport={relationViewport}
                    label="relation"
                  />
                </div>
                <PlotContainer
                  title={t('relation.plotTitle')}
                  description={t('relation.plotDescription')}
                >
                  <div className="w-full aspect-[4/3]">
                    <Plot2D
                      config={relationConfig}
                      enableInteractions={true}
                      enableAnnotations={true}
                      onRendererReady={setRelationRenderer}
                      onViewportChange={setRelationViewport}
                    />
                  </div>
                </PlotContainer>
              </div>
            </m.div>

            <div className="bg-linear-to-br/oklab from-background/80 to-card/80 p-4 rounded-lg border border-border">
              <h3 className="font-semibold text-foreground mb-2">Example Code</h3>
              <pre className="text-xs bg-background/80 text-foreground/80 p-3 rounded overflow-x-auto border border-border">
                {`import { parseRelationSystem, compileRelationField } from '@nextcalc/math-engine';

const [circle] = parseRelationSystem('x^2 + y^2 = 25');
const config = {
  type: '2d-relation',
  relations: [
    { field: compileRelationField(circle), op: circle.op },
  ],
  viewport: { xMin: -10, xMax: 10, yMin: -10, yMax: 10 },
};

<Plot2D config={config} />`}
              </pre>
            </div>
          </TabsContent>

          {/* ----------------------------------------------------------------
              3D SURFACE TAB
          ---------------------------------------------------------------- */}
          <TabsContent value="3d-surface" className="space-y-4">
            <SurfaceEditor3D initialPreset="sinc" width={800} height={600} />

            <div className="relative group p-4 rounded-lg bg-linear-to-br/oklab from-background/80 to-card/80 border border-border shadow-[0_0_15px_oklch(0.7107_0.0351_256.79_/_0.15)] hover:shadow-[0_0_25px_oklch(0.7107_0.0351_256.79_/_0.25)] transition-all duration-300">
              <div className="absolute inset-0 rounded-lg bg-linear-to-br/oklab from-muted/5 to-muted/5 opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
              <p className="text-sm text-foreground/80 relative">
                <strong className="text-foreground">Features:</strong> 10 preset shapes (Sphere,
                Sinc, Ripple, Saddle, Egg Carton, Monkey Saddle, Peaks, Gaussian, Torus, Helix) +
                Custom equation editor.
              </p>
            </div>

            <div className="bg-linear-to-br/oklab from-background/80 to-card/80 p-4 rounded-lg border border-border">
              <h3 className="font-semibold text-foreground mb-2">Example Code</h3>
              <pre className="text-xs bg-background/80 text-foreground/80 p-3 rounded overflow-x-auto border border-border">
                {`import { SurfaceEditor3D } from '@/components/plots/SurfaceEditor3D';

<SurfaceEditor3D
  initialPreset="sinc"
  width={800}
  height={600}
/>`}
              </pre>
            </div>
          </TabsContent>

          {/* ----------------------------------------------------------------
              DATA & REGRESSION TAB
          ---------------------------------------------------------------- */}
          <TabsContent value="data-regression" className="space-y-6">
            <DataRegressionTab />
          </TabsContent>
        </Tabs>

        {/* Feature cards */}
        <m.div
          initial={{ opacity: 0, y: 40 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.4, duration: 0.5 }}
          className="mt-12 grid grid-cols-1 md:grid-cols-3 gap-6"
        >
          <m.div
            whileHover={{ y: -8, scale: 1.02 }}
            transition={{ type: 'spring', stiffness: 300, damping: 20 }}
            className="group relative p-6 rounded-xl overflow-hidden bg-linear-to-br/oklab from-blue-100/60 dark:from-blue-950/40 to-blue-100/60 dark:to-blue-900/40 border border-blue-500/40 hover:border-blue-400/70 shadow-[0_0_20px_oklch(0.6231_0.188_259.81_/_0.2)] hover:shadow-[0_0_35px_oklch(0.6231_0.188_259.81_/_0.4)] transition-all duration-300"
          >
            <div className="absolute inset-0 bg-linear-to-br/oklab from-blue-500/5 to-blue-600/5 opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
            <div className="relative">
              <div className="flex items-center gap-3 mb-3">
                <div className="p-2 rounded-lg bg-blue-500/20 border border-blue-500/40">
                  <Zap className="size-5 text-blue-800 dark:text-blue-300" />
                </div>
                <h3 className="font-semibold text-blue-800 dark:text-blue-300">Performance</h3>
              </div>
              <ul className="text-sm text-blue-800 dark:text-blue-200/80 space-y-2">
                {[
                  '60fps for 10k+ points (2D)',
                  'Sub-50ms initialization',
                  'Low memory footprint',
                  'GPU-accelerated rendering',
                ].map((t) => (
                  <li key={t} className="flex items-center gap-2">
                    <span className="size-1 rounded-full bg-blue-400" />
                    {t}
                  </li>
                ))}
              </ul>
            </div>
          </m.div>

          <m.div
            whileHover={{ y: -8, scale: 1.02 }}
            transition={{ type: 'spring', stiffness: 300, damping: 20 }}
            className="group relative p-6 rounded-xl overflow-hidden bg-linear-to-br/oklab from-emerald-100/60 dark:from-emerald-950/40 to-emerald-100/60 dark:to-emerald-900/40 border border-emerald-500/40 hover:border-emerald-400/70 shadow-[0_0_20px_oklch(0.6959_0.1491_162.48_/_0.2)] hover:shadow-[0_0_35px_oklch(0.6959_0.1491_162.48_/_0.4)] transition-all duration-300"
          >
            <div className="absolute inset-0 bg-linear-to-br/oklab from-emerald-500/5 to-emerald-600/5 opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
            <div className="relative">
              <div className="flex items-center gap-3 mb-3">
                <div className="p-2 rounded-lg bg-emerald-500/20 border border-emerald-500/40">
                  <Activity className="size-5 text-emerald-800 dark:text-emerald-300" />
                </div>
                <h3 className="font-semibold text-emerald-800 dark:text-emerald-300">Features</h3>
              </div>
              <ul className="text-sm text-emerald-800 dark:text-emerald-200/80 space-y-2">
                {[
                  'Adaptive sampling',
                  'Interactive controls',
                  'Export to PNG/SVG/CSV',
                  'Touch support',
                ].map((t) => (
                  <li key={t} className="flex items-center gap-2">
                    <span className="size-1 rounded-full bg-emerald-400" />
                    {t}
                  </li>
                ))}
              </ul>
            </div>
          </m.div>

          <m.div
            whileHover={{ y: -8, scale: 1.02 }}
            transition={{ type: 'spring', stiffness: 300, damping: 20 }}
            className="group relative p-6 rounded-xl overflow-hidden bg-linear-to-br/oklab from-purple-100/60 dark:from-purple-950/40 to-purple-100/60 dark:to-purple-900/40 border border-purple-500/40 hover:border-purple-400/70 shadow-[0_0_20px_oklch(0.6268_0.2325_303.9_/_0.2)] hover:shadow-[0_0_35px_oklch(0.6268_0.2325_303.9_/_0.4)] transition-all duration-300"
          >
            <div className="absolute inset-0 bg-linear-to-br/oklab from-purple-500/5 to-purple-600/5 opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
            <div className="relative">
              <div className="flex items-center gap-3 mb-3">
                <div className="p-2 rounded-lg bg-purple-500/20 border border-purple-500/40">
                  <Layers className="size-5 text-purple-800 dark:text-purple-300" />
                </div>
                <h3 className="font-semibold text-purple-800 dark:text-purple-300">Coordinates</h3>
              </div>
              <ul className="text-sm text-purple-800 dark:text-purple-200/80 space-y-2">
                {[
                  'Cartesian (x, y)',
                  'Polar (r, θ)',
                  'Parametric (x(t), y(t))',
                  '3D Surface (x, y, z)',
                ].map((t) => (
                  <li key={t} className="flex items-center gap-2">
                    <span className="size-1 rounded-full bg-purple-400" />
                    {t}
                  </li>
                ))}
              </ul>
            </div>
          </m.div>
        </m.div>
      </div>
    </div>
  );
}

'use client';

/**
 * React component for 2D mathematical plots
 * Supports Cartesian, polar, and parametric coordinates
 * Config changes are coalesced into one render per animation frame.
 * One live viewport (a ref mirrored into state for the overlays) is the single
 * source of truth for the curve, the axis labels and the interaction controller;
 * it resets only when the seed `config.viewport` changes by value.
 * Polar plots support wheel zoom through rRange scaling.
 * Annotations (text labels and arrows) render as an HTML overlay with a toolbar.
 * Colours come from the Ink & Light tokens (usePlotTheme): a config with no theme is drawn in the
 * token theme and redrawn when the scheme flips; each series gets its index's dash.
 * The renderer owns the canvas backing store: the component sizes the CSS box
 * and passes CSS pixels plus the device pixel ratio to `renderer.resize`.
 * When a backend spends the canvas (takes its context, then fails), the
 * fallback backend draws into a sibling canvas the component inserts after
 * the React-owned one; `canvasRef` always points at the canvas being drawn.
 * @module components/plots/Plot2D
 */

import { LINE_WIDTHS, type PlotThemeSpec, polarViewport, seriesDash } from '@nextcalc/plot-engine';
import { Plot2DController } from '@nextcalc/plot-engine/controls';
import { createAndInitBest2DRenderer } from '@nextcalc/plot-engine/renderers';
import type {
  ControlEvent,
  IRenderer,
  Plot2DPolarConfig,
  PlotConfig,
  PlotStyle,
} from '@nextcalc/plot-engine/types';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useEffectEvent, useId, useRef, useState } from 'react';
import { usePlotTheme } from '@/lib/plot/plot-theme';
import { type Annotation, Annotations, type Viewport } from './Annotations';
import { type AnnotationMode, AnnotationToolbar } from './AnnotationToolbar';
import { AxisLabels } from './AxisLabels';
import { isEditableTarget } from './is-editable-target';
import { PolarAxisLabels } from './PolarAxisLabels';

/** The line a series draws: its own, else the token colour of its index; always a dash (spec 5.6). */
function seriesStyle(
  style: Partial<PlotStyle> | undefined,
  index: number,
  theme: PlotThemeSpec | null,
): Partial<PlotStyle> | undefined {
  const line = style?.line;
  if (line !== undefined) {
    return line.dash === undefined
      ? { ...style, line: { ...line, dash: seriesDash(index) } }
      : style;
  }
  if (theme === null) return style;
  const color = theme.series[index % theme.series.length];
  if (color === undefined) return style;
  return { ...style, line: { width: LINE_WIDTHS.curve, color, dash: seriesDash(index) } };
}

function withSeriesStyle<F extends { readonly style?: Partial<PlotStyle> }>(
  fn: F,
  index: number,
  theme: PlotThemeSpec | null,
): F {
  const style = seriesStyle(fn.style, index, theme);
  return style === undefined || style === fn.style ? fn : { ...fn, style };
}

/** The config the renderer draws: the token theme unless the caller chose one, and series dashes. */
function withPlotTheme(cfg: PlotConfig, theme: PlotThemeSpec | null): PlotConfig {
  const themed = cfg.theme === undefined && theme !== null ? { ...cfg, theme } : cfg;
  switch (themed.type) {
    case '2d-cartesian':
      return { ...themed, functions: themed.functions.map((f, i) => withSeriesStyle(f, i, theme)) };
    case '2d-polar':
      return { ...themed, functions: themed.functions.map((f, i) => withSeriesStyle(f, i, theme)) };
    case '2d-parametric':
      return { ...themed, functions: themed.functions.map((f, i) => withSeriesStyle(f, i, theme)) };
    default:
      return themed;
  }
}

export interface Plot2DProps {
  config: PlotConfig;
  width?: number;
  height?: number;
  className?: string;
  enableInteractions?: boolean;
  onViewportChange?: (viewport: { xMin: number; xMax: number; yMin: number; yMax: number }) => void;
  /**
   * Called with the renderer instance once it has initialized, and with null
   * when the cleanup (an unmount or an Activity hide) disposes it, so the
   * parent never holds a disposed renderer; the renderer built on show arrives
   * through a later call. PNG export goes through it
   * (`IRenderer.drawFrameInto`), never the canvas.
   */
  onRendererReady?: (renderer: IRenderer | null) => void;
  /** When true, renders the annotation toolbar and overlay. Defaults to false. */
  enableAnnotations?: boolean;
  /**
   * When true the canvas fills its parent exactly: no minimum height on the
   * wrapper and no minimum canvas size. Use when an overlay positioned over the
   * plot must share the canvas's pixel size (e.g. the draggable data points).
   * Defaults to false, which keeps a 400 px minimum height and a 320x240 canvas.
   */
  fillParent?: boolean;
}

/**
 * 2D Plot component with WebGL rendering
 */
export function Plot2D({
  config,
  width = 800,
  height = 600,
  className = '',
  enableInteractions = true,
  onViewportChange,
  onRendererReady,
  enableAnnotations = false,
  fillParent = false,
}: Plot2DProps) {
  const t = useTranslations('plots');
  // The React-owned <canvas> element.
  const elementRef = useRef<HTMLCanvasElement>(null);
  // The canvas the renderer draws into: the element, or the fallback canvas
  // inserted after it when a backend spent the element.
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<IRenderer | null>(null);
  const controllerRef = useRef<Plot2DController | null>(null);

  // Effect Event: the initialization effect and its cleanup call the latest
  // callback without needing to re-run when the callback identity changes.
  const emitRendererReady = useEffectEvent((renderer: IRenderer | null) => {
    onRendererReady?.(renderer);
  });

  // Keep a stable ref to onViewportChange so the controller effect does not
  // have to restart every time the parent re-renders.
  const onViewportChangeRef = useRef(onViewportChange);
  onViewportChangeRef.current = onViewportChange;

  const [isReady, setIsReady] = useState(false);
  // Counts the renderers built. An Activity hide disposes the renderer and the show builds a new one
  // while isReady stays true, so the effects that size, draw or listen on the live canvas re-run on
  // this count; the 'Initializing' overlay does not come back on a return.
  const [rendererEpoch, setRendererEpoch] = useState(0);
  // `detail` is the thrown Error's message; null when the thrown value was not
  // an Error, in which case the phase picks a translated fallback.
  const [error, setError] = useState<{ phase: 'init' | 'render'; detail: string | null } | null>(
    null,
  );
  const [canvasSize, setCanvasSize] = useState({ width, height });
  // The device pixel ratio the canvas is drawn at; the effect below follows it.
  const [dpr, setDpr] = useState(() =>
    typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1,
  );
  // The (CSS width, CSS height, dpr) last passed to renderer.resize().
  const appliedSizeRef = useRef<{ width: number; height: number; dpr: number } | null>(null);

  // --- Annotation system state ---
  const annotationIdCounter = useRef(0);
  const instanceId = useId();
  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const [annotationMode, setAnnotationMode] = useState<AnnotationMode>('idle');
  const [selectedAnnotationId, setSelectedAnnotationId] = useState<string | null>(null);
  // For arrow placement: stores the tail point (math-space) after first click.
  const arrowTailRef = useRef<{ x: number; y: number } | null>(null);

  // --- Fix 2: live viewport state drives AxisLabels so ticks update on zoom/pan ---
  const isViewportConfig =
    config.type === '2d-cartesian' ||
    config.type === '2d-parametric' ||
    config.type === '2d-relation';

  const initialCartesianViewport = isViewportConfig
    ? config.viewport
    : { xMin: -10, xMax: 10, yMin: -10, yMax: 10 };

  const [liveViewport, setLiveViewport] = useState(initialCartesianViewport);
  // The live viewport is the single source of truth: pan/zoom write it, every
  // render path reads it, and the state above only mirrors it for the overlays.
  const liveViewportRef = useRef(initialCartesianViewport);

  // --- Live polar rRange so zoom works on polar plots ---
  const initialRRange =
    config.type === '2d-polar'
      ? ((config as Plot2DPolarConfig).rRange ?? { min: 0, max: 5 })
      : { min: 0, max: 5 };

  const [liveRRange, setLiveRRange] = useState(initialRRange);
  const liveRRangeRef = useRef(initialRRange);

  const configRef = useRef(config);
  configRef.current = config;
  const plotTheme = usePlotTheme();
  const plotThemeRef = useRef(plotTheme);
  plotThemeRef.current = plotTheme;

  // The seed is the viewport / rRange the config carries. Live state resets
  // only when the seed changes by value, so a rebuilt `config` (slider moves,
  // function edits) keeps the user's pan and zoom.
  const seedRef = useRef<{
    viewport: Viewport | null;
    rRange: { min: number; max: number } | null;
  }>({
    viewport: isViewportConfig ? config.viewport : null,
    rRange: config.type === '2d-polar' ? config.rRange : null,
  });
  // The seed the first controller was built with: R resets to it. A ref, so it is
  // kept across an Activity hide while the seed above follows a parent that feeds
  // each pan back into config.viewport.
  const resetViewportRef = useRef<Viewport | null>(null);

  useEffect(() => {
    const seed = seedRef.current;
    if (config.type === '2d-polar') {
      const next = config.rRange ?? { min: 0, max: 5 };
      if (seed.rRange?.min !== next.min || seed.rRange?.max !== next.max) {
        seed.rRange = next;
        liveRRangeRef.current = next;
        setLiveRRange(next);
      }
      return;
    }
    if (
      config.type !== '2d-cartesian' &&
      config.type !== '2d-parametric' &&
      config.type !== '2d-relation'
    ) {
      return;
    }
    const next = config.viewport;
    const prev = seed.viewport;
    if (
      prev &&
      prev.xMin === next.xMin &&
      prev.xMax === next.xMax &&
      prev.yMin === next.yMin &&
      prev.yMax === next.yMax
    ) {
      return;
    }
    seed.viewport = next;
    liveViewportRef.current = next;
    setLiveViewport(next);
    // Resync the controller so the next drag continues from the new seed.
    const controller = controllerRef.current;
    if (controller) {
      const current = controller.getViewport();
      if (
        current.xMin !== next.xMin ||
        current.xMax !== next.xMax ||
        current.yMin !== next.yMin ||
        current.yMax !== next.yMax
      ) {
        controller.setViewport(next);
      }
    }
  }, [config]);

  // Initialize the best available renderer (WebGPU -> WebGL2 -> Canvas2D).
  // createAndInitBest2DRenderer falls through to the next backend when
  // initialize() itself fails, so the component works on any browser. A
  // backend that took the canvas context before failing spends the canvas:
  // the next backend gets a clone inserted after it, and the spent one is
  // hidden. React keeps owning its element (it must still be there for React
  // to remove on unmount), so cleanup (on unmount and on an Activity hide)
  // removes the clones and unhides it. The cleanup that disposes a renderer
  // hands the parent null, so its export controls wait for the next one.
  useEffect(() => {
    const canvas = elementRef.current;
    if (!canvas) return;
    canvasRef.current = canvas;

    let cancelled = false;
    const spentCanvases: HTMLCanvasElement[] = [];
    const fallbackCanvases: HTMLCanvasElement[] = [];

    const createFallbackCanvas = (spent: HTMLCanvasElement): HTMLCanvasElement => {
      const fresh = spent.cloneNode(false);
      if (!(fresh instanceof HTMLCanvasElement)) {
        throw new Error('Plot2D: cloning the spent canvas did not yield a canvas');
      }
      spent.after(fresh);
      spent.hidden = true;
      spentCanvases.push(spent);
      fallbackCanvases.push(fresh);
      return fresh;
    };

    const restoreElement = () => {
      for (const fresh of fallbackCanvases) fresh.remove();
      for (const spent of spentCanvases) spent.hidden = false;
      fallbackCanvases.length = 0;
      spentCanvases.length = 0;
      canvasRef.current = canvas;
    };

    const initRenderer = async () => {
      try {
        const renderer = await createAndInitBest2DRenderer(canvas, { createFallbackCanvas });
        if (cancelled) {
          renderer.dispose();
          restoreElement();
          return;
        }

        rendererRef.current = renderer;
        // Sizing, the pointer controller and annotations use the live canvas.
        canvasRef.current = renderer.canvas;
        setRendererEpoch((n) => n + 1);
        setIsReady(true);
        setError(null);
        emitRendererReady(renderer);
      } catch (err) {
        if (cancelled) return;
        setError({ phase: 'init', detail: err instanceof Error ? err.message : null });
        console.error('Renderer initialization error:', err);
      }
    };

    initRenderer();

    return () => {
      cancelled = true;
      if (rendererRef.current) {
        rendererRef.current.dispose();
        rendererRef.current = null;
        emitRendererReady(null);
      }
      appliedSizeRef.current = null;
      restoreElement();
    };
  }, []);

  // The config to draw: the latest config with the live viewport / rRange.
  const buildRenderConfig = useCallback((): PlotConfig => {
    const cfg = withPlotTheme(configRef.current, plotThemeRef.current);
    if (cfg.type === '2d-polar') return { ...cfg, rRange: liveRRangeRef.current };
    if (cfg.type === '2d-cartesian' || cfg.type === '2d-parametric' || cfg.type === '2d-relation') {
      return { ...cfg, viewport: liveViewportRef.current };
    }
    return cfg;
  }, []);

  // Render immediately (interaction paths).
  const renderNow = useCallback(() => {
    const renderer = rendererRef.current;
    if (!renderer) return;
    const cfg = buildRenderConfig();
    renderer.render(cfg);
  }, [buildRenderConfig]);

  // Render at most once per animation frame (config changes, resizes): bursts
  // such as a playing slider coalesce into the newest state instead of
  // starving behind a debounce.
  const frameRef = useRef<number | null>(null);
  const scheduleRender = useCallback(() => {
    if (frameRef.current !== null) return;
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = null;
      try {
        renderNow();
      } catch (err) {
        setError({ phase: 'render', detail: err instanceof Error ? err.message : null });
        console.error('Render error:', err);
      }
    });
  }, [renderNow]);

  useEffect(
    () => () => {
      if (frameRef.current !== null) {
        cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
      }
    },
    [],
  );

  // --- Polar wheel zoom ---
  // A wheel listener on the canvas scales rRange and re-renders.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `rendererEpoch` is a trigger; each renderer built (again on an Activity show) rebinds the listener to the live canvas, read through canvasRef.
  useEffect(() => {
    if (!isReady || !enableInteractions || config.type !== '2d-polar') return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const handlePolarWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY > 0 ? 1.15 : 0.87;
      const current = liveRRangeRef.current;
      const newMax = Math.max(0.5, current.max * factor);
      const newRRange = { min: current.min, max: newMax };
      liveRRangeRef.current = newRRange;
      setLiveRRange(newRRange);
      renderNow();
    };

    canvas.addEventListener('wheel', handlePolarWheel, { passive: false });
    return () => {
      canvas.removeEventListener('wheel', handlePolarWheel);
    };
  }, [isReady, rendererEpoch, enableInteractions, config.type, renderNow]);

  // --- Annotation click handler ---
  // Converts a canvas click to math-space coordinates and creates the
  // appropriate annotation or advances the arrow-placement state machine.
  // The listener reads the live viewport ref so it is not recreated every frame.

  const annotationModeRef = useRef(annotationMode);
  annotationModeRef.current = annotationMode;
  // The overlay's polar frame (assigned below, once per render).
  const annotationViewportRef = useRef<Viewport>(initialCartesianViewport);

  const handleCanvasAnnotationClick = useCallback(
    (e: MouseEvent) => {
      const currentMode = annotationModeRef.current;
      if (currentMode === 'idle') return;
      if (e.button !== 0) return; // left-click only

      const canvas = canvasRef.current;
      if (!canvas) return;

      const rect = canvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      // The frame the overlay draws in, so a placed annotation lands under the
      // cursor: the live viewport, or the polar frame for polar plots.
      const vp =
        configRef.current.type === '2d-polar'
          ? annotationViewportRef.current
          : liveViewportRef.current;

      // Convert pixel -> math-space (Y is inverted).
      const mx = vp.xMin + (px / rect.width) * (vp.xMax - vp.xMin);
      const my = vp.yMax - (py / rect.height) * (vp.yMax - vp.yMin);

      if (currentMode === 'placing-label') {
        const newId = `${instanceId}-ann-${++annotationIdCounter.current}`;
        const defaultText = `(${mx.toFixed(2)}, ${my.toFixed(2)})`;
        const labelColour = plotThemeRef.current?.series[0];
        const newAnnotation: Annotation = {
          kind: 'text',
          id: newId,
          x: mx,
          y: my,
          text: defaultText,
          ...(labelColour === undefined ? {} : { color: labelColour }),
        };
        setAnnotations((prev) => [...prev, newAnnotation]);
        setSelectedAnnotationId(newId);
        setAnnotationMode('idle');
        return;
      }

      if (currentMode === 'placing-arrow-tail') {
        // Store the tail and wait for the head click.
        arrowTailRef.current = { x: mx, y: my };
        setAnnotationMode('placing-arrow-head');
        return;
      }

      if (currentMode === 'placing-arrow-head') {
        const tail = arrowTailRef.current;
        if (!tail) {
          setAnnotationMode('idle');
          return;
        }
        const newId = `${instanceId}-ann-${++annotationIdCounter.current}`;
        const arrowColour = plotThemeRef.current?.series[1];
        const newAnnotation: Annotation = {
          kind: 'arrow',
          id: newId,
          x1: tail.x,
          y1: tail.y,
          x2: mx,
          y2: my,
          ...(arrowColour === undefined ? {} : { color: arrowColour }),
        };
        setAnnotations((prev) => [...prev, newAnnotation]);
        setSelectedAnnotationId(newId);
        arrowTailRef.current = null;
        setAnnotationMode('idle');
        return;
      }
    },
    [instanceId],
  );

  // Attach / detach the annotation click listener on the canvas.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `rendererEpoch` is a trigger; each renderer built (again on an Activity show) rebinds the listener to the live canvas, read through canvasRef.
  useEffect(() => {
    if (!isReady || !enableAnnotations) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    canvas.addEventListener('click', handleCanvasAnnotationClick);
    return () => {
      canvas.removeEventListener('click', handleCanvasAnnotationClick);
    };
  }, [isReady, rendererEpoch, enableAnnotations, handleCanvasAnnotationClick]);

  // Delete the selected annotation when the Delete / Backspace key is pressed
  // and focus is not in an input, textarea, select or contenteditable element.
  useEffect(() => {
    if (!enableAnnotations) return;
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (!selectedAnnotationId) return;
      if (isEditableTarget(e.target)) return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        setAnnotations((prev) => prev.filter((a) => a.id !== selectedAnnotationId));
        setSelectedAnnotationId(null);
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [enableAnnotations, selectedAnnotationId]);

  // Annotation management callbacks
  const handleDeleteAnnotation = useCallback((id: string) => {
    setAnnotations((prev) => prev.filter((a) => a.id !== id));
    setSelectedAnnotationId((prev) => (prev === id ? null : prev));
  }, []);

  const handleClearAllAnnotations = useCallback(() => {
    setAnnotations([]);
    setSelectedAnnotationId(null);
    setAnnotationMode('idle');
  }, []);

  // Initialize Cartesian/Parametric interaction controller
  // biome-ignore lint/correctness/useExhaustiveDependencies: `rendererEpoch` is a trigger; each renderer built (again on an Activity show) rebinds the controller to the live canvas, read through canvasRef.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !isReady || !enableInteractions) return;
    // Polar mode uses its own wheel handler above; no controller needed
    if (config.type === '2d-polar') return;

    // R resets to the view the plot opened with, not to the pose kept across an Activity
    // hide; the kept pose is restored before any listener is attached.
    resetViewportRef.current ??= seedRef.current.viewport ?? liveViewportRef.current;
    const controller = new Plot2DController(canvas, resetViewportRef.current);
    controller.setViewport(liveViewportRef.current);
    controller.enable();

    // Listen for viewport changes from pan/zoom/reset
    const handleViewportChange = (event: ControlEvent) => {
      const { viewport: newVp } = event.data as {
        viewport: { xMin: number; xMax: number; yMin: number; yMax: number };
      };

      // Update the live viewport so AxisLabels re-render and every later
      // render path draws the panned view.
      liveViewportRef.current = newVp;
      setLiveViewport(newVp);

      onViewportChangeRef.current?.(newVp);
      renderNow();
    };

    controller.addEventListener('pan', handleViewportChange);
    controller.addEventListener('zoom', handleViewportChange);
    controller.addEventListener('reset', handleViewportChange);

    controllerRef.current = controller;

    return () => {
      controller.disable();
      controllerRef.current = null;
    };
    // The controller is created once per isReady/rendererEpoch/enableInteractions/type
    // change (every Activity show included); it resets to the view the plot opened with
    // and starts from, and writes to, the live viewport ref.
  }, [isReady, rendererEpoch, enableInteractions, config.type, renderNow]);

  // Render when a renderer becomes ready (the first, or one built on an Activity show) or the config changes.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `rendererEpoch`, `config` and `plotTheme` are the triggers; the frame callback reads the latest renderer, config and theme through rendererRef, configRef and plotThemeRef.
  useEffect(() => {
    if (!isReady) return;
    scheduleRender();
  }, [isReady, rendererEpoch, config, plotTheme, scheduleRender]);

  // Track the container size with a ResizeObserver.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width: containerWidth, height: containerHeight } = entry.contentRect;

        // Floor the canvas size unless the parent controls the layout.
        const newWidth = fillParent ? containerWidth : Math.max(containerWidth, 320);
        const newHeight = fillParent ? containerHeight : Math.max(containerHeight, 240);

        setCanvasSize({ width: newWidth, height: newHeight });
      }
    });

    resizeObserver.observe(container);

    return () => {
      resizeObserver.disconnect();
    };
  }, [fillParent]);

  // Follow the device pixel ratio (browser zoom, a window dragged to another
  // monitor): a `(resolution: <n>dppx)` query changes exactly when the ratio
  // leaves n, so it is re-armed at the new ratio after every change, and the
  // listener of the old query is removed first.
  useEffect(() => {
    let media: MediaQueryList | null = null;
    const arm = (ratio: number) => {
      media?.removeEventListener('change', onChange);
      media = window.matchMedia(`(resolution: ${ratio}dppx)`);
      media.addEventListener('change', onChange);
    };
    function onChange() {
      const next = window.devicePixelRatio || 1;
      setDpr(next);
      arm(next);
    }
    // An Activity show re-runs this setup: take up a ratio that changed while the listener was gone.
    const now = window.devicePixelRatio || 1;
    setDpr(now);
    arm(now);
    return () => media?.removeEventListener('change', onChange);
  }, []);

  // Size the canvas's CSS box and hand the renderer CSS pixels plus the device
  // pixel ratio whenever one of them changes, then render; the renderer sets
  // the backing store. Config changes are handled by the effect above. A renderer
  // built on an Activity show is sized here too: the hide cleared appliedSizeRef.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `rendererEpoch` is a trigger; each renderer built (again on an Activity show) is sized and drawn here, read through rendererRef and canvasRef.
  useEffect(() => {
    const canvas = canvasRef.current;
    const renderer = rendererRef.current;
    if (!canvas || !renderer || !isReady) return;
    if (canvasSize.width <= 0 || canvasSize.height <= 0) return;

    const last = appliedSizeRef.current;
    if (
      last &&
      last.width === canvasSize.width &&
      last.height === canvasSize.height &&
      last.dpr === dpr
    ) {
      return;
    }
    appliedSizeRef.current = { width: canvasSize.width, height: canvasSize.height, dpr };

    canvas.style.width = `${canvasSize.width}px`;
    canvas.style.height = `${canvasSize.height}px`;
    renderer.resize(canvasSize.width, canvasSize.height, dpr);
    scheduleRender();
  }, [canvasSize.width, canvasSize.height, dpr, isReady, rendererEpoch, scheduleRender]);

  // Derive the canvas cursor style based on annotation mode.
  const canvasCursor =
    annotationMode === 'placing-label'
      ? 'crosshair'
      : annotationMode === 'placing-arrow-tail' || annotationMode === 'placing-arrow-head'
        ? 'cell'
        : undefined;

  // React styles only its own element; a fallback canvas takes the cursor here.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `rendererEpoch` is a trigger; a renderer built again on an Activity show may draw into a new fallback canvas, read through canvasRef.
  useEffect(() => {
    const live = canvasRef.current;
    if (!isReady || !live || live === elementRef.current) return;
    live.style.cursor = canvasCursor ?? '';
  }, [isReady, rendererEpoch, canvasCursor]);

  // The annotation overlay needs the live Cartesian/Parametric viewport.
  // For polar plots annotations use the frame the renderers draw: the ±rMax
  // square around the centre, widened along the longer canvas side.
  const polarCenter = config.type === '2d-polar' ? config.center : undefined;
  const annotationViewport: Viewport = isViewportConfig
    ? liveViewport
    : polarViewport(
        polarCenter?.x ?? 0,
        polarCenter?.y ?? 0,
        liveRRange.max,
        canvasSize.width,
        canvasSize.height,
      );
  annotationViewportRef.current = annotationViewport;

  return (
    <div
      ref={containerRef}
      className={`relative size-full ${fillParent ? '' : 'min-h-[400px]'} ${className}`}
    >
      {/* ------------------------------------------------------------------ */}
      {/* Annotation toolbar — rendered above the canvas, inside the wrapper  */}
      {/* ------------------------------------------------------------------ */}
      {enableAnnotations && isReady && !error && (
        <div className="absolute top-2 left-2 right-2 z-30 pointer-events-none">
          <div className="pointer-events-auto">
            <div
              className="
              px-3 py-2 rounded-xl
              bg-background
              border border-border
            "
            >
              <AnnotationToolbar
                mode={annotationMode}
                onModeChange={setAnnotationMode}
                onClearAll={handleClearAllAnnotations}
                annotationCount={annotations.length}
              />
            </div>
          </div>
        </div>
      )}

      <canvas
        ref={elementRef}
        className="absolute inset-0 size-full border border-border rounded-lg"
        style={{
          width: '100%',
          height: '100%',
          ...(canvasCursor ? { cursor: canvasCursor } : {}),
        }}
        aria-label={
          (config.type === '2d-cartesian' || config.type === '2d-relation') && config.title
            ? config.title
            : t('plot2d.canvasLabel')
        }
        role="img"
      />

      {/* Axis labels overlay - Cartesian/Parametric/Relation */}
      {/* liveViewport (not config.viewport) so labels follow pan/zoom */}
      {isReady && !error && isViewportConfig && (
        <AxisLabels
          viewport={liveViewport}
          width={canvasSize.width}
          height={canvasSize.height}
          {...(config.type === '2d-cartesian' && {
            xAxisConfig: config.xAxis,
            yAxisConfig: config.yAxis,
          })}
          {...(config.type === '2d-relation' && config.xAxis && config.yAxis
            ? { xAxisConfig: config.xAxis, yAxisConfig: config.yAxis }
            : {})}
        />
      )}

      {/* Polar axis labels overlay */}
      {/* liveRRange so labels follow zoom */}
      {isReady && !error && config.type === '2d-polar' && (
        <PolarAxisLabels
          rRange={liveRRange}
          width={canvasSize.width}
          height={canvasSize.height}
          showDegrees={false}
        />
      )}

      {/* ------------------------------------------------------------------ */}
      {/* Annotation overlay                                                   */}
      {/* ------------------------------------------------------------------ */}
      {enableAnnotations && isReady && !error && annotations.length > 0 && (
        <Annotations
          annotations={annotations}
          viewport={annotationViewport}
          width={canvasSize.width}
          height={canvasSize.height}
          selectedId={selectedAnnotationId}
          onSelect={setSelectedAnnotationId}
          onDelete={handleDeleteAnnotation}
        />
      )}

      {error && (
        <div className="absolute inset-0 flex items-center justify-center bg-background rounded-lg border border-foreground">
          <div className="text-center p-4">
            <p className="font-semibold text-destructive">{t('plot2d.errorTitle')}</p>
            <p className="text-sm mt-2 text-destructive">
              {error.detail ??
                (error.phase === 'init' ? t('plot2d.initFailed') : t('plot2d.renderFailed'))}
            </p>
          </div>
        </div>
      )}

      {!isReady && !error && (
        <div className="absolute inset-0 flex items-center justify-center bg-background/90 rounded-lg border border-border">
          <div className="text-center">
            <p className="text-sm text-foreground/80">{t('plot2d.initializing')}</p>
          </div>
        </div>
      )}

      {enableInteractions && isReady && (
        <div className="absolute bottom-2 left-2 p-2 rounded text-xs text-foreground/80 border border-border bg-background">
          {config.type === '2d-polar' ? t('canvasHint.polar') : t('canvasHint.cartesian')}
        </div>
      )}
    </div>
  );
}

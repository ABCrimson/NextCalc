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
 * @module components/plots/Plot2D
 */

import { Plot2DController } from '@nextcalc/plot-engine/controls';
import { createAndInitBest2DRenderer } from '@nextcalc/plot-engine/renderers';
import type {
  ControlEvent,
  IRenderer,
  Plot2DPolarConfig,
  PlotConfig,
} from '@nextcalc/plot-engine/types';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useEffectEvent, useId, useRef, useState } from 'react';
import { type Annotation, Annotations, type Viewport } from './Annotations';
import { type AnnotationMode, AnnotationToolbar } from './AnnotationToolbar';
import { AxisLabels } from './AxisLabels';
import { isEditableTarget } from './is-editable-target';
import { PolarAxisLabels } from './PolarAxisLabels';

export interface Plot2DProps {
  config: PlotConfig;
  width?: number;
  height?: number;
  className?: string;
  enableInteractions?: boolean;
  onViewportChange?: (viewport: { xMin: number; xMax: number; yMin: number; yMax: number }) => void;
  /** Callback fired when the canvas element is ready. Use this to access the canvas for export. */
  onCanvasReady?: (canvas: HTMLCanvasElement) => void;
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
  onCanvasReady,
  enableAnnotations = false,
  fillParent = false,
}: Plot2DProps) {
  const t = useTranslations('plots');
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<IRenderer | null>(null);
  const controllerRef = useRef<Plot2DController | null>(null);

  // Effect Event: the initialization effect calls the latest callback
  // without needing to re-run when the callback identity changes.
  const emitCanvasReady = useEffectEvent((canvas: HTMLCanvasElement) => {
    onCanvasReady?.(canvas);
  });

  // Keep a stable ref to onViewportChange so the controller effect does not
  // have to restart every time the parent re-renders.
  const onViewportChangeRef = useRef(onViewportChange);
  onViewportChangeRef.current = onViewportChange;

  const [isReady, setIsReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [canvasSize, setCanvasSize] = useState({ width, height });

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
  // initialize() itself fails, so the component works on any browser.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let cancelled = false;

    const initRenderer = async () => {
      try {
        const renderer = await createAndInitBest2DRenderer(canvas);
        if (cancelled) {
          renderer.dispose();
          return;
        }

        rendererRef.current = renderer;
        setIsReady(true);
        setError(null);
        emitCanvasReady(canvas);
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Failed to initialize renderer');
        console.error('Renderer initialization error:', err);
      }
    };

    initRenderer();

    return () => {
      cancelled = true;
      if (rendererRef.current) {
        rendererRef.current.dispose();
        rendererRef.current = null;
      }
    };
  }, []);

  // The config to draw: the latest config with the live viewport / rRange.
  const buildRenderConfig = useCallback((): PlotConfig => {
    const cfg = configRef.current;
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
        setError(err instanceof Error ? err.message : 'Failed to render plot');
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
  }, [isReady, enableInteractions, config.type, renderNow]);

  // --- Annotation click handler ---
  // Converts a canvas click to math-space coordinates and creates the
  // appropriate annotation or advances the arrow-placement state machine.
  // The listener reads the live viewport ref so it is not recreated every frame.

  const annotationModeRef = useRef(annotationMode);
  annotationModeRef.current = annotationMode;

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
      const vp = liveViewportRef.current;

      // Convert pixel -> math-space (Y is inverted).
      const mx = vp.xMin + (px / rect.width) * (vp.xMax - vp.xMin);
      const my = vp.yMax - (py / rect.height) * (vp.yMax - vp.yMin);

      if (currentMode === 'placing-label') {
        const newId = `${instanceId}-ann-${++annotationIdCounter.current}`;
        const defaultText = `(${mx.toFixed(2)}, ${my.toFixed(2)})`;
        const newAnnotation: Annotation = {
          kind: 'text',
          id: newId,
          x: mx,
          y: my,
          text: defaultText,
          color: '#06b6d4',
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
        const newAnnotation: Annotation = {
          kind: 'arrow',
          id: newId,
          x1: tail.x,
          y1: tail.y,
          x2: mx,
          y2: my,
          color: '#a78bfa',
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
  useEffect(() => {
    if (!isReady || !enableAnnotations) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    canvas.addEventListener('click', handleCanvasAnnotationClick);
    return () => {
      canvas.removeEventListener('click', handleCanvasAnnotationClick);
    };
  }, [isReady, enableAnnotations, handleCanvasAnnotationClick]);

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
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !isReady || !enableInteractions) return;
    // Polar mode uses its own wheel handler above; no controller needed
    if (config.type === '2d-polar') return;

    const controller = new Plot2DController(canvas, liveViewportRef.current);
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
    // The controller is created once per isReady/enableInteractions/type
    // change; it seeds from and writes to the live viewport ref.
  }, [isReady, enableInteractions, config.type, renderNow]);

  // Render when the renderer becomes ready or the config changes.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `config` is the trigger; the frame callback reads the latest config through configRef.
  useEffect(() => {
    if (!isReady) return;
    scheduleRender();
  }, [isReady, config, scheduleRender]);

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

  // Resize the backing store when the integer pixel size changes, then render.
  // Config changes are handled by the effect above, not here.
  useEffect(() => {
    const canvas = canvasRef.current;
    const renderer = rendererRef.current;
    if (!canvas || !renderer || !isReady) return;

    const dpr = window.devicePixelRatio || 1;
    const renderWidth = Math.round(canvasSize.width * dpr);
    const renderHeight = Math.round(canvasSize.height * dpr);
    if (renderWidth < 1 || renderHeight < 1) return;

    if (canvas.width !== renderWidth || canvas.height !== renderHeight) {
      canvas.width = renderWidth;
      canvas.height = renderHeight;
      canvas.style.width = `${canvasSize.width}px`;
      canvas.style.height = `${canvasSize.height}px`;

      renderer.resize(renderWidth, renderHeight);
      scheduleRender();
    }
  }, [canvasSize.width, canvasSize.height, isReady, scheduleRender]);

  // Derive the canvas cursor style based on annotation mode.
  const canvasCursor =
    annotationMode === 'placing-label'
      ? 'crosshair'
      : annotationMode === 'placing-arrow-tail' || annotationMode === 'placing-arrow-head'
        ? 'cell'
        : undefined;

  // The annotation overlay needs the live Cartesian/Parametric viewport.
  // For polar plots annotations use a synthetic ±rMax viewport so the math
  // coordinates still map sensibly onto screen pixels.
  const annotationViewport: Viewport = isViewportConfig
    ? liveViewport
    : {
        xMin: -liveRRange.max,
        xMax: liveRRange.max,
        yMin: -liveRRange.max,
        yMax: liveRRange.max,
      };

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
              bg-background/80 backdrop-blur-md
              border border-border
              shadow-[0_4px_16px_oklch(0_0_0_/_0.4)]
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
        ref={canvasRef}
        className="absolute inset-0 size-full border border-border rounded-lg shadow-[0_0_20px_oklch(0.7148_0.1257_215.22_/_0.15)]"
        style={{
          width: '100%',
          height: '100%',
          ...(canvasCursor ? { cursor: canvasCursor } : {}),
        }}
        aria-label={
          (config.type === '2d-cartesian' || config.type === '2d-relation') && config.title
            ? config.title
            : '2D mathematical plot'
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
          radialSteps={4}
          angularSteps={12}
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
        <div className="absolute inset-0 flex items-center justify-center bg-red-950/90 rounded-lg border border-red-800">
          <div className="text-center p-4">
            <p className="text-red-300 font-semibold">Rendering Error</p>
            <p className="text-sm text-red-400 mt-2">{error}</p>
          </div>
        </div>
      )}

      {!isReady && !error && (
        <div className="absolute inset-0 flex items-center justify-center bg-background/90 rounded-lg border border-border">
          <div className="text-center">
            <div className="animate-spin rounded-full size-8 border-b-2 border-cyan-400 mx-auto" />
            <p className="text-sm text-foreground/80 mt-2">Initializing renderer...</p>
          </div>
        </div>
      )}

      {enableInteractions && isReady && (
        <div className="absolute bottom-2 left-2 bg-background/90 backdrop-blur-sm p-2 rounded shadow-lg text-xs text-foreground/80 border border-border">
          {config.type === '2d-polar' ? t('canvasHint.polar') : t('canvasHint.cartesian')}
        </div>
      )}
    </div>
  );
}

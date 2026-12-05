'use client';

/**
 * React component for 3D mathematical plots
 * Lazy-loads Three.js for optimal bundle size
 * @module components/plots/Plot3D
 */

import type { IRenderer, PlotConfig } from '@nextcalc/plot-engine';
import { useTranslations } from 'next-intl';
import { useEffect, useEffectEvent, useRef, useState } from 'react';

/** Minimal interface for the three.js Vector3 members this component reads and sets */
interface Vec3Like {
  x: number;
  y: number;
  z: number;
  set(x: number, y: number, z: number): unknown;
}

/** Minimal interface for OrbitControls used in this component */
interface OrbitControlsLike {
  update(): void;
  dispose(): void;
  readonly object: { readonly position: Vec3Like };
  readonly target: Vec3Like;
  enableDamping: boolean;
  dampingFactor: number;
  zoomSpeed: number;
  screenSpacePanning: boolean;
  minDistance: number;
  maxDistance: number;
}

export interface Plot3DProps {
  config: PlotConfig;
  width?: number;
  height?: number;
  className?: string;
  enableControls?: boolean;
  /**
   * Called each time a WebGL3DRenderer is created and initialized: on mount,
   * when enableControls changes, and on every Activity show.
   * Receives the renderer instance so callers can invoke methods like
   * `setEnvMapEnabled()` and `setSsaoEnabled()` directly. Called with null
   * when the cleanup (an unmount, an Activity hide or an enableControls
   * change) disposes the renderer, so the parent never holds a disposed one;
   * the next renderer arrives through a later call.
   */
  onRendererReady?: (renderer: RendererWithExtras | null) => void;
}

/**
 * Intersection type exposing the extended methods added to WebGL3DRenderer
 * (HDR env map and SSAO toggles) in addition to the base IRenderer contract.
 * Using an intersection rather than importing WebGL3DRenderer directly keeps
 * this component free of the Three.js import chain at module-evaluation time.
 */
export interface RendererWithExtras extends IRenderer {
  setEnvMapEnabled(
    enabled: boolean,
    config?: {
      envIntensity?: number;
      backgroundIntensity?: number;
      theme?: import('@nextcalc/plot-engine').SpaceTheme;
      resolution?: import('@nextcalc/plot-engine').CubemapResolution;
    },
  ): void;
  setSsaoEnabled(enabled: boolean, config?: { radius?: number; intensity?: number }): void;
  readonly envMapEnabled: boolean;
  readonly ssaoEnabled: boolean;
}

/**
 * 3D Plot component with Three.js rendering (lazy-loaded)
 */
export function Plot3D({
  config,
  width = 800,
  height = 600,
  className = '',
  enableControls = true,
  onRendererReady,
}: Plot3DProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<IRenderer | null>(null);
  const controlsRef = useRef<OrbitControlsLike | null>(null);
  // The pose the user orbited to: a hide disposes the renderer and its camera, so the next show restores it.
  const viewRef = useRef<{
    position: [number, number, number];
    target: [number, number, number];
  } | null>(null);
  const configRef = useRef<PlotConfig>(config); // Store latest config
  const [isReady, setIsReady] = useState(false);
  const t = useTranslations('plots.plot3d');
  // Failure phase only: the engine raises plain Errors without codes, so the
  // UI shows a localized message per phase and the raw text goes to the console.
  const [error, setError] = useState<'init' | 'render' | null>(null);
  const [canvasSize, setCanvasSize] = useState({ width, height });
  // The (CSS width, CSS height, dpr) last passed to renderer.resize().
  const appliedSizeRef = useRef<{ width: number; height: number; dpr: number } | null>(null);
  // A hide disposes the renderer while isReady stays true; each renderer built (again on an Activity show) bumps this so the sizing effect sizes and draws it.
  const [rendererEpoch, setRendererEpoch] = useState(0);

  // Effect Event: the init effect and its cleanup call the latest callback
  // without re-running (and rebuilding the renderer) when its identity changes.
  const emitRendererReady = useEffectEvent((renderer: RendererWithExtras | null) => {
    onRendererReady?.(renderer);
  });

  // Initialize renderer
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let cancelled = false;
    let animationFrame: number | null = null;

    const initRenderer = async () => {
      try {
        // Lazy-load Three.js renderer
        const { WebGL3DRenderer } = await import('@nextcalc/plot-engine').then((m) =>
          m.loadWebGL3DRenderer(),
        );

        if (cancelled) return;

        const renderer = new WebGL3DRenderer(canvas);
        try {
          await renderer.initialize();
        } catch (err) {
          renderer.dispose();
          throw err;
        }
        if (cancelled) {
          renderer.dispose();
          return;
        }

        rendererRef.current = renderer;
        setRendererEpoch((n) => n + 1);

        // Notify the parent that the renderer is ready so it can call
        // extended methods (setEnvMapEnabled, setSsaoEnabled, etc.)
        emitRendererReady(renderer as RendererWithExtras);

        // Load OrbitControls if enabled
        if (enableControls) {
          const { OrbitControls } = await import('three/examples/jsm/controls/OrbitControls.js');
          if (cancelled) return; // cleanup already disposed the renderer

          const camera = renderer.getCamera();
          const threeRenderer = renderer.getThreeRenderer();

          if (camera && threeRenderer) {
            const controls = new OrbitControls(camera, threeRenderer.domElement);
            controls.enableDamping = true;
            controls.dampingFactor = 0.12;
            controls.zoomSpeed = 2.5;
            controls.screenSpacePanning = true;
            controls.minDistance = 1;
            controls.maxDistance = 400;

            // Restore the pose kept from before a hide: the new camera starts at (20, 20, 20).
            const view = viewRef.current;
            if (view) {
              controls.object.position.set(...view.position);
              controls.target.set(...view.target);
              controls.update();
            }

            controlsRef.current = controls;

            // Animation loop for controls
            const animate = () => {
              controls.update();
              renderer.render(configRef.current); // Use latest config from ref
              animationFrame = requestAnimationFrame(animate);
            };

            animate();
          }
        }

        setIsReady(true);
        setError(null);
      } catch (err) {
        if (cancelled) return;
        setError('init');
        console.error('3D renderer initialization error:', err);
      }
    };

    initRenderer();

    return () => {
      cancelled = true;
      if (animationFrame !== null) {
        cancelAnimationFrame(animationFrame);
      }

      if (controlsRef.current) {
        // Keep orbit, dolly and pan for the next show.
        const { object, target } = controlsRef.current;
        viewRef.current = {
          position: [object.position.x, object.position.y, object.position.z],
          target: [target.x, target.y, target.z],
        };
        controlsRef.current.dispose();
        controlsRef.current = null;
      }

      if (rendererRef.current) {
        rendererRef.current.dispose();
        rendererRef.current = null;
        emitRendererReady(null);
      }
      appliedSizeRef.current = null;
    };
  }, [enableControls]);

  // Update config ref and render when config changes
  useEffect(() => {
    configRef.current = config; // Keep ref synchronized

    if (!isReady || !rendererRef.current) return;

    try {
      rendererRef.current.render(config);
    } catch (err) {
      setError('render');
      console.error('3D render error:', err);
    }
  }, [isReady, config]);

  // Handle window resize with ResizeObserver
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width: containerWidth, height: containerHeight } = entry.contentRect;

        // Ensure minimum size
        const newWidth = Math.max(containerWidth, 320);
        const newHeight = Math.max(containerHeight, 240);

        setCanvasSize({ width: newWidth, height: newHeight });
      }
    });

    resizeObserver.observe(container);

    return () => {
      resizeObserver.disconnect();
    };
  }, []);

  // Size the canvas's CSS box and hand the renderer CSS pixels plus the device
  // pixel ratio; the renderer owns the backing store (three applies the ratio).
  // A renderer built on an Activity show is sized here too: the hide cleared appliedSizeRef.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `rendererEpoch` is a trigger; each renderer built (again on an Activity show) is sized and drawn here, read through rendererRef and canvasRef.
  useEffect(() => {
    const canvas = canvasRef.current;
    const renderer = rendererRef.current;
    if (!canvas || !renderer) return;

    const dpr = window.devicePixelRatio || 1;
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

    if (isReady) {
      renderer.render(config);
    }
  }, [canvasSize.width, canvasSize.height, isReady, rendererEpoch, config]);

  return (
    <div ref={containerRef} className={`relative size-full ${className}`}>
      <canvas
        ref={canvasRef}
        className="absolute inset-0 size-full border border-border rounded-lg"
        style={{ width: '100%', height: '100%' }}
        aria-label={config.type === '3d-surface' && config.title ? config.title : t('ariaLabel')}
        role="img"
      />

      {error && (
        <div className="absolute inset-0 flex items-center justify-center bg-background rounded-lg border border-foreground">
          <div className="text-center p-4">
            <p className="font-semibold text-destructive">{t('errorTitle')}</p>
            <p className="text-sm mt-2 text-destructive">
              {error === 'init' ? t('initFailed') : t('renderFailed')}
            </p>
          </div>
        </div>
      )}

      {!isReady && !error && (
        <div className="absolute inset-0 flex items-center justify-center bg-background/90 rounded-lg border border-border">
          <div className="text-center">
            <div className="animate-spin rounded-full size-8 border-b-2 border-cyan-400 mx-auto" />
            <p className="text-sm text-foreground/80 mt-2">{t('loading')}</p>
          </div>
        </div>
      )}

      {enableControls && isReady && (
        <div className="absolute bottom-2 left-2 p-2 rounded text-xs text-foreground/80 border border-border bg-background">
          <p>{t('controlsHint')}</p>
        </div>
      )}
    </div>
  );
}

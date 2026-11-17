/**
 * Renderer exports and factory utilities
 * @module renderers
 */

export * from './canvas-2d';
export * from './polar-grid';
export * from './polar-viewport';
export * from './shaders';
export * from './webgl-2d';
// 3D renderer will be lazy-loaded via loadWebGL3DRenderer() in the barrel
export type { WebGL3DRenderer } from './webgl-3d';
export * from './webgpu-2d';
export * from './wgsl-shaders';

// ---------------------------------------------------------------------------
// Factory helpers
// ---------------------------------------------------------------------------

import type { IRenderer } from '../types/index';
import { detectBestBackend } from '../utils/gpu-detection';
import { Canvas2DRenderer } from './canvas-2d';
import { WebGL2DRenderer } from './webgl-2d';
import { WebGPU2DRenderer } from './webgpu-2d';

/**
 * Creates and returns the best available 2D renderer for the current
 * environment.
 *
 * Selection order:
 *   1. WebGPU   – when navigator.gpu is present and a GPU adapter is obtainable
 *   2. WebGL 2  – universal fallback for all modern browsers
 *   3. Canvas2D – minimal fallback when no GPU API is available
 *
 * The returned renderer has NOT been initialized yet.
 * Call `renderer.initialize()` before rendering.
 *
 * @param canvas  The HTMLCanvasElement to render into.
 * @returns       Promise resolving to the most capable IRenderer instance.
 *
 * @example
 * const renderer = await createBest2DRenderer(canvas);
 * await renderer.initialize();
 * renderer.render(config);
 */
export async function createBest2DRenderer(canvas: HTMLCanvasElement): Promise<IRenderer> {
  const backend = await detectBestBackend();

  if (backend === 'webgpu') {
    return new WebGPU2DRenderer(canvas);
  }

  if (backend === 'webgl2') {
    return new WebGL2DRenderer(canvas);
  }

  // Canvas 2D — software fallback for environments without GPU acceleration.
  // Supports Cartesian, polar, and parametric 2D plots.
  return new Canvas2DRenderer(canvas);
}

/**
 * Creates AND initializes the best available 2D renderer, falling through to
 * the next candidate if `initialize()` itself throws — not just when the
 * capability probe (`detectBestBackend`) predicted unavailability.
 *
 * `createBest2DRenderer` only picks a constructor based on feature detection
 * (`navigator.gpu` presence, etc.); it never calls `initialize()`, so a
 * WebGPU adapter that exists but fails to produce a working device (driver
 * bug, exhausted GPU process, disabled in a sandboxed context, ...) still
 * gets selected and only fails later, when the caller invokes
 * `renderer.initialize()` themselves — with no fallback in place.
 *
 * This helper tries each backend in order (WebGPU → WebGL2 → Canvas2D),
 * calling `initialize()` on each candidate and moving to the next one on
 * failure, so the caller always gets back a renderer that has *already*
 * initialized successfully (or an error if every backend failed).
 *
 * A canvas that handed out a `webgpu` or `webgl2` context can never hand out
 * a context of another kind. `WebGPU2DRenderer.initialize()` takes the
 * context last, so almost every WebGPU failure leaves the canvas usable;
 * `WebGL2DRenderer.initialize()` takes it first, so a later failure (shader
 * compile or link) spends the canvas. When a backend fails after taking the
 * context (`hasCanvasContext`), the remaining backends need another canvas:
 * pass `createFallbackCanvas`, which receives the spent canvas and returns a
 * fresh one that the caller has put in its place (for example clone it with
 * `spent.cloneNode(false)`, insert the clone with `spent.after(clone)`, set
 * `spent.hidden = true` and return the clone). Keep the spent canvas in the
 * DOM rather than replacing it: a framework such as React still owns that
 * node and removes it on unmount. Read `renderer.canvas` for the canvas the
 * returned renderer draws into. Without the callback the remaining backends are skipped and
 * the call rejects with an error naming the backend that spent the canvas.
 *
 * @param canvas  The HTMLCanvasElement to render into.
 * @param options.createFallbackCanvas  Supplies a fresh canvas after a
 *   backend has spent `canvas` by taking its context and then failing.
 * @returns       Promise resolving to an already-initialized IRenderer.
 *
 * @example
 * const renderer = await createAndInitBest2DRenderer(canvas);
 * renderer.render(config); // no separate initialize() call needed
 */
export async function createAndInitBest2DRenderer(
  canvas: HTMLCanvasElement,
  options: { createFallbackCanvas?: (spent: HTMLCanvasElement) => HTMLCanvasElement } = {},
): Promise<IRenderer> {
  const factories: Array<(target: HTMLCanvasElement) => IRenderer> = [
    (target) => new WebGPU2DRenderer(target),
    (target) => new WebGL2DRenderer(target),
    (target) => new Canvas2DRenderer(target),
  ];

  let target = canvas;
  let lastError: unknown;
  for (const create of factories) {
    const renderer = create(target);
    try {
      await renderer.initialize();
      return renderer;
    } catch (error) {
      lastError = error;
      try {
        renderer.dispose();
      } catch {
        // Best-effort cleanup of a partially-initialized renderer — ignore.
      }
      if (
        (renderer instanceof WebGPU2DRenderer || renderer instanceof WebGL2DRenderer) &&
        renderer.hasCanvasContext
      ) {
        if (!options.createFallbackCanvas) {
          throw new Error(
            `createAndInitBest2DRenderer: ${renderer.backend} failed after taking the canvas ` +
              `context and no createFallbackCanvas was given. Error: ${String(lastError)}`,
          );
        }
        target = options.createFallbackCanvas(target);
      }
    }
  }

  throw new Error(
    `createAndInitBest2DRenderer: no rendering backend could initialize ` +
      `(tried in order: WebGPU, WebGL2, Canvas2D). Last error: ${String(lastError)}`,
  );
}

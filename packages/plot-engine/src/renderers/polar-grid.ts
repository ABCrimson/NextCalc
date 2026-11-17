/**
 * The polar grid the WebGL2 and WebGPU 2D renderers draw (Canvas2DRenderer draws
 * none), and the mapping from polar math
 * coordinates to canvas pixels for HTML overlays that label it.
 *
 * @module renderers/polar-grid
 */

import { polarViewport } from './polar-viewport';

/**
 * Shape of the polar grid: `circles` concentric rings at r = rMax * i / circles
 * (i = 1..circles) and `rays` radial lines at theta = 2 * PI * k / rays
 * (k = 0..rays - 1), theta measured counter-clockwise from the positive x axis.
 */
export const POLAR_GRID = { circles: 5, rays: 12 } as const;

/**
 * CSS-pixel position (origin top-left, y down) of the polar point (`r`, `theta`)
 * on a `width` x `height` canvas whose polar frame shows radius `rMax`, centred
 * on the pole. The frame is {@link polarViewport}: one math unit spans
 * min(width, height) / (2 * rMax) pixels on both axes, theta = 0 points right
 * and theta grows counter-clockwise. A non-positive or non-finite `rMax` maps
 * every point to the canvas centre.
 */
export function polarToPixel(
  r: number,
  theta: number,
  rMax: number,
  width: number,
  height: number,
): { x: number; y: number } {
  if (!(rMax > 0) || !Number.isFinite(rMax)) return { x: width / 2, y: height / 2 };
  const vp = polarViewport(0, 0, rMax, width, height);
  const wx = r * Math.cos(theta);
  const wy = r * Math.sin(theta);
  return {
    x: ((wx - vp.xMin) / (vp.xMax - vp.xMin)) * width,
    y: ((vp.yMax - wy) / (vp.yMax - vp.yMin)) * height,
  };
}

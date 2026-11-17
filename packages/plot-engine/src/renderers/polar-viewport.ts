/**
 * The math-space rectangle a polar frame shows, corrected for the canvas
 * aspect ratio so that a circle of radius `rRange.max` is drawn round.
 *
 * @module renderers/polar-viewport
 */

import type { Viewport } from '../types/index';

/**
 * Returns the viewport centred on (`cx`, `cy`) that contains the square of
 * half-width `rMax` and has the same aspect ratio as a `width` x `height`
 * canvas: the axis along the longer canvas side is widened, so one math unit
 * spans the same number of pixels horizontally and vertically. A canvas with
 * no usable size yields the plain square.
 */
export function polarViewport(
  cx: number,
  cy: number,
  rMax: number,
  width: number,
  height: number,
): Viewport {
  let halfX = rMax;
  let halfY = rMax;
  if (width > 0 && height > 0) {
    if (width >= height) {
      halfX = (rMax * width) / height;
    } else {
      halfY = (rMax * height) / width;
    }
  }
  return { xMin: cx - halfX, xMax: cx + halfX, yMin: cy - halfY, yMax: cy + halfY };
}

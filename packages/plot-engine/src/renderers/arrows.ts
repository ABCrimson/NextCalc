/**
 * Vector-field arrow geometry shared by the GPU renderers, so a whole field
 * is stroked as one line-list draw instead of three draws per arrow.
 *
 * @module renderers/arrows
 */

import type { Point2D } from '../types/index';

/** Half-angle between the arrowhead barbs and the shaft (30 degrees). */
const HEAD_HALF_ANGLE = Math.PI / 6;

/**
 * Appends the three line segments of one arrow (shaft plus two head barbs)
 * from (x1, y1) to (x2, y2) to `out` as six `LINES` vertices. The barbs are
 * `headSize` times the shaft length.
 */
export function pushArrowSegments(
  out: Point2D[],
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  headSize: number,
): void {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const headLen = headSize * Math.hypot(x2 - x1, y2 - y1);

  out.push(
    { x: x1, y: y1 },
    { x: x2, y: y2 },
    { x: x2, y: y2 },
    {
      x: x2 - headLen * Math.cos(angle - HEAD_HALF_ANGLE),
      y: y2 - headLen * Math.sin(angle - HEAD_HALF_ANGLE),
    },
    { x: x2, y: y2 },
    {
      x: x2 - headLen * Math.cos(angle + HEAD_HALF_ANGLE),
      y: y2 - headLen * Math.sin(angle + HEAD_HALF_ANGLE),
    },
  );
}

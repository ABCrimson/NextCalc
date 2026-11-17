/**
 * polar-grid tests: the shared grid shape and the math-to-pixel mapping that
 * HTML overlays use to sit on the rings and rays the renderers draw.
 */

import { describe, expect, it } from 'vitest';
import { POLAR_GRID, polarToPixel } from './polar-grid';
import { polarViewport } from './polar-viewport';

describe('POLAR_GRID', () => {
  it('names the 5 rings and 12 rays the renderers draw', () => {
    expect(POLAR_GRID).toEqual({ circles: 5, rays: 12 });
  });
});

describe('polarToPixel', () => {
  it('puts theta = 0 to the right of the centre (math space, y up)', () => {
    const p = polarToPixel(1, 0, 1, 400, 300);
    expect(p.x).toBeCloseTo(350, 9);
    expect(p.y).toBeCloseTo(150, 9);
  });

  it('puts theta = pi/2 straight above the centre, at the top edge', () => {
    const p = polarToPixel(1, Math.PI / 2, 1, 400, 300);
    expect(p.x).toBeCloseTo(200, 9);
    expect(p.y).toBeCloseTo(0, 9);
  });

  it('maps r = 0 to the canvas centre for any angle', () => {
    for (const theta of [0, 1, Math.PI, 4.2]) {
      expect(polarToPixel(0, theta, 3, 400, 300)).toEqual({ x: 200, y: 150 });
    }
  });

  it('runs counter-clockwise: theta = pi is left, 3pi/2 is below', () => {
    const left = polarToPixel(2, Math.PI, 2, 300, 400);
    expect(left.x).toBeCloseTo(0, 9);
    expect(left.y).toBeCloseTo(200, 9);
    const below = polarToPixel(2, (3 * Math.PI) / 2, 2, 300, 400);
    expect(below.x).toBeCloseTo(150, 9);
    expect(below.y).toBeCloseTo(350, 9);
  });

  it('agrees with a linear map of the polarViewport frame', () => {
    // Independent check: map the math point through the viewport rectangle the
    // renderers set up, the way a world-to-canvas transform does.
    const [w, h, rMax] = [640, 360, 2.5];
    const vp = polarViewport(0, 0, rMax, w, h);
    for (const [r, theta] of [
      [1, 0.3],
      [2.5, 2],
      [0.7, 5.5],
    ] as const) {
      const wx = r * Math.cos(theta);
      const wy = r * Math.sin(theta);
      const p = polarToPixel(r, theta, rMax, w, h);
      expect(p.x).toBeCloseTo(((wx - vp.xMin) / (vp.xMax - vp.xMin)) * w, 9);
      expect(p.y).toBeCloseTo(((vp.yMax - wy) / (vp.yMax - vp.yMin)) * h, 9);
    }
  });

  it('returns the centre when rMax is not a positive number', () => {
    expect(polarToPixel(1, 0, 0, 400, 300)).toEqual({ x: 200, y: 150 });
    expect(polarToPixel(1, 0, Number.NaN, 400, 300)).toEqual({ x: 200, y: 150 });
  });
});

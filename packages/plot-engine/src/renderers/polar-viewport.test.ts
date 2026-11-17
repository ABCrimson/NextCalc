import { describe, expect, it } from 'vitest';
import { polarViewport } from './polar-viewport';

describe('polarViewport (plot-engine-17)', () => {
  it('widens x on a landscape canvas and keeps y at rMax', () => {
    const vp = polarViewport(1, 2, 4, 1600, 900);
    expect(vp.yMin).toBe(-2);
    expect(vp.yMax).toBe(6);
    expect(vp.xMin).toBeCloseTo(1 - (4 * 16) / 9, 12);
    expect(vp.xMax).toBeCloseTo(1 + (4 * 16) / 9, 12);
  });

  it('widens y on a portrait canvas and keeps x at rMax', () => {
    const vp = polarViewport(0, 0, 2, 300, 600);
    expect(vp.xMin).toBe(-2);
    expect(vp.xMax).toBe(2);
    expect(vp.yMin).toBeCloseTo(-4, 12);
    expect(vp.yMax).toBeCloseTo(4, 12);
  });

  it('maps equal math lengths to equal pixel lengths on both axes', () => {
    for (const [w, h] of [
      [800, 600],
      [600, 800],
      [1920, 1080],
      [500, 500],
    ] as const) {
      const vp = polarViewport(0.5, -0.5, 3, w, h);
      const pxPerUnitX = w / (vp.xMax - vp.xMin);
      const pxPerUnitY = h / (vp.yMax - vp.yMin);
      expect(pxPerUnitX).toBeCloseTo(pxPerUnitY, 9);
      // The full circle of radius rMax always fits.
      expect(Math.min(vp.xMax - vp.xMin, vp.yMax - vp.yMin)).toBeCloseTo(6, 9);
    }
  });

  it('falls back to the square for a canvas without a size', () => {
    expect(polarViewport(0, 0, 5, 0, 0)).toEqual({ xMin: -5, xMax: 5, yMin: -5, yMax: 5 });
    expect(polarViewport(0, 0, 5, 100, 0)).toEqual({ xMin: -5, xMax: 5, yMin: -5, yMax: 5 });
  });
});

/**
 * Tests for the shared grid-line helper (finding plot-engine-10).
 * @module utils/grid-lines.test
 */

import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { gridLines, niceStep } from './grid-lines';

/** True when `step` is 1, 2 or 5 times a power of ten. */
function isNice(step: number): boolean {
  const exponent = Math.floor(Math.log10(step));
  const mantissa = step / 10 ** exponent;
  return [1, 2, 5, 10].some((m) => Math.abs(mantissa - m) < 1e-9);
}

describe('niceStep', () => {
  it('returns the smallest 1/2/5 x 10^k step that keeps the line count within the target', () => {
    // 2e5 / 1000 + 1 = 201 lines (> 200); 2e5 / 2000 + 1 = 101 lines
    expect(niceStep(2e5, 200)).toBe(2000);
    // 10 / 1 + 1 = 11 lines (<= 11); 0.5 would give 21
    expect(niceStep(10, 11)).toBe(1);
    expect(niceStep(10, 10)).toBe(2);
    expect(niceStep(1, 3)).toBe(0.5);
  });

  it('always returns a nice step', () => {
    for (const span of [1e-9, 0.37, 3, 47, 1234.5, 9.9e7]) {
      const step = niceStep(span, 20);
      expect(isNice(step)).toBe(true);
      expect(Math.floor(span / step) + 1).toBeLessThanOrEqual(20);
    }
  });
});

describe('gridLines', () => {
  it('caps a too-fine step at maxLines with a nice step (no million-vertex grid)', () => {
    const values = gridLines(-1e5, 1e5, 1);
    expect(values.length).toBeLessThanOrEqual(200);
    expect(values.length).toBeGreaterThan(1);
    const step = values[1]! - values[0]!;
    expect(isNice(step)).toBe(true);
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])(
    'returns a finite list for the invalid step %s (no hang)',
    { timeout: 1000 },
    (step) => {
      const values = gridLines(-10, 10, step);
      expect(values.length).toBeGreaterThan(0);
      expect(values.length).toBeLessThanOrEqual(200);
      for (const v of values) {
        expect(v).toBeGreaterThanOrEqual(-10);
        expect(v).toBeLessThanOrEqual(10);
      }
    },
  );

  it('iterates by integer index, so positions do not drift', () => {
    const values = gridLines(0, 1, 0.1);
    expect(values).toHaveLength(11);
    values.forEach((v, k) => {
      expect(v).toBe(k * 0.1);
    });
    // Accumulated addition (0.1 + 0.1 + ...) gives 0.9999999999999999 here
    expect(values[10]).toBe(1);
  });

  it('keeps a valid step as given', () => {
    expect(gridLines(-2, 2, 1)).toEqual([-2, -1, 0, 1, 2]);
    expect(gridLines(0.5, 3.2, 1)).toEqual([1, 2, 3]);
  });

  it('returns [] for an empty, inverted or non-finite range', () => {
    expect(gridLines(1, 1, 0.1)).toEqual([]);
    expect(gridLines(2, 1, 0.1)).toEqual([]);
    expect(gridLines(Number.NaN, 1, 0.1)).toEqual([]);
    expect(gridLines(0, Number.POSITIVE_INFINITY, 0.1)).toEqual([]);
    expect(gridLines(Number.NEGATIVE_INFINITY, 0, 0.1)).toEqual([]);
  });

  it('honours a custom maxLines', () => {
    expect(gridLines(0, 100, 1, 10).length).toBeLessThanOrEqual(10);
  });

  it('property: bounded length, sorted, within [min, max] for any finite range and step', async () => {
    const finite = fc.double({ noNaN: true, noDefaultInfinity: true });
    await fc.assert(
      fc.property(finite, finite, fc.double(), (a, b, step) => {
        fc.pre(a !== b);
        const min = Math.min(a, b);
        const max = Math.max(a, b);
        const values = gridLines(min, max, step);
        expect(values.length).toBeLessThanOrEqual(201);
        for (let i = 0; i < values.length; i++) {
          expect(values[i]).toBeGreaterThanOrEqual(min);
          expect(values[i]).toBeLessThanOrEqual(max);
          if (i > 0) expect(values[i]).toBeGreaterThanOrEqual(values[i - 1]!);
        }
      }),
      { numRuns: 500 },
    );
  });
});

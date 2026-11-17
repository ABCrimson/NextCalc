/**
 * Unmocked rasterisation tests: real resvg WASM (the `node` export condition
 * of @cf-wasm/resvg) renders the SVGs, so pixel sizes are the real output.
 */

import { describe, expect, it, vi } from 'vitest';
import { printRasterScale } from '../handlers/pdf.js';
import { convertSvgToPng, exportToPng, pngRasterScale } from '../handlers/png.js';

// 200 x 60 CSS px with a solid square, so the output is never blank.
const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="60" viewBox="0 0 200 60">' +
  '<rect x="10" y="10" width="40" height="40" fill="#000"/></svg>';

function createBucket() {
  const put = vi.fn(async (key: string, value: Uint8Array) => ({ key, size: value.byteLength }));
  return { put } as unknown as R2Bucket;
}

describe('convertSvgToPng', () => {
  it.each([
    [72, 150, 45],
    [96, 200, 60],
    [144, 300, 90],
    [300, 625, 188],
  ])('renders at %i dpi as %i x %i px (one SVG px = 1/96 in)', async (dpi, width, height) => {
    const result = await convertSvgToPng(SVG, 'transparent', pngRasterScale({ dpi }));
    expect(result.width).toBe(width);
    expect(result.height).toBe(height);
    expect(result.dpi).toBeCloseTo(dpi, 6);
    expect(result.intrinsicWidth).toBe(200);
    expect(result.intrinsicHeight).toBe(60);
  });

  it('fits a requested width, preserving the aspect ratio', async () => {
    const result = await convertSvgToPng(SVG, '#FFFFFF', pngRasterScale({ dpi: 144, width: 1000 }));
    expect(result.width).toBe(1000);
    expect(result.height).toBe(300);
  });

  it('fits inside a requested width x height box', async () => {
    const result = await convertSvgToPng(
      SVG,
      '#FFFFFF',
      pngRasterScale({ dpi: 144, width: 1000, height: 120 }),
    );
    expect(result.width).toBe(400);
    expect(result.height).toBe(120);
  });
});

describe('exportToPng', () => {
  it('honours options.width', async () => {
    const result = await exportToPng(
      { latex: 'x^2', options: { width: 800 } },
      createBucket(),
      5 * 1024 * 1024,
      false,
      undefined,
    );
    expect(result.dimensions.width).toBe(800);
  });

  it('produces different pixel sizes for different dpi values', async () => {
    const low = await exportToPng(
      { latex: 'x^2', options: { dpi: 72 } },
      createBucket(),
      5 * 1024 * 1024,
      false,
      undefined,
    );
    const high = await exportToPng(
      { latex: 'x^2', options: { dpi: 300 } },
      createBucket(),
      5 * 1024 * 1024,
      false,
      undefined,
    );
    expect(high.dimensions.width).toBeGreaterThan(low.dimensions.width * 4);
    expect(high.dpi).toBe(300);
  });
});

describe('printRasterScale', () => {
  it('rasterises at 300 dpi for an image drawn at 1 pt per SVG px', () => {
    expect(printRasterScale({ width: 200, height: 60 }, 451, 698)).toBeCloseTo(300 / 72, 10);
  });

  it('caps the bitmap at 300 dpi of the drawn size when the image is scaled down to the page', () => {
    // 2000 px wide drawn into 451 pt: 451 pt * 300/72 px per pt across 2000 SVG px.
    expect(printRasterScale({ width: 2000, height: 60 }, 451, 698)).toBeCloseTo(
      (451 * 300) / 72 / 2000,
      10,
    );
  });
});

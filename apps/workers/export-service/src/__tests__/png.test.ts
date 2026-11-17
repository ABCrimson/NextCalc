/**
 * Unmocked rasterisation tests: real resvg WASM (the `node` export condition
 * of @cf-wasm/resvg) renders the SVGs, so pixel sizes are the real output.
 */

import { describe, expect, it, vi } from 'vitest';
import { printRasterScale } from '../handlers/pdf.js';
import {
  convertSvgToPng,
  exportToPng,
  MAX_OUTPUT_PIXELS,
  pngRasterScale,
} from '../handlers/png.js';

// 200 x 60 CSS px with a solid square, so the output is never blank.
const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="60" viewBox="0 0 200 60">' +
  '<rect x="10" y="10" width="40" height="40" fill="#000"/></svg>';

function createBucket() {
  const put = vi.fn(async (key: string, value: Uint8Array) => ({ key, size: value.byteLength }));
  return { put } as unknown as R2Bucket;
}

/** A bucket whose put mock is exposed, to read back the uploaded bytes. */
function createRecordingBucket() {
  const put = vi.fn(async (key: string, value: Uint8Array) => ({ key, size: value.byteLength }));
  const uploaded = (): Uint8Array => {
    const bytes = put.mock.calls[0]?.[1];
    if (!(bytes instanceof Uint8Array)) throw new Error('nothing was uploaded');
    return bytes;
  };
  return { bucket: { put } as unknown as R2Bucket, uploaded };
}

/** Inflates zlib-wrapped data (PNG IDAT, PDF FlateDecode) with the web-standard stream API. */
async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/**
 * Decodes a non-interlaced 8-bit RGBA PNG (what resvg writes) to its pixels,
 * undoing the per-row filters of the PNG specification (section 9).
 */
async function decodeRgbaPng(
  png: Uint8Array,
): Promise<{ width: number; height: number; pixels: Uint8Array }> {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  let width = 0;
  let height = 0;
  const idat: Uint8Array[] = [];
  for (let offset = 8; offset < png.byteLength; ) {
    const length = view.getUint32(offset);
    const type = new TextDecoder().decode(png.subarray(offset + 4, offset + 8));
    const data = png.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = view.getUint32(offset + 8);
      height = view.getUint32(offset + 12);
      expect([data[8], data[9], data[12]]).toEqual([8, 6, 0]); // 8-bit, RGBA, no interlace
    } else if (type === 'IDAT') {
      idat.push(data);
    }
    offset += 12 + length;
  }
  const raw = await inflate(new Uint8Array(await new Blob(idat).arrayBuffer()));
  const stride = width * 4;
  const pixels = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const value = raw[y * (stride + 1) + 1 + x] ?? 0;
      const left = x >= 4 ? (pixels[y * stride + x - 4] ?? 0) : 0;
      const up = y > 0 ? (pixels[(y - 1) * stride + x] ?? 0) : 0;
      const upLeft = x >= 4 && y > 0 ? (pixels[(y - 1) * stride + x - 4] ?? 0) : 0;
      let predictor = 0;
      if (filter === 1) predictor = left;
      else if (filter === 2) predictor = up;
      else if (filter === 3) predictor = Math.floor((left + up) / 2);
      else if (filter === 4) {
        const p = left + up - upLeft;
        const [pa, pb, pc] = [Math.abs(p - left), Math.abs(p - up), Math.abs(p - upLeft)];
        predictor = pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
      }
      pixels[y * stride + x] = (value + predictor) & 0xff;
    }
  }
  return { width, height, pixels };
}

function opaquePixels(pixels: Uint8Array): number {
  let count = 0;
  for (let i = 3; i < pixels.length; i += 4) if ((pixels[i] ?? 0) > 128) count++;
  return count;
}

async function exportTransparent(latex: string) {
  const { bucket, uploaded } = createRecordingBucket();
  const result = await exportToPng(
    { latex, options: { dpi: 288, transparent: true } },
    bucket,
    5 * 1024 * 1024,
    false,
    undefined,
  );
  return { result, image: await decodeRgbaPng(uploaded()) };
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

  it('draws the formula: \\frac{a}{b} has ink and is taller than the one-line ab', async () => {
    const fraction = await exportTransparent(String.raw`\frac{a}{b}`);
    const line = await exportTransparent('ab');

    expect(fraction.image.width).toBe(fraction.result.dimensions.width);
    expect(fraction.image.height).toBe(fraction.result.dimensions.height);
    // Two italic letters (and a rule) at 16 px, zoom 3: hundreds of inked pixels.
    // A <text> glyph would leave no ink: resvg has no fonts inside a Worker.
    expect(opaquePixels(fraction.image.pixels)).toBeGreaterThan(200);
    expect(opaquePixels(line.image.pixels)).toBeGreaterThan(200);
    expect(fraction.image.height).toBeGreaterThan(line.image.height * 1.4);
  });

  // About 0.9 s plain; over 5 s under v8 coverage in a merged run, which crosses the 5 s default.
  it('keeps a long expression at 600 dpi within MAX_OUTPUT_PIXELS', {
    timeout: 30_000,
  }, async () => {
    const result = await exportToPng(
      { latex: 'x+'.repeat(5000), options: { dpi: 600 } },
      createBucket(),
      64 * 1024 * 1024,
      false,
      undefined,
    );
    expect(result.dimensions.width * result.dimensions.height).toBeLessThanOrEqual(
      MAX_OUTPUT_PIXELS,
    );
  });
});

describe('convertSvgToPng output cap', () => {
  it('lowers the zoom so the bitmap stays within MAX_OUTPUT_PIXELS and reports the effective dpi', async () => {
    const result = await convertSvgToPng(
      '<svg xmlns="http://www.w3.org/2000/svg" width="20000" height="2000"><rect width="10" height="10"/></svg>',
      'transparent',
      pngRasterScale({ dpi: 600 }),
    );
    expect(result.width * result.height).toBeLessThanOrEqual(MAX_OUTPUT_PIXELS);
    // Shrunk only as far as the cap needs: within two pixel rows and columns of it.
    expect(result.width * result.height).toBeGreaterThan(
      MAX_OUTPUT_PIXELS - 2 * (result.width + result.height),
    );
    expect(result.dpi).toBeLessThan(600);
    expect(result.dpi).toBeCloseTo((result.width / 20000) * 96, 2);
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

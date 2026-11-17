/**
 * Tests for WebGL2DRenderer's polar and parametric curve drawing: each run of
 * defined samples must be stroked as its own LINE_STRIP range, so a gap where
 * the function is undefined is never bridged (plot-engine-09).
 *
 * The draw helpers need only a WebGL2 context, a shader cache and a buffer
 * pool, so the tests install recording stand-ins for those three instead of
 * initialising a real context.
 */

import { describe, expect, it } from 'vitest';
import type { Plot2DPolarConfig, Plot2DVectorFieldConfig } from '../types/index';
import { WebGL2DRenderer } from './webgl-2d';

interface StripRecord {
  first: number;
  count: number;
}

interface DrawHarness {
  renderPolarFunction(
    fn: (theta: number) => number,
    thetaRange: { min: number; max: number },
  ): void;
  renderParametricCurve(
    xFn: (t: number) => number,
    yFn: (t: number) => number,
    tRange: { min: number; max: number },
  ): void;
  renderVectorField(config: Plot2DVectorFieldConfig): void;
  renderPolar(config: Plot2DPolarConfig): void;
  viewMatrix: Float32Array | null;
  metrics: { drawCalls: number };
  gl: unknown;
  shaderCache: unknown;
  bufferPool: unknown;
}

function drawHarness(): {
  harness: DrawHarness;
  strips: StripRecord[];
  lists: StripRecord[];
  uploads: Float32Array[];
} {
  const strips: StripRecord[] = [];
  const lists: StripRecord[] = [];
  const uploads: Float32Array[] = [];
  const LINE_STRIP = 3;
  const LINES = 1;

  // Any WebGL method is a no-op except the two the assertions read.
  const gl = new Proxy(
    {
      LINE_STRIP,
      LINES,
      ARRAY_BUFFER: 0x8892,
      DYNAMIC_DRAW: 0x88e8,
      FLOAT: 0x1406,
      createVertexArray: () => ({}),
      isBuffer: () => true,
      bufferData: (_target: number, data: Float32Array) => {
        uploads.push(data.slice());
      },
      drawArrays: (mode: number, first: number, count: number) => {
        if (mode === LINE_STRIP) strips.push({ first, count });
        if (mode === LINES) lists.push({ first, count });
      },
    } as Record<string | symbol, unknown>,
    {
      get: (target, key) => (key in target ? target[key] : () => undefined),
    },
  );

  const program = {
    program: {},
    attributes: new Map([['a_position', 0]]),
    uniforms: new Map<string, object>(),
  };

  const canvas = document.createElement('canvas');
  canvas.width = 800;
  canvas.height = 600;
  const renderer = new WebGL2DRenderer(canvas);
  const harness = renderer as unknown as DrawHarness;
  harness.gl = gl;
  harness.shaderCache = { compile: () => program };
  // One pooled buffer is handed out again after each release, as the real pool does.
  const pooled = { buffer: {} };
  harness.bufferPool = { acquire: () => pooled, release: () => undefined };
  return { harness, strips, lists, uploads };
}

describe('WebGL2DRenderer curve gaps (plot-engine-09)', () => {
  it('strokes each defined run of a polar curve as its own strip', () => {
    const { harness, strips, uploads } = drawHarness();
    // r is undefined on (1, 2) and throws past 2.5: two arcs.
    harness.renderPolarFunction(
      (t) => {
        if (t > 2.5) throw new Error('domain');
        return t < 1 || t > 2 ? 1 : Number.NaN;
      },
      { min: 0, max: 3 },
    );

    expect(strips).toHaveLength(2);
    const vertices = uploads[uploads.length - 1]!;
    const thetaAt = (k: number) => vertices[k * 2 + 1]!;
    const [a, b] = strips as [StripRecord, StripRecord];
    // Vertices are (r, theta) pairs; each strip stays on one side of the gap.
    expect(thetaAt(a.first + a.count - 1)).toBeLessThan(1);
    expect(thetaAt(b.first)).toBeGreaterThan(2);
    expect(thetaAt(b.first + b.count - 1)).toBeLessThanOrEqual(2.5);
    // Every uploaded vertex is finite: no NaN marker reaches the GPU.
    expect(Array.from(vertices).every(Number.isFinite)).toBe(true);
  });

  it('strokes each defined run of a parametric curve as its own strip', () => {
    const { harness, strips, uploads } = drawHarness();
    // y is undefined for |t| < 0.5.
    harness.renderParametricCurve(
      (t) => t,
      (t) => Math.log(Math.abs(t) - 0.5),
      { min: -2, max: 2 },
    );

    expect(strips).toHaveLength(2);
    const vertices = uploads[uploads.length - 1]!;
    for (const strip of strips) {
      const xs: number[] = [];
      for (let k = strip.first; k < strip.first + strip.count; k++) xs.push(vertices[k * 2]!);
      expect(new Set(xs.map(Math.sign)).size).toBe(1);
    }
  });
});

describe('WebGL2DRenderer vector field batching (plot-engine-14)', () => {
  it('strokes every arrow in one LINES draw', () => {
    const { harness, lists, uploads } = drawHarness();
    harness.renderVectorField({
      type: '2d-vector-field',
      field: { x: () => 1, y: () => 0 },
      viewport: { xMin: 0, xMax: 4, yMin: 0, yMax: 4 },
      resolution: { x: 4, y: 4 },
    } as unknown as Plot2DVectorFieldConfig);

    expect(lists).toHaveLength(1);
    // (4 + 1)^2 arrows, six line-list vertices each.
    expect(lists[0]).toEqual({ first: 0, count: 25 * 6 });
    expect(uploads[uploads.length - 1]!.length).toBe(25 * 6 * 2);
    expect(harness.metrics.drawCalls).toBe(1);
  });
});

describe('WebGL2DRenderer polar aspect (plot-engine-17)', () => {
  it('widens the x range of a polar frame on a 4:3 canvas so circles stay round', () => {
    const { harness } = drawHarness();
    harness.renderPolar({
      type: '2d-polar',
      functions: [],
      thetaRange: { min: 0, max: 2 * Math.PI },
      rRange: { min: 0, max: 4 },
      center: { x: 1, y: 0 },
    } as unknown as Plot2DPolarConfig);

    const m = harness.viewMatrix!;
    // x half-width 4 * 4/3 -> scale 3/16; y half-width 4 -> scale 1/4.
    expect(m[0]).toBeCloseTo(3 / 16, 6);
    expect(m[5]).toBeCloseTo(1 / 4, 6);
    expect(m[12]).toBeCloseTo(-3 / 16, 6);
    // One math unit spans the same number of pixels on both axes.
    expect(m[0]! * 800).toBeCloseTo(m[5]! * 600, 6);
  });
});

describe('WebGL2DRenderer.dispose releases the context (plot-engine-36)', () => {
  function disposeHarness() {
    const calls: string[] = [];
    const canvas = document.createElement('canvas');
    const loseContextExt = {
      loseContext: () => {
        // The browser fires webglcontextlost for the lost context; the
        // renderer's handler must already be gone so it cannot veto it.
        const event = new Event('webglcontextlost', { cancelable: true });
        canvas.dispatchEvent(event);
        calls.push(event.defaultPrevented ? 'loseContext:prevented' : 'loseContext');
      },
    };
    const gl = {
      getExtension: (name: string) => (name === 'WEBGL_lose_context' ? loseContextExt : null),
      deleteVertexArray: () => undefined,
    };
    const renderer = new WebGL2DRenderer(canvas);
    const internals = renderer as unknown as {
      gl: unknown;
      setupContextLossRecovery(): void;
    };
    internals.gl = gl;
    internals.setupContextLossRecovery();
    return { renderer, calls, canvas };
  }

  it('calls loseContext once, after the contextlost handler is removed', () => {
    const { renderer, calls } = disposeHarness();
    renderer.dispose();
    expect(calls).toEqual(['loseContext']);
  });

  it('keeps the context of a canvas still in the document', () => {
    const { renderer, calls, canvas } = disposeHarness();
    document.body.appendChild(canvas);
    try {
      renderer.dispose();
      expect(calls).toEqual([]);
    } finally {
      canvas.remove();
    }
  });

  it('does not throw when the context has no WEBGL_lose_context extension', () => {
    const renderer = new WebGL2DRenderer(document.createElement('canvas'));
    (renderer as unknown as { gl: unknown }).gl = {
      getExtension: () => null,
      deleteVertexArray: () => undefined,
    };
    expect(() => renderer.dispose()).not.toThrow();
  });

  it('is safe to dispose twice', () => {
    const { renderer, calls } = disposeHarness();
    renderer.dispose();
    renderer.dispose();
    expect(calls).toEqual(['loseContext']);
  });
});

describe('WebGL2DRenderer relative-to-centre vertices (plot-engine-31)', () => {
  it('uploads curve vertices relative to the viewport centre in f64 precision', () => {
    const { harness, uploads } = drawHarness();
    const internals = harness as unknown as {
      updateViewMatrix(viewport: { xMin: number; xMax: number; yMin: number; yMax: number }): void;
      relativeViewMatrix: Float32Array | null;
    };
    // x ~ 1000 over a width of 1e-4: an absolute f32 vertex has a spacing of
    // 6.1e-5 there and would collapse the 1e-7 sample steps onto a few values.
    internals.updateViewMatrix({ xMin: 1000 - 5e-5, xMax: 1000 + 5e-5, yMin: -5e-5, yMax: 5e-5 });
    harness.renderParametricCurve(
      (t) => 1000 + t,
      (t) => t,
      { min: -5e-5, max: 5e-5 },
    );

    const vertices = uploads[uploads.length - 1]!;
    const xs = Array.from(vertices.filter((_, k) => k % 2 === 0));
    expect(Math.max(...xs.map(Math.abs))).toBeLessThanOrEqual(5e-5 * (1 + 1e-6));
    expect(new Set(xs).size).toBeGreaterThan(500);
    // The matrix used with these vertices only scales: no translation column.
    expect(internals.relativeViewMatrix![12]).toBe(0);
    expect(internals.relativeViewMatrix![0]).toBeCloseTo(2 / 1e-4, 0);
  });

  it('keeps the translating matrix for the polar-line shader', () => {
    const { harness } = drawHarness();
    harness.renderPolar({
      type: '2d-polar',
      functions: [],
      thetaRange: { min: 0, max: 2 * Math.PI },
      rRange: { min: 0, max: 4 },
      center: { x: 1, y: 0 },
    } as unknown as Plot2DPolarConfig);
    // viewMatrix keeps its offset (-3/16): (r, theta) -> (x, y) happens in the
    // shader in absolute coordinates.
    expect(harness.viewMatrix![12]).toBeCloseTo(-3 / 16, 6);
  });
});

describe('WebGL2DRenderer memory metric (plot-engine-44)', () => {
  it('reports the bytes the buffer holds, not the sum of its uploads', () => {
    const { harness, uploads } = drawHarness();
    for (const n of [4, 2]) {
      harness.renderVectorField({
        type: '2d-vector-field',
        field: { x: () => 1, y: () => 0 },
        viewport: { xMin: 0, xMax: 4, yMin: 0, yMax: 4 },
        resolution: { x: n, y: n },
      } as unknown as Plot2DVectorFieldConfig);
    }

    expect(uploads).toHaveLength(2);
    expect(uploads[0]!.byteLength).not.toBe(uploads[1]!.byteLength);
    // Both frames go through the one pooled buffer, which now holds the last upload.
    expect((harness as unknown as Metrics).getMetrics().memoryUsage).toBe(uploads[1]!.byteLength);
  });
});

interface Metrics {
  getMetrics(): { memoryUsage: number };
}

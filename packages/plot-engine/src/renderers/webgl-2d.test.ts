/**
 * Tests for WebGL2DRenderer's drawing: each run of defined samples must be
 * stroked as its own instanced strip range, so a gap where the function is
 * undefined is never bridged (plot-engine-09); every line is an instanced
 * thick-line draw (plot-engine-18) in the shared theme's colours, with user
 * colours verbatim (plot-engine-29).
 *
 * The draw helpers need only a WebGL2 context, a shader cache and a buffer
 * pool, so the tests install recording stand-ins for those three instead of
 * initialising a real context. An instanced draw is recorded as a strip (an
 * instance stride of one point) or a list (a stride of two points) over the
 * `[first, first + count)` points of the uploaded buffer.
 */

import { describe, expect, it, vi } from 'vitest';
import { type PlotThemeSpec, resolveTheme } from '../scene/theme';
import type {
  AxisConfig,
  Plot2DCartesianConfig,
  Plot2DParametricConfig,
  Plot2DPolarConfig,
  Plot2DVectorFieldConfig,
  Viewport,
} from '../types/index';
import { WebGL2DRenderer } from './webgl-2d';

interface StripRecord {
  first: number;
  count: number;
}

type PlainViewport = Omit<Viewport, 'zMin' | 'zMax'>;

interface DrawHarness {
  renderPolarFunction(
    fn: (theta: number) => number,
    thetaRange: { min: number; max: number },
  ): void;
  renderParametric(config: Plot2DParametricConfig): void;
  renderParametricCurve(
    xFn: (t: number) => number,
    yFn: (t: number) => number,
    tRange: { min: number; max: number },
    viewport: PlainViewport,
  ): void;
  renderVectorField(config: Plot2DVectorFieldConfig): void;
  renderPolar(config: Plot2DPolarConfig): void;
  renderGrid(config: Plot2DCartesianConfig): void;
  updateViewMatrix(viewport: PlainViewport): void;
  relativeViewMatrix: Float32Array | null;
  viewCenter: { x: number; y: number };
  metrics: { drawCalls: number };
  gl: unknown;
  shaderCache: unknown;
  bufferPool: unknown;
}

function drawHarness(): {
  renderer: WebGL2DRenderer;
  harness: DrawHarness;
  strips: StripRecord[];
  lists: StripRecord[];
  uploads: Float32Array[];
  compiled: string[];
  events: string[];
  viewports: number[][];
  colors: { uniform: string; rgba: number[] }[];
  widths: number[];
  clears: number[][];
  lineWidthCalls: number[];
} {
  const strips: StripRecord[] = [];
  const lists: StripRecord[] = [];
  const uploads: Float32Array[] = [];
  const compiled: string[] = [];
  const events: string[] = [];
  const viewports: number[][] = [];
  const colors: { uniform: string; rgba: number[] }[] = [];
  const widths: number[] = [];
  const clears: number[][] = [];
  const lineWidthCalls: number[] = [];
  const TRIANGLES = 4;
  const POINT_BYTES = 8;
  // The pointer of a_p0 (location 0) as last set: [stride, offset] in bytes.
  let p0Pointer: [number, number] = [0, 0];

  // Any WebGL method is a no-op except the ones the assertions read.
  const gl = new Proxy(
    {
      TRIANGLES,
      ARRAY_BUFFER: 0x8892,
      DYNAMIC_DRAW: 0x88e8,
      FLOAT: 0x1406,
      COLOR_BUFFER_BIT: 0x4000,
      createVertexArray: () => ({}),
      isBuffer: () => true,
      bufferData: (_target: number, data: Float32Array) => {
        uploads.push(data.slice());
      },
      vertexAttribPointer: (
        location: number,
        _size: number,
        _type: number,
        _normalized: boolean,
        stride: number,
        offset: number,
      ) => {
        if (location === 0) p0Pointer = [stride, offset];
      },
      drawArrays: () => {
        events.push('draw');
      },
      drawArraysInstanced: (mode: number, _first: number, count: number, instances: number) => {
        events.push('draw');
        if (mode !== TRIANGLES || count !== 6) return;
        const [stride, offset] = p0Pointer;
        const first = offset / POINT_BYTES;
        if (stride === POINT_BYTES) strips.push({ first, count: instances + 1 });
        if (stride === 2 * POINT_BYTES) lists.push({ first, count: instances * 2 });
      },
      uniform4f: (location: { name: string }, ...rgba: number[]) => {
        colors.push({ uniform: location.name, rgba });
      },
      uniform1f: (location: { name: string }, value: number) => {
        if (location.name === 'u_lineWidth') widths.push(value);
      },
      clearColor: (...rgba: number[]) => {
        clears.push(rgba);
      },
      lineWidth: (width: number) => {
        lineWidthCalls.push(width);
      },
      viewport: (...args: number[]) => {
        viewports.push(args);
      },
    } as Record<string | symbol, unknown>,
    {
      get: (target, key) => (key in target ? target[key] : () => undefined),
    },
  );

  const uniformNames = ['u_matrix', 'u_color', 'u_resolution', 'u_lineWidth', 'u_feather'];
  const program = {
    program: {},
    attributes: new Map([
      ['a_p0', 0],
      ['a_p1', 1],
      ['a_position', 2],
    ]),
    uniforms: new Map(uniformNames.map((name) => [name, { name }])),
  };

  const canvas = document.createElement('canvas');
  canvas.width = 800;
  canvas.height = 600;
  const renderer = new WebGL2DRenderer(canvas);
  const harness = renderer as unknown as DrawHarness;
  harness.gl = gl;
  harness.shaderCache = {
    compile: (name: string) => {
      compiled.push(name);
      return program;
    },
  };
  // One pooled buffer is handed out again after each release, as the real pool does.
  const pooled = { buffer: {} };
  harness.bufferPool = {
    acquire: () => pooled,
    release: () => undefined,
    cleanup: () => undefined,
  };
  return {
    renderer,
    harness,
    strips,
    lists,
    uploads,
    compiled,
    events,
    viewports,
    colors,
    widths,
    clears,
    lineWidthCalls,
  };
}

function axis(majorStep: number): AxisConfig {
  return {
    label: '',
    min: 0,
    max: 1,
    scale: 'linear',
    grid: { enabled: true, majorStep, color: '#ffffff', opacity: 1 },
    ticks: { enabled: false, format: String },
  };
}

function cartesian(
  viewport: PlainViewport,
  xStep: number,
  yStep = xStep,
  functions: Plot2DCartesianConfig['functions'] = [],
): Plot2DCartesianConfig {
  return {
    type: '2d-cartesian',
    functions,
    viewport,
    xAxis: axis(xStep),
    yAxis: axis(yStep),
  };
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
    // Vertices are Cartesian points of the unit circle (view centre at the
    // origin), so atan2 recovers theta on [0, 3].
    const thetaAt = (k: number) => Math.atan2(vertices[k * 2 + 1]!, vertices[k * 2]!);
    const [a, b] = strips as [StripRecord, StripRecord];
    // Each strip stays on one side of the gap.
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
      { xMin: -2, xMax: 2, yMin: -3, yMax: 3 },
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
  it('strokes every arrow in one instanced line-list draw', () => {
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

    const m = harness.relativeViewMatrix!;
    // x half-width 4 * 4/3 -> scale 3/16; y half-width 4 -> scale 1/4.
    expect(m[0]).toBeCloseTo(3 / 16, 6);
    expect(m[5]).toBeCloseTo(1 / 4, 6);
    // The frame is centred on the pan centre (1, 0).
    expect(harness.viewCenter).toEqual({ x: 1, y: 0 });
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
    // x ~ 1000 over a width of 1e-4: an absolute f32 vertex has a spacing of
    // 6.1e-5 there and would collapse the 1e-7 sample steps onto a few values.
    const viewport = { xMin: 1000 - 5e-5, xMax: 1000 + 5e-5, yMin: -5e-5, yMax: 5e-5 };
    harness.updateViewMatrix(viewport);
    harness.renderParametricCurve(
      (t) => 1000 + t,
      (t) => t,
      { min: -5e-5, max: 5e-5 },
      viewport,
    );

    const vertices = uploads[uploads.length - 1]!;
    const xs = Array.from(vertices.filter((_, k) => k % 2 === 0));
    expect(Math.max(...xs.map(Math.abs))).toBeLessThanOrEqual(5e-5 * (1 + 1e-6));
    expect(new Set(xs).size).toBeGreaterThan(500);
    // The matrix used with these vertices only scales: no translation column.
    expect(harness.relativeViewMatrix![12]).toBe(0);
    expect(harness.relativeViewMatrix![0]).toBeCloseTo(2 / 1e-4, 0);
  });

  it('converts polar curves to Cartesian on the CPU, relative to the centre', () => {
    const { harness, uploads, compiled } = drawHarness();
    // A window of radius 1e-4 around (1000, 0) on the circle r = 1000: in
    // absolute f32 the points would be (1000, theta) pairs, |x| = 1000.
    harness.renderPolar({
      type: '2d-polar',
      functions: [{ fn: () => 1000 }],
      thetaRange: { min: -1e-7, max: 1e-7 },
      rRange: { min: 0, max: 1e-4 },
      center: { x: 1000, y: 0 },
    } as unknown as Plot2DPolarConfig);

    const vertices = uploads[uploads.length - 1]!;
    const values = Array.from(vertices);
    expect(values.length).toBeGreaterThan(0);
    expect(values.every((v) => Math.abs(v) < 1)).toBe(true);
    // y = 1000 sin(theta) spans [-1e-4, 1e-4]; f32 keeps the samples apart.
    const ys = values.filter((_, k) => k % 2 === 1);
    expect(new Set(ys).size).toBeGreaterThan(500);
    expect(Math.max(...ys)).toBeCloseTo(1e-4, 9);
    expect(compiled).not.toContain('polar-line');
    expect(compiled).toContain('line');
    // Drawn with the scale-only matrix.
    expect(harness.relativeViewMatrix![12]).toBe(0);
  });
});

describe('WebGL2DRenderer grid bounds (plot-engine-10)', () => {
  // Two axes x (≤ 200 + 1 lines) x 2 vertices x 2 floats.
  const GRID_FLOAT_BOUND = 2 * 201 * 2 * 2;

  it.each([
    ['0', 0],
    ['NaN', Number.NaN],
    ['-1', -1],
  ])('draws a bounded nice grid for majorStep %s', (_label, step) => {
    const { harness, uploads } = drawHarness();
    const config = cartesian({ xMin: -10, xMax: 10, yMin: -10, yMax: 10 }, step);
    harness.updateViewMatrix(config.viewport);
    harness.renderGrid(config);
    expect(uploads).toHaveLength(1);
    const floats = uploads[0]!.length;
    expect(floats).toBeGreaterThan(0);
    expect(floats).toBeLessThanOrEqual(GRID_FLOAT_BOUND);
  });

  it('caps a step-1 grid over a [-1e5, 1e5] viewport', () => {
    const { harness, uploads } = drawHarness();
    const config = cartesian({ xMin: -1e5, xMax: 1e5, yMin: -1e5, yMax: 1e5 }, 1);
    harness.updateViewMatrix(config.viewport);
    harness.renderGrid(config);
    expect(uploads[0]!.length).toBeGreaterThan(0);
    expect(uploads[0]!.length).toBeLessThanOrEqual(GRID_FLOAT_BOUND);
  });

  it('uses the x axis step for vertical lines and the y axis step for horizontal ones', () => {
    const { harness, uploads } = drawHarness();
    const config = cartesian({ xMin: 0, xMax: 10, yMin: 0, yMax: 10 }, 1, 2);
    harness.updateViewMatrix(config.viewport);
    harness.renderGrid(config);
    const v = uploads[0]!;
    // Pairs of vertices: a vertical line has equal x, a horizontal one equal y.
    let vertical = 0;
    let horizontal = 0;
    for (let k = 0; k < v.length; k += 4) {
      if (v[k] === v[k + 2]) vertical++;
      else if (v[k + 1] === v[k + 3]) horizontal++;
    }
    expect(vertical).toBe(11);
    expect(horizontal).toBe(6);
  });

  it('bounds the parametric grid over a [-1e5, 1e5] viewport', () => {
    const { harness, uploads } = drawHarness();
    harness.renderParametric({
      type: '2d-parametric',
      functions: [],
      tRange: { min: 0, max: 1 },
      viewport: { xMin: -1e5, xMax: 1e5, yMin: -1, yMax: 1 },
    });
    // The grid lines, then the two axis lines in their own draw.
    expect(uploads).toHaveLength(2);
    expect(uploads[0]!.length).toBeLessThanOrEqual(GRID_FLOAT_BOUND);
    expect(uploads[1]!.length).toBe(8);
  });
});

describe('WebGL2DRenderer parametric sampling (plot-engine-20)', () => {
  const viewport = { xMin: -1, xMax: 1, yMin: -1, yMax: 1 };

  it('breaks x = t, y = 1/t at the pole into two draws', () => {
    const { harness, strips } = drawHarness();
    harness.renderParametric({
      type: '2d-parametric',
      functions: [{ x: (t) => t, y: (t) => 1 / t }],
      tRange: { min: -1, max: 1 },
      viewport,
    });
    expect(strips).toHaveLength(2);
  });

  it('refines a corner that falls between uniform samples', () => {
    const { harness, uploads } = drawHarness();
    // A V with its tip at t = 0.0005, inside the uniform cell [0, 0.002].
    harness.renderParametric({
      type: '2d-parametric',
      functions: [{ x: (t) => t, y: (t) => 1000 * Math.abs(t - 0.0005) - 0.5 }],
      tRange: { min: -1, max: 1 },
      viewport,
    });
    const vertices = uploads[uploads.length - 1]!;
    const xs = Array.from(vertices.filter((_, k) => k % 2 === 0));
    expect(xs.length).toBeGreaterThan(1001);
    expect(xs.some((x) => x > 1e-5 && x < 0.002 - 1e-5)).toBe(true);
  });
});

describe('WebGL2DRenderer frame export (plot-engine-05, plot-engine-46)', () => {
  it('requests a context without preserveDrawingBuffer or desynchronized', async () => {
    const canvas = document.createElement('canvas');
    const requests: { id: string; options: unknown }[] = [];
    vi.spyOn(canvas, 'getContext').mockImplementation(((id: string, options?: unknown) => {
      requests.push({ id, options });
      return null;
    }) as HTMLCanvasElement['getContext']);
    await expect(new WebGL2DRenderer(canvas).initialize()).rejects.toThrow(/not supported/);
    expect(requests).toHaveLength(1);
    expect(requests[0]!.id).toBe('webgl2');
    const options = requests[0]!.options as Record<string, unknown>;
    expect(options).not.toHaveProperty('preserveDrawingBuffer');
    expect(options).not.toHaveProperty('desynchronized');
  });

  it('throws before any render', () => {
    const { renderer } = drawHarness();
    const ctx = { drawImage: vi.fn() } as unknown as CanvasRenderingContext2D;
    expect(() => renderer.drawFrameInto(ctx, 10, 10)).toThrow('webgl2: nothing rendered yet');
  });

  it('re-renders the last config and copies it in the same task', () => {
    const { renderer, events } = drawHarness();
    renderer.render(
      cartesian({ xMin: -1, xMax: 1, yMin: -1, yMax: 1 }, 0.5, 0.5, [{ fn: (x) => x }]),
    );
    events.length = 0;

    const drawImage = vi.fn(() => {
      events.push('drawImage');
    });
    const ctx = { drawImage } as unknown as CanvasRenderingContext2D;
    // drawFrameInto is synchronous: the copy is recorded before it returns.
    renderer.drawFrameInto(ctx, 320, 240);

    expect(events.at(-1)).toBe('drawImage');
    expect(events.filter((e) => e === 'draw').length).toBeGreaterThan(0);
    expect(events.indexOf('draw')).toBeLessThan(events.indexOf('drawImage'));
    expect(drawImage).toHaveBeenCalledExactlyOnceWith(renderer.canvas, 0, 0, 320, 240);
  });
});

describe('WebGL2DRenderer.resize (plot-engine-25)', () => {
  it('sizes the backing store in device pixels and leaves the CSS box alone', () => {
    const { renderer, viewports } = drawHarness();
    renderer.resize(400, 300, 2);
    expect(renderer.canvas.width).toBe(800);
    expect(renderer.canvas.height).toBe(600);
    expect(viewports).toEqual([[0, 0, 800, 600]]);
    expect(renderer.canvas.style.width).toBe('');
    expect(renderer.canvas.style.height).toBe('');
  });

  it('never sizes the backing store below one pixel', () => {
    const { renderer } = drawHarness();
    renderer.resize(0.2, 0, 1);
    expect(renderer.canvas.width).toBe(1);
    expect(renderer.canvas.height).toBe(1);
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

describe('WebGL2DRenderer theme and line widths (plot-engine-18, plot-engine-29)', () => {
  const viewport = { xMin: -1, xMax: 1, yMin: -1, yMax: 1 };

  it('draws a user colour verbatim, not brightened', () => {
    const { renderer, colors } = drawHarness();
    renderer.render(
      cartesian(viewport, 0.5, 0.5, [
        { fn: (x) => x, style: { line: { color: '#808080', width: 2 } } },
      ]),
    );
    const curve = colors.at(-1)!;
    expect(curve.uniform).toBe('u_color');
    expect(curve.rgba).toEqual([128 / 255, 128 / 255, 128 / 255, 1]);
  });

  it('draws a series without a colour in the theme palette colour', () => {
    const { renderer, colors } = drawHarness();
    renderer.render(cartesian(viewport, 0.5, 0.5, [{ fn: (x) => x }, { fn: (x) => -x }]));
    const palette = resolveTheme({}).palette;
    const hex = (rgba: number[]) =>
      `#${rgba
        .slice(0, 3)
        .map((c) =>
          Math.round(c * 255)
            .toString(16)
            .padStart(2, '0'),
        )
        .join('')}`;
    expect(colors.slice(-2).map((c) => hex(c.rgba))).toEqual([palette[0], palette[1]]);
  });

  it.each(['dark', 'light'] as const)('clears to the %s theme background', (theme) => {
    const { renderer, clears } = drawHarness();
    renderer.render({ ...cartesian(viewport, 0.5), theme });
    const { r, g, b, a } = resolveTheme({ theme }).background;
    expect(clears).toEqual([[r, g, b, a]]);
  });

  it('strokes with instanced quads at the style width and never calls gl.lineWidth', () => {
    const { renderer, events, widths, lineWidthCalls, strips } = drawHarness();
    renderer.render(
      cartesian(viewport, 0.5, 0.5, [
        { fn: (x) => x, style: { line: { color: '#fff', width: 4 } } },
      ]),
    );
    expect(lineWidthCalls).toEqual([]);
    expect(events.length).toBeGreaterThan(0);
    expect(strips.length).toBeGreaterThan(0);
    // Grid 1 px, axes 1.5 px, then the curve at its own width.
    expect(widths).toEqual([1, 1.5, 4]);
  });
  const SPEC: PlotThemeSpec = {
    scheme: 'dark',
    paper: 'rgb(250, 128, 0)',
    grid: 'rgb(1, 1, 1)',
    gridMajor: 'rgb(2, 2, 2)',
    axisInk: 'rgb(3, 3, 3)',
    labelInk: 'rgb(4, 4, 4)',
    series: ['rgb(0, 0, 255)', 'rgb(0, 255, 0)'],
    fonts: { sans: 'serif', mono: 'monospace' },
  };

  it('clears to the paper of a theme object and draws axes and series in its colours (ruling 98)', () => {
    const { renderer, clears, colors } = drawHarness();
    renderer.render({
      ...cartesian(viewport, 0.5, 0.5, [{ fn: (x) => x }, { fn: (x) => -x }]),
      theme: SPEC,
    });
    expect(clears).toEqual([[250 / 255, 128 / 255, 0, 1]]);
    expect(colors.map((c) => c.rgba)).toContainEqual([3 / 255, 3 / 255, 3 / 255, 1]);
    expect(colors.slice(-2).map((c) => c.rgba)).toEqual([
      [0, 0, 1, 1],
      [0, 1, 0, 1],
    ]);
  });

  it('draws a dashed series as one line list of butt-cap dashes in CSS pixels, with no strip (ruling 98)', () => {
    const { renderer, strips, uploads } = drawHarness();
    renderer.render(
      cartesian(viewport, 0.5, 0.5, [
        { fn: () => 0, style: { line: { color: '#ffffff', width: 2, dash: [6, 3] } } },
      ]),
    );
    expect(strips).toEqual([]);
    // 800 CSS px across [-1, 1] (400 px per unit): 89 dashes of 6 px every 9 px, each
    // trimmed by the 1 px cap radius at both ends, so 4 px of segment per dash.
    const curve = uploads.at(-1)!;
    let drawn = 0;
    for (let i = 0; i + 3 < curve.length; i += 4) {
      drawn += Math.hypot(curve[i + 2]! - curve[i]!, curve[i + 3]! - curve[i + 1]!) * 400;
    }
    expect(drawn).toBeCloseTo(89 * 4, 1);
  });

  it('dashes only the visible part of a dashed series that leaves the frame (1e12 x^2)', () => {
    const { renderer, uploads } = drawHarness();
    const t0 = performance.now();
    renderer.render(
      cartesian(viewport, 0.5, 0.5, [
        {
          fn: (x: number) => 1e12 * x ** 2,
          style: { line: { color: '#ffffff', width: 2, dash: [2, 3] } },
        },
      ]),
    );
    expect(performance.now() - t0).toBeLessThan(1000);
    const curve = uploads.at(-1)!;
    expect(curve.length).toBeGreaterThan(0);
    for (let i = 1; i < curve.length; i += 2) expect(Math.abs(curve[i]!)).toBeLessThanOrEqual(1.01);
  });
});

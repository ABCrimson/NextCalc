import { describe, expect, it, vi } from 'vitest';
import { type PlotThemeSpec, resolveTheme } from '../scene/theme';
import type {
  AxisConfig,
  Plot2DCartesianConfig,
  Plot2DParametricConfig,
  Plot2DPolarConfig,
} from '../types/index';
import { parseColor } from '../utils/color';
import { CartesianSampleCache } from '../utils/sample-cache';
import { Canvas2DRenderer } from './canvas-2d';

/** A 2D context stand-in that records the path points of every polar stroke. */
function recordingContext() {
  const points: Array<[number, number]> = [];
  const ctx = new Proxy(
    {
      moveTo: (x: number, y: number) => points.push([x, y]),
      lineTo: (x: number, y: number) => points.push([x, y]),
      measureText: () => ({ width: 0 }),
    } as Record<string | symbol, unknown>,
    {
      get: (target, key) => (key in target ? target[key] : () => undefined),
      set: () => true,
    },
  );
  return { ctx: ctx as unknown as CanvasRenderingContext2D, points };
}

describe('Canvas2DRenderer polar aspect (plot-engine-17)', () => {
  it('draws the unit circle round on a 4:3 canvas', async () => {
    const { ctx, points } = recordingContext();
    const canvas = {
      width: 800,
      height: 600,
      getContext: () => ctx,
    } as unknown as HTMLCanvasElement;
    const renderer = new Canvas2DRenderer(canvas);
    await renderer.initialize();

    renderer.render({
      type: '2d-polar',
      functions: [{ fn: () => 1 }],
      thetaRange: { min: 0, max: 2 * Math.PI },
      rRange: { min: 0, max: 2 },
    } as unknown as Plot2DPolarConfig);

    // Both axes show 4 math units across their shorter side: 150 px per unit.
    // The curve is the last 721 path points (after the axes).
    const curve = points.slice(-721);
    const east = curve[0]!;
    const north = curve[180]!;
    expect(east[0]).toBeCloseTo(400 + 150, 6);
    expect(east[1]).toBeCloseTo(300, 6);
    expect(north[0]).toBeCloseTo(400, 6);
    expect(north[1]).toBeCloseTo(300 - 150, 6);
  });
});

describe('Canvas2DRenderer cartesian sampling view (plot-engine-19)', () => {
  it('samples y = f(x) against the visible y-range and the canvas size', async () => {
    const { ctx } = recordingContext();
    const canvas = {
      width: 800,
      height: 600,
      getContext: () => ctx,
    } as unknown as HTMLCanvasElement;
    const renderer = new Canvas2DRenderer(canvas);
    await renderer.initialize();
    const get = vi.spyOn(CartesianSampleCache.prototype, 'get');

    const axis: AxisConfig = {
      label: '',
      min: -5,
      max: 5,
      scale: 'linear',
      grid: { enabled: false, majorStep: 1, color: '#ffffff', opacity: 0.1 },
      ticks: { enabled: false, format: String },
    };
    const fn = (x: number) => x * x;
    const config: Plot2DCartesianConfig = {
      type: '2d-cartesian',
      functions: [{ fn }],
      viewport: { xMin: -5, xMax: 5, yMin: -2, yMax: 30 },
      xAxis: axis,
      yAxis: axis,
    };
    renderer.render(config);

    // No CSS layout in the stand-in canvas, so the backing size is the pixel size.
    expect(get).toHaveBeenCalledWith(fn, -5, 5, { yMin: -2, yMax: 30, width: 800, height: 600 });
  });
});

/** A 2D context stand-in that records path calls, strokes and drawImage calls. */
function pathRecorder() {
  const log: Array<{ op: string; args: unknown[] }> = [];
  const ctx = new Proxy({} as Record<string | symbol, unknown>, {
    get: (_target, key) =>
      typeof key === 'string'
        ? (...args: unknown[]) => {
            log.push({ op: key, args });
            return key === 'measureText' ? { width: 0 } : undefined;
          }
        : undefined,
    set: () => true,
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, log };
}

async function rendererWith(width = 800, height = 600) {
  const { ctx, log } = pathRecorder();
  const canvas = { width, height, getContext: () => ctx } as unknown as HTMLCanvasElement;
  const renderer = new Canvas2DRenderer(canvas);
  await renderer.initialize();
  return { renderer, canvas, log };
}

const noGridAxis = (majorStep: number, enabled = true): AxisConfig => ({
  label: '',
  min: -5,
  max: 5,
  scale: 'linear',
  grid: { enabled, majorStep, color: '#ffffff', opacity: 0.1 },
  ticks: { enabled: false, format: String },
});

describe('Canvas2DRenderer grid bounds (plot-engine-10)', () => {
  it('strokes at most 2 * 201 grid lines for a parametric viewport of [-1e5, 1e5]', async () => {
    const { renderer, log } = await rendererWith();
    renderer.render({
      type: '2d-parametric',
      functions: [{ x: (t: number) => t, y: (t: number) => t }],
      tRange: { min: 0, max: 1 },
      viewport: { xMin: -1e5, xMax: 1e5, yMin: -1e5, yMax: 1e5 },
    } as unknown as Plot2DParametricConfig);

    // The grid pass is the two strokes after the background fill.
    let strokes = 0;
    let gridMoves = 0;
    for (const { op } of log) {
      if (op === 'stroke') {
        strokes++;
        if (strokes === 2) break;
      } else if (op === 'moveTo') gridMoves++;
    }
    expect(strokes).toBe(2);
    expect(gridMoves).toBeLessThanOrEqual(2 * 201);
  });

  it.each([0, Number.NaN, -1])('terminates for a cartesian majorStep of %s', async (step) => {
    const { renderer, log } = await rendererWith();
    renderer.render({
      type: '2d-cartesian',
      functions: [],
      viewport: { xMin: -5, xMax: 5, yMin: -5, yMax: 5 },
      xAxis: noGridAxis(step),
      yAxis: noGridAxis(step),
    } as unknown as Plot2DCartesianConfig);
    expect(log.filter(({ op }) => op === 'moveTo').length).toBeLessThanOrEqual(2 * 201 + 2);
  });
});

describe('Canvas2DRenderer simple grid density (plot-engine-10)', () => {
  it('strokes at most 2 * 10 grid lines for a parametric viewport of [-5, 5]', async () => {
    const { renderer, log } = await rendererWith();
    renderer.render({
      type: '2d-parametric',
      functions: [{ x: (t: number) => t, y: (t: number) => t }],
      tRange: { min: 0, max: 1 },
      viewport: { xMin: -5, xMax: 5, yMin: -5, yMax: 5 },
    } as unknown as Plot2DParametricConfig);
    let strokes = 0;
    let gridMoves = 0;
    for (const { op } of log) {
      if (op === 'stroke') {
        strokes++;
        if (strokes === 2) break;
      } else if (op === 'moveTo') gridMoves++;
    }
    expect(strokes).toBe(2);
    expect(gridMoves).toBeLessThanOrEqual(2 * 10);
  });

  it('terminates with at most 2 * 201 tick labels for majorStep 0', async () => {
    const { renderer, log } = await rendererWith();
    const axis = (): AxisConfig => ({
      ...noGridAxis(0, false),
      ticks: { enabled: true, format: String },
    });
    renderer.render({
      type: '2d-cartesian',
      functions: [],
      viewport: { xMin: -5, xMax: 5, yMin: -5, yMax: 5 },
      xAxis: axis(),
      yAxis: axis(),
    } as unknown as Plot2DCartesianConfig);
    const labels = log.filter(({ op }) => op === 'fillText').length;
    expect(labels).toBeGreaterThan(0);
    expect(labels).toBeLessThanOrEqual(2 * 201);
  });
});

describe('Canvas2DRenderer resize (plot-engine-25)', () => {
  it('sets the backing store from css size times dpr and never writes style', async () => {
    const style = new Proxy({}, { set: () => expect.unreachable('canvas.style written') });
    const { ctx } = pathRecorder();
    const canvas = {
      width: 1,
      height: 1,
      style,
      getContext: () => ctx,
    } as unknown as HTMLCanvasElement;
    const renderer = new Canvas2DRenderer(canvas);
    renderer.resize(400, 300, 2);
    expect(canvas.width).toBe(800);
    expect(canvas.height).toBe(600);
    renderer.resize(0, 0, 1.5);
    expect(canvas.width).toBe(1);
    expect(canvas.height).toBe(1);
  });
});

describe('Canvas2DRenderer drawFrameInto (plot-engine-05)', () => {
  it('throws before any render', async () => {
    const { renderer } = await rendererWith();
    const { ctx } = pathRecorder();
    expect(() => renderer.drawFrameInto(ctx, 100, 50)).toThrow('canvas2d: nothing rendered yet');
  });

  it('re-renders the last config, then draws the canvas into the target', async () => {
    const { renderer, canvas, log } = await rendererWith();
    renderer.render({
      type: '2d-polar',
      functions: [{ fn: () => 1 }],
      thetaRange: { min: 0, max: 2 * Math.PI },
      rRange: { min: 0, max: 2 },
    } as unknown as Plot2DPolarConfig);
    const target = pathRecorder();
    const before = log.length;
    renderer.drawFrameInto(target.ctx, 100, 50);
    expect(log.length).toBeGreaterThan(before);
    expect(target.log).toEqual([{ op: 'drawImage', args: [canvas, 0, 0, 100, 50] }]);
  });
});

describe('Canvas2DRenderer parametric sampling (plot-engine-20)', () => {
  it('splits the curve into one subpath per finite run', async () => {
    const { renderer, log } = await rendererWith();
    renderer.render({
      type: '2d-parametric',
      functions: [{ x: (t: number) => t, y: (t: number) => (Math.abs(t) < 0.2 ? Number.NaN : t) }],
      tRange: { min: -1, max: 1 },
      viewport: { xMin: -2, xMax: 2, yMin: -2, yMax: 2 },
    } as unknown as Plot2DParametricConfig);
    const lastStroke = log.map(({ op }) => op).lastIndexOf('stroke');
    let moves = 0;
    for (let i = lastStroke - 1; i >= 0 && log[i]!.op !== 'beginPath'; i--) {
      if (log[i]!.op === 'moveTo') moves++;
    }
    expect(moves).toBe(2);
  });

  it('samples adaptively: refines a corner and emits points in t order', async () => {
    const { renderer, log } = await rendererWith();
    renderer.render({
      type: '2d-parametric',
      functions: [{ x: (t: number) => t, y: (t: number) => Math.abs(t - 0.0001) }],
      tRange: { min: -1, max: 1 },
      viewport: { xMin: -0.01, xMax: 0.01, yMin: -0.01, yMax: 0.01 },
    } as unknown as Plot2DParametricConfig);
    // A uniform 1000-step loop yields exactly 1001 points.
    expect(renderer.getMetrics().pointCount).toBeGreaterThan(1001);
    const lastStroke = log.map(({ op }) => op).lastIndexOf('stroke');
    let begin = lastStroke - 1;
    while (begin >= 0 && log[begin]!.op !== 'beginPath') begin--;
    const xs = log
      .slice(begin + 1, lastStroke)
      .filter(({ op }) => op === 'moveTo' || op === 'lineTo')
      .map(({ args }) => args[0] as number);
    expect(xs.length).toBeGreaterThan(1001);
    for (let i = 1; i < xs.length; i++) expect(xs[i]!).toBeGreaterThan(xs[i - 1]!);
  });
});

describe('Canvas2DRenderer theme and line widths (plot-engine-18, plot-engine-29)', () => {
  /** A 2D context stand-in that logs every call and every property write in order. */
  function styleRecorder() {
    const log: Array<{ op: string; value: unknown }> = [];
    const ctx = new Proxy({} as Record<string | symbol, unknown>, {
      get: (_target, key) =>
        typeof key === 'string'
          ? (...args: unknown[]) => {
              log.push({ op: key, value: args });
              return key === 'measureText' ? { width: 0 } : undefined;
            }
          : undefined,
      set: (_target, key, value) => {
        log.push({ op: `set:${String(key)}`, value });
        return true;
      },
    });
    return { ctx: ctx as unknown as CanvasRenderingContext2D, log };
  }

  async function render(config: Plot2DCartesianConfig) {
    const { ctx, log } = styleRecorder();
    const canvas = {
      width: 800,
      height: 600,
      getContext: () => ctx,
    } as unknown as HTMLCanvasElement;
    const renderer = new Canvas2DRenderer(canvas);
    await renderer.initialize();
    renderer.render(config);
    return log;
  }

  const config = (
    functions: Plot2DCartesianConfig['functions'],
    theme?: 'dark' | 'light',
  ): Plot2DCartesianConfig => ({
    type: '2d-cartesian',
    functions,
    viewport: { xMin: -5, xMax: 5, yMin: -5, yMax: 5 },
    xAxis: noGridAxis(1),
    yAxis: noGridAxis(1),
    ...(theme ? { theme } : {}),
  });

  /** The strokeStyle and lineWidth in force at the last stroke(). */
  function lastStroke(log: Array<{ op: string; value: unknown }>) {
    const at = log.map(({ op }) => op).lastIndexOf('stroke');
    const before = log.slice(0, at);
    const style = before.findLast(({ op }) => op === 'set:strokeStyle')!.value as string;
    const width = before.findLast(({ op }) => op === 'set:lineWidth')!.value as number;
    return { style, width };
  }

  it('strokes a user colour verbatim at the style width', async () => {
    const log = await render(
      config([{ fn: (x) => x, style: { line: { color: '#808080', width: 4 } } }]),
    );
    const { style, width } = lastStroke(log);
    expect(parseColor(style)).toEqual({ r: 128 / 255, g: 128 / 255, b: 128 / 255, a: 1 });
    expect(width).toBe(4);
  });

  it('strokes a series without a colour in the theme palette colour, 2 px wide', async () => {
    const log = await render(config([{ fn: (x) => x }]));
    const { style, width } = lastStroke(log);
    expect(parseColor(style)).toEqual(parseColor(resolveTheme({}).palette[0]!));
    expect(width).toBe(2);
  });

  it.each(['dark', 'light'] as const)('clears to the %s theme background', async (theme) => {
    const log = await render(config([], theme));
    const fill = log.find(({ op }) => op === 'set:fillStyle')!.value as string;
    expect(parseColor(fill)).toEqual(resolveTheme({ theme }).background);
    expect(log.find(({ op }) => op === 'fillRect')).toBeDefined();
  });
  const PLEX: PlotThemeSpec = {
    scheme: 'light',
    paper: 'rgb(250, 249, 245)',
    grid: 'rgba(0, 0, 0, 0.07)',
    gridMajor: 'rgba(0, 0, 0, 0.12)',
    axisInk: 'rgb(100, 104, 112)',
    labelInk: 'rgb(90, 94, 102)',
    series: ['rgb(0, 0, 255)'],
    fonts: { sans: '"IBM Plex Sans", sans-serif', mono: '"IBM Plex Mono", monospace' },
  };

  /** An axis with tick labels on and no grid. */
  const tickAxis = (): AxisConfig => ({
    ...noGridAxis(1, false),
    ticks: { enabled: true, format: String },
  });

  it.each([
    ['the dark theme', 'dark', '10px system-ui, sans-serif'],
    ['a theme object', PLEX, '10px "IBM Plex Mono", monospace'],
  ] as const)(
    'draws tick labels in the mono family of %s (ruling 24, T3-3)',
    async (_name, theme, font) => {
      const log = await render({ ...config([]), theme, xAxis: tickAxis(), yAxis: tickAxis() });
      expect(log.filter(({ op }) => op === 'set:font').map(({ value }) => value)).toEqual([font]);
      expect(log.some(({ op }) => op === 'fillText')).toBe(true);
    },
  );

  it('clears to the paper of a theme object and strokes series 1 in its colour', async () => {
    const log = await render({ ...config([{ fn: (x) => x }]), theme: PLEX });
    const fill = log.find(({ op }) => op === 'set:fillStyle')!.value as string;
    expect(parseColor(fill)).toEqual(parseColor('rgb(250, 249, 245)'));
    expect(parseColor(lastStroke(log).style)).toEqual(parseColor('rgb(0, 0, 255)'));
  });

  /** Renders `cfg` after resize(400, 300, dpr) (an 800 x 600 backing store at dpr 2). */
  async function renderAt(dpr: number, cfg: Parameters<Canvas2DRenderer['render']>[0]) {
    const { ctx, log } = styleRecorder();
    const canvas = {
      width: 800,
      height: 600,
      getContext: () => ctx,
    } as unknown as HTMLCanvasElement;
    const renderer = new Canvas2DRenderer(canvas);
    await renderer.initialize();
    renderer.resize(400, 300, dpr);
    renderer.render(cfg);
    return log;
  }

  /** The setLineDash and lineCap calls and the strokes, in order. */
  function dashOps(log: Array<{ op: string; value: unknown }>): string[] {
    return log
      .filter(({ op }) => op === 'setLineDash' || op === 'set:lineCap' || op === 'stroke')
      .map(({ op, value }) => (op === 'stroke' ? op : `${op} ${JSON.stringify(value)}`));
  }

  const dashed = { color: '#ffffff', width: 2, dash: [8, 3, 2, 3] };

  it('dashes a series at its pattern times the device pixel ratio with butt caps, then restores solid', async () => {
    const log = await renderAt(
      2,
      config([{ fn: (x) => x, style: { line: dashed } }, { fn: (x) => -x }]),
    );
    expect(dashOps(log).slice(-5)).toEqual([
      'setLineDash [[16,6,4,6]]',
      'set:lineCap "butt"',
      'stroke',
      'setLineDash [[]]',
      'stroke',
    ]);
  });

  it('dashes polar and parametric series too', async () => {
    const polar = await renderAt(1, {
      type: '2d-polar',
      functions: [{ fn: () => 1, style: { line: dashed } }],
      thetaRange: { min: 0, max: 6 },
      rRange: { min: 0, max: 2 },
    } as unknown as Plot2DPolarConfig);
    const parametric = await renderAt(1, {
      type: '2d-parametric',
      functions: [{ x: (t: number) => t, y: (t: number) => t, style: { line: dashed } }],
      tRange: { min: 0, max: 1 },
      viewport: { xMin: -5, xMax: 5, yMin: -5, yMax: 5 },
    } as unknown as Plot2DParametricConfig);
    for (const log of [polar, parametric]) {
      expect(dashOps(log).slice(-4)).toEqual([
        'setLineDash [[8,3,2,3]]',
        'set:lineCap "butt"',
        'stroke',
        'setLineDash [[]]',
      ]);
    }
  });
});

describe('Canvas2DRenderer edge tick labels (ruling 77)', () => {
  /** Logs each fillText with the textAlign in force; measureText gives 6 px per character. */
  function labelRecorder() {
    const labels: Array<{ text: string; x: number; y: number; align: string }> = [];
    let align = 'start';
    const ctx = new Proxy({} as Record<string | symbol, unknown>, {
      get: (_target, key) => {
        if (key === 'measureText') return (text: string) => ({ width: 6 * text.length });
        if (key === 'fillText') {
          return (text: string, x: number, y: number) => {
            labels.push({ text, x, y, align });
          };
        }
        return typeof key === 'string' ? () => undefined : undefined;
      },
      set: (_target, key, value) => {
        if (key === 'textAlign') align = String(value);
        return true;
      },
    });
    return { ctx: ctx as unknown as CanvasRenderingContext2D, labels };
  }

  it('keeps every tick label inside the canvas when the axes sit on its edges', async () => {
    const { ctx, labels } = labelRecorder();
    const canvas = {
      width: 400,
      height: 300,
      getContext: () => ctx,
    } as unknown as HTMLCanvasElement;
    const renderer = new Canvas2DRenderer(canvas);
    await renderer.initialize();
    const axis = (): AxisConfig => ({
      ...noGridAxis(1),
      ticks: { enabled: true, format: (v: number) => v.toFixed(1) },
    });
    // Both axes sit on the canvas edges: x = 0 at the left, y = 0 at the bottom.
    renderer.render({
      type: '2d-cartesian',
      functions: [],
      viewport: { xMin: 0, xMax: 10, yMin: 0, yMax: 10 },
      xAxis: axis(),
      yAxis: axis(),
    } as unknown as Plot2DCartesianConfig);

    const xLabels = labels.filter((l) => l.align === 'center');
    const yLabels = labels.filter((l) => l.align !== 'center');
    expect(xLabels.map((l) => l.text)).toContain('10.0');
    expect(yLabels.map((l) => l.text)).toContain('10.0');
    for (const { text, x } of xLabels) {
      const half = (6 * text.length) / 2;
      expect(x - half, `x ${text}`).toBeGreaterThanOrEqual(0);
      expect(x + half, `x ${text}`).toBeLessThanOrEqual(400);
    }
    for (const { text, x, y, align } of yLabels) {
      const w = 6 * text.length;
      const left = align === 'right' ? x - w : x;
      expect(left, `y ${text}`).toBeGreaterThanOrEqual(0);
      expect(left + w, `y ${text}`).toBeLessThanOrEqual(400);
      expect(y - 5, `y ${text}`).toBeGreaterThanOrEqual(0); // 10 px font, middle baseline
      expect(y + 5, `y ${text}`).toBeLessThanOrEqual(300);
    }
  });
});

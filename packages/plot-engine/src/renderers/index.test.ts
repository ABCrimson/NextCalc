import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { detectBestBackend } from '../utils/gpu-detection';
import { Canvas2DRenderer } from './canvas-2d';
import { createAndInitBest2DRenderer, createBest2DRenderer } from './index';
import { WebGL2DRenderer } from './webgl-2d';
import { WebGPU2DRenderer } from './webgpu-2d';

vi.mock('../utils/gpu-detection', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../utils/gpu-detection')>()),
  detectBestBackend: vi.fn(),
}));

/** Renderer constructors only store the canvas, so an opaque stand-in suffices. */
function fakeCanvas(): HTMLCanvasElement {
  return {} as HTMLCanvasElement;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('createBest2DRenderer', () => {
  const detect = vi.mocked(detectBestBackend);

  it('returns a WebGPU2DRenderer when the best backend is webgpu', async () => {
    detect.mockResolvedValue('webgpu');
    const canvas = fakeCanvas();

    const renderer = await createBest2DRenderer(canvas);

    expect(renderer).toBeInstanceOf(WebGPU2DRenderer);
    expect(renderer.canvas).toBe(canvas);
  });

  it('returns a WebGL2DRenderer when the best backend is webgl2', async () => {
    detect.mockResolvedValue('webgl2');

    expect(await createBest2DRenderer(fakeCanvas())).toBeInstanceOf(WebGL2DRenderer);
  });

  it('returns a Canvas2DRenderer when no GPU backend is available', async () => {
    detect.mockResolvedValue('canvas2d');

    expect(await createBest2DRenderer(fakeCanvas())).toBeInstanceOf(Canvas2DRenderer);
  });

  it('does not initialize the renderer it returns', async () => {
    detect.mockResolvedValue('webgl2');
    const initialize = vi.spyOn(WebGL2DRenderer.prototype, 'initialize');

    await createBest2DRenderer(fakeCanvas());

    expect(initialize).not.toHaveBeenCalled();
  });
});

describe('createAndInitBest2DRenderer backend order', () => {
  let webgpuInit: ReturnType<typeof vi.spyOn>;
  let webglInit: ReturnType<typeof vi.spyOn>;
  let canvasInit: ReturnType<typeof vi.spyOn>;
  let webgpuDispose: ReturnType<typeof vi.spyOn>;
  let webglDispose: ReturnType<typeof vi.spyOn>;
  let canvasDispose: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    webgpuInit = vi.spyOn(WebGPU2DRenderer.prototype, 'initialize');
    webglInit = vi.spyOn(WebGL2DRenderer.prototype, 'initialize');
    canvasInit = vi.spyOn(Canvas2DRenderer.prototype, 'initialize');
    webgpuDispose = vi.spyOn(WebGPU2DRenderer.prototype, 'dispose').mockImplementation(() => {});
    webglDispose = vi.spyOn(WebGL2DRenderer.prototype, 'dispose').mockImplementation(() => {});
    canvasDispose = vi.spyOn(Canvas2DRenderer.prototype, 'dispose').mockImplementation(() => {});
    // No candidate has taken a canvas context unless a test says so.
    vi.spyOn(WebGPU2DRenderer.prototype, 'hasCanvasContext', 'get').mockReturnValue(false);
    vi.spyOn(WebGL2DRenderer.prototype, 'hasCanvasContext', 'get').mockReturnValue(false);
  });

  it('returns the WebGPU renderer when it initializes', async () => {
    webgpuInit.mockResolvedValue(undefined);
    const canvas = fakeCanvas();

    const renderer = await createAndInitBest2DRenderer(canvas);

    expect(renderer).toBeInstanceOf(WebGPU2DRenderer);
    expect(renderer.canvas).toBe(canvas);
    expect(webglInit).not.toHaveBeenCalled();
    expect(canvasInit).not.toHaveBeenCalled();
    expect(webgpuDispose).not.toHaveBeenCalled();
  });

  it('falls to WebGL2 on the same canvas when WebGPU rejects before taking a context', async () => {
    webgpuInit.mockRejectedValue(new Error('no adapter'));
    webglInit.mockResolvedValue(undefined);
    const canvas = fakeCanvas();
    const createFallbackCanvas = vi.fn(fakeCanvas);

    const renderer = await createAndInitBest2DRenderer(canvas, { createFallbackCanvas });

    expect(renderer).toBeInstanceOf(WebGL2DRenderer);
    expect(renderer.canvas).toBe(canvas);
    expect(createFallbackCanvas).not.toHaveBeenCalled();
    expect(canvasInit).not.toHaveBeenCalled();
    expect(webgpuDispose).toHaveBeenCalledTimes(1);
    expect(webglDispose).not.toHaveBeenCalled();
  });

  it('falls to Canvas2D when WebGPU and WebGL2 both reject without a context', async () => {
    webgpuInit.mockRejectedValue(new Error('no adapter'));
    webglInit.mockRejectedValue(new Error('no webgl2'));
    canvasInit.mockResolvedValue(undefined);
    const canvas = fakeCanvas();

    const renderer = await createAndInitBest2DRenderer(canvas);

    expect(renderer).toBeInstanceOf(Canvas2DRenderer);
    expect(renderer.canvas).toBe(canvas);
    expect(webgpuDispose).toHaveBeenCalledTimes(1);
    expect(webglDispose).toHaveBeenCalledTimes(1);
    expect(canvasDispose).not.toHaveBeenCalled();
  });

  it('rejects naming all three backends and the last error when every backend fails', async () => {
    webgpuInit.mockRejectedValue(new Error('gpu failure'));
    webglInit.mockRejectedValue(new Error('gl failure'));
    canvasInit.mockRejectedValue(new Error('2d failure'));

    const failure = createAndInitBest2DRenderer(fakeCanvas());

    await expect(failure).rejects.toThrow(/WebGPU, WebGL2, Canvas2D/);
    await expect(failure).rejects.toThrow(/2d failure/);
    await expect(failure).rejects.not.toThrow(/gpu failure|gl failure/);
    expect(webgpuDispose).toHaveBeenCalledTimes(1);
    expect(webglDispose).toHaveBeenCalledTimes(1);
    expect(canvasDispose).toHaveBeenCalledTimes(1);
  });

  it('still falls through when a failed candidate cannot be disposed', async () => {
    webgpuInit.mockRejectedValue(new Error('no adapter'));
    webgpuDispose.mockImplementation(() => {
      throw new Error('dispose failed');
    });
    webglInit.mockResolvedValue(undefined);

    const renderer = await createAndInitBest2DRenderer(fakeCanvas());

    expect(renderer).toBeInstanceOf(WebGL2DRenderer);
    expect(webgpuDispose).toHaveBeenCalledTimes(1);
  });
});

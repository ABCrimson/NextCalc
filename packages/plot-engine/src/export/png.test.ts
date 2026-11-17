/**
 * Tests for PNG export functionality
 * @module export/png.test
 *
 * exportToPNG and downloadAsPNG take an IRenderer and copy its frame through
 * IRenderer.drawFrameInto into an export canvas with a 2D context and toBlob.
 * We exercise:
 *   - parameter validation / option defaults (scale, transparent, backgroundColor)
 *   - the frame copy: drawFrameInto receives the scaled export context, after
 *     the background fill (plot-engine-05: never drawImage the live canvas)
 *   - the downloadAsPNG filename normalisation logic (same pattern as csv/svg)
 *   - error propagation when the canvas context is unavailable, or toBlob fails
 *
 * We intentionally do NOT mock deep WebGL/canvas rendering; the tests use a
 * lightweight stub that satisfies the interface surface the code touches.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ExportPNGOptions, IRenderer } from '../types/index';
import { downloadAsPNG, exportToPNG } from './png';

// ---------------------------------------------------------------------------
// Canvas stub factory
// ---------------------------------------------------------------------------

/** The 2D-context stub handed out by a canvas stub, with the order of its calls. */
interface ContextStub {
  fillStyle: string | CanvasGradient | CanvasPattern;
  fillRect: ReturnType<typeof vi.fn>;
  scale: ReturnType<typeof vi.fn>;
  drawImage: ReturnType<typeof vi.fn>;
  calls: string[];
}

const contexts = new WeakMap<HTMLCanvasElement, ContextStub>();

/** The context stub of a canvas stub (the object its getContext('2d') returns). */
function ctxOf(canvas: HTMLCanvasElement): ContextStub {
  const ctx = contexts.get(canvas);
  if (!ctx) throw new Error('not a canvas stub');
  return ctx;
}

/**
 * Returns a fake HTMLCanvasElement whose getContext('2d') returns a minimal
 * CanvasRenderingContext2D stub. The fake toBlob synchronously invokes its
 * callback with a real Blob (so URL.createObjectURL works unmodified).
 */
function makeCanvasStub(
  options: { failContext?: boolean; blobFails?: boolean; blobType?: string } = {},
): HTMLCanvasElement {
  const ctxStub: ContextStub = {
    fillStyle: '',
    fillRect: vi.fn(),
    scale: vi.fn(),
    drawImage: vi.fn(),
    calls: [],
  };
  ctxStub.fillRect.mockImplementation(() => {
    ctxStub.calls.push('fillRect');
  });
  ctxStub.scale.mockImplementation(() => {
    ctxStub.calls.push('scale');
  });

  const canvasStub = {
    width: 0,
    height: 0,
    getContext: vi.fn((type: string) => {
      if (type === '2d' && !options.failContext) return ctxStub;
      return null;
    }),
    toBlob: vi.fn((callback: (blob: Blob | null) => void, type?: string) => {
      if (options.blobFails) {
        callback(null);
        return;
      }
      callback(new Blob(['fake-png-bytes'], { type: options.blobType ?? type ?? 'image/png' }));
    }),
    style: { cursor: '' },
  } as unknown as HTMLCanvasElement;
  contexts.set(canvasStub, ctxStub);

  return canvasStub;
}

/** A fake renderer whose drawFrameInto records its arguments and draws. */
function makeRendererStub() {
  const canvas = makeCanvasStub();
  const drawFrameInto = vi.fn((ctx: CanvasRenderingContext2D, width: number, height: number) => {
    // Context stubs record their call order; a real context has no `calls`
    if ('calls' in ctx && Array.isArray(ctx.calls)) ctx.calls.push('drawFrameInto');
    ctx.drawImage(canvas, 0, 0, width, height);
  });
  const renderer = {
    backend: 'webgpu' as const,
    canvas,
    initialize: async () => {},
    render: () => {},
    resize: () => {},
    drawFrameInto,
    dispose: () => {},
    [Symbol.dispose]: () => {},
    getMetrics: () => ({
      initTime: 0,
      renderTime: 0,
      frameTime: 0,
      fps: 0,
      memoryUsage: 0,
      pointCount: 0,
      drawCalls: 0,
    }),
  } satisfies IRenderer;
  return renderer;
}

/**
 * Overrides document.createElement so that any <canvas> element created by
 * the export functions returns our stub instead.
 */
function patchCreateElement(
  canvasOverride: HTMLCanvasElement,
  linkClickSpy?: () => void,
): () => void {
  const originalCreate = document.createElement.bind(document);

  document.createElement = (tag: string) => {
    if (tag === 'canvas') return canvasOverride;
    const el = originalCreate(tag);
    if (tag === 'a' && linkClickSpy) {
      el.click = linkClickSpy;
    }
    return el;
  };

  return () => {
    document.createElement = originalCreate;
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// exportToPNG — option defaults and parameter handling
// ---------------------------------------------------------------------------

describe('exportToPNG', () => {
  it('should return a blob object URL string', async () => {
    const renderer = makeRendererStub();
    const exportCanvas = makeCanvasStub();
    const restore = patchCreateElement(exportCanvas);

    try {
      const result = await exportToPNG(renderer, { width: 100, height: 100 });
      expect(typeof result).toBe('string');
      expect(result).toMatch(/^blob:/);
    } finally {
      restore();
    }
  });

  it('should set exportCanvas.width = width * scale (default scale=1)', async () => {
    const renderer = makeRendererStub();
    const exportCanvas = makeCanvasStub();
    const restore = patchCreateElement(exportCanvas);

    try {
      await exportToPNG(renderer, { width: 400, height: 300 });
      expect(exportCanvas.width).toBe(400);
      expect(exportCanvas.height).toBe(300);
    } finally {
      restore();
    }
  });

  it('should multiply canvas dimensions by the scale factor', async () => {
    const renderer = makeRendererStub();
    const exportCanvas = makeCanvasStub();
    const restore = patchCreateElement(exportCanvas);

    try {
      await exportToPNG(renderer, { width: 200, height: 100, scale: 3 });
      expect(exportCanvas.width).toBe(600);
      expect(exportCanvas.height).toBe(300);
    } finally {
      restore();
    }
  });

  it('should call ctx.scale with the provided scale factor', async () => {
    const renderer = makeRendererStub();
    const exportCanvas = makeCanvasStub();
    const restore = patchCreateElement(exportCanvas);

    try {
      await exportToPNG(renderer, { width: 100, height: 100, scale: 2 });
      const ctx = ctxOf(exportCanvas);
      expect(ctx.scale).toHaveBeenCalledWith(2, 2);
    } finally {
      restore();
    }
  });

  it('should call ctx.fillRect when transparent=false and backgroundColor is provided', async () => {
    const renderer = makeRendererStub();
    const exportCanvas = makeCanvasStub();
    const restore = patchCreateElement(exportCanvas);

    try {
      await exportToPNG(renderer, {
        width: 100,
        height: 100,
        transparent: false,
        backgroundColor: '#ff0000',
      });
      const ctx = ctxOf(exportCanvas);
      expect(ctx.fillRect).toHaveBeenCalledOnce();
    } finally {
      restore();
    }
  });

  it('should NOT call ctx.fillRect when transparent=true', async () => {
    const renderer = makeRendererStub();
    const exportCanvas = makeCanvasStub();
    const restore = patchCreateElement(exportCanvas);

    try {
      await exportToPNG(renderer, {
        width: 100,
        height: 100,
        transparent: true,
        backgroundColor: '#ffffff',
      });
      const ctx = ctxOf(exportCanvas);
      expect(ctx.fillRect).not.toHaveBeenCalled();
    } finally {
      restore();
    }
  });

  it('should NOT call ctx.fillRect when backgroundColor is omitted', async () => {
    const renderer = makeRendererStub();
    const exportCanvas = makeCanvasStub();
    const restore = patchCreateElement(exportCanvas);

    try {
      await exportToPNG(renderer, { width: 100, height: 100 });
      const ctx = ctxOf(exportCanvas);
      expect(ctx.fillRect).not.toHaveBeenCalled();
    } finally {
      restore();
    }
  });

  it('copies the frame through renderer.drawFrameInto with the export context and option size', async () => {
    const renderer = makeRendererStub();
    const exportCanvas = makeCanvasStub();
    const restore = patchCreateElement(exportCanvas);

    try {
      await exportToPNG(renderer, { width: 320, height: 240, scale: 2 });
      const ctx = ctxOf(exportCanvas);
      expect(renderer.drawFrameInto).toHaveBeenCalledOnce();
      expect(renderer.drawFrameInto).toHaveBeenCalledWith(ctx, 320, 240);
      // The export never reads the live canvas itself; only drawFrameInto does
      expect(ctx.drawImage).toHaveBeenCalledOnce();
      expect(ctx.drawImage).toHaveBeenCalledWith(renderer.canvas, 0, 0, 320, 240);
    } finally {
      restore();
    }
  });

  it('fills the background and scales the context before drawing the frame', async () => {
    const renderer = makeRendererStub();
    const exportCanvas = makeCanvasStub();
    const restore = patchCreateElement(exportCanvas);

    try {
      await exportToPNG(renderer, {
        width: 100,
        height: 50,
        scale: 3,
        backgroundColor: '#000000',
      });
      const ctx = ctxOf(exportCanvas);
      expect(ctx.calls).toEqual(['fillRect', 'scale', 'drawFrameInto']);
    } finally {
      restore();
    }
  });

  it('propagates the renderer error when nothing was rendered yet', async () => {
    const renderer = makeRendererStub();
    renderer.drawFrameInto.mockImplementation(() => {
      throw new Error('webgpu: nothing rendered yet');
    });
    const exportCanvas = makeCanvasStub();
    const restore = patchCreateElement(exportCanvas);

    try {
      await expect(exportToPNG(renderer, { width: 100, height: 100 })).rejects.toThrow(
        'webgpu: nothing rendered yet',
      );
    } finally {
      restore();
    }
  });

  it('should call toBlob with image/png mime type', async () => {
    const renderer = makeRendererStub();
    const exportCanvas = makeCanvasStub();
    const restore = patchCreateElement(exportCanvas);

    try {
      await exportToPNG(renderer, { width: 100, height: 100 });
      const toBlob = exportCanvas.toBlob as ReturnType<typeof vi.fn>;
      expect(toBlob).toHaveBeenCalledWith(expect.any(Function), 'image/png');
    } finally {
      restore();
    }
  });

  it('should throw when the export canvas cannot provide a 2D context', async () => {
    const renderer = makeRendererStub();
    const exportCanvas = makeCanvasStub({ failContext: true });
    const restore = patchCreateElement(exportCanvas);

    try {
      await expect(exportToPNG(renderer, { width: 100, height: 100 })).rejects.toThrow(
        'Failed to get 2D context for export',
      );
    } finally {
      restore();
    }
  });

  it('should reject when toBlob yields a null blob', async () => {
    const renderer = makeRendererStub();
    const exportCanvas = makeCanvasStub({ blobFails: true });
    const restore = patchCreateElement(exportCanvas);

    try {
      await expect(exportToPNG(renderer, { width: 100, height: 100 })).rejects.toThrow(
        'Failed to encode canvas as PNG',
      );
    } finally {
      restore();
    }
  });

  it('should accept an object backgroundColor', async () => {
    const renderer = makeRendererStub();
    const exportCanvas = makeCanvasStub();
    const restore = patchCreateElement(exportCanvas);

    try {
      // Should not throw — colorToString handles object colors
      const options: ExportPNGOptions = {
        width: 100,
        height: 100,
        transparent: false,
        backgroundColor: { r: 0, g: 128, b: 255 },
      };
      await expect(exportToPNG(renderer, options)).resolves.toMatch(/^blob:/);
    } finally {
      restore();
    }
  });
});

// ---------------------------------------------------------------------------
// downloadAsPNG — filename normalisation and delegation
// ---------------------------------------------------------------------------

describe('downloadAsPNG', () => {
  it('should not throw for a valid renderer and options', async () => {
    const renderer = makeRendererStub();
    const exportCanvas = makeCanvasStub();
    const restore = patchCreateElement(exportCanvas);

    try {
      await expect(
        downloadAsPNG(renderer, 'output', { width: 100, height: 100 }),
      ).resolves.toBeUndefined();
    } finally {
      restore();
    }
  });

  it('should append .png when the filename lacks the extension', async () => {
    const renderer = makeRendererStub();
    const exportCanvas = makeCanvasStub();

    const originalCreate = document.createElement.bind(document);
    let capturedDownload: string | null = null;

    document.createElement = (tag: string) => {
      if (tag === 'canvas') return exportCanvas;
      const el = originalCreate(tag);
      if (tag === 'a') {
        Object.defineProperty(el, 'download', {
          set(value: string) {
            capturedDownload = value;
          },
          get() {
            return capturedDownload ?? '';
          },
          configurable: true,
        });
        el.click = () => {};
      }
      return el;
    };

    try {
      await downloadAsPNG(renderer, 'my-chart', { width: 100, height: 100 });
      expect(capturedDownload).toBe('my-chart.png');
    } finally {
      document.createElement = originalCreate;
    }
  });

  it('should not double-append .png when the filename already has the extension', async () => {
    const renderer = makeRendererStub();
    const exportCanvas = makeCanvasStub();

    const originalCreate = document.createElement.bind(document);
    let capturedDownload: string | null = null;

    document.createElement = (tag: string) => {
      if (tag === 'canvas') return exportCanvas;
      const el = originalCreate(tag);
      if (tag === 'a') {
        Object.defineProperty(el, 'download', {
          set(value: string) {
            capturedDownload = value;
          },
          get() {
            return capturedDownload ?? '';
          },
          configurable: true,
        });
        el.click = () => {};
      }
      return el;
    };

    try {
      await downloadAsPNG(renderer, 'chart.png', { width: 100, height: 100 });
      expect(capturedDownload).toBe('chart.png');
    } finally {
      document.createElement = originalCreate;
    }
  });

  it('should propagate errors from exportToPNG', async () => {
    const renderer = makeRendererStub();
    const exportCanvas = makeCanvasStub({ failContext: true });
    const restore = patchCreateElement(exportCanvas);

    try {
      await expect(downloadAsPNG(renderer, 'chart', { width: 100, height: 100 })).rejects.toThrow(
        'Failed to get 2D context for export',
      );
    } finally {
      restore();
    }
  });

  it('should revoke the object URL after a deferred tick, not synchronously', async () => {
    const renderer = makeRendererStub();
    const exportCanvas = makeCanvasStub();
    const restore = patchCreateElement(exportCanvas);
    const createSpy = vi.spyOn(URL, 'createObjectURL');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL');

    try {
      await downloadAsPNG(renderer, 'chart', { width: 100, height: 100 });
      const createdUrl = createSpy.mock.results.at(-1)?.value as string;

      // downloadAsPNG's own revoke() call hasn't fired yet — it's scheduled
      // via setTimeout(0), not awaited by the function itself.
      expect(revokeSpy).not.toHaveBeenCalledWith(createdUrl);

      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(revokeSpy).toHaveBeenCalledWith(createdUrl);
    } finally {
      restore();
    }
  });
});

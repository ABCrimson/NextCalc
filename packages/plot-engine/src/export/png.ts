/**
 * PNG export functionality
 * @module export/png
 */

import type { ExportPNGOptions, IRenderer } from '../types/index';
import { colorToString } from '../utils/color';

/**
 * Exports a renderer's current plot to a PNG object URL.
 *
 * The frame is copied with {@link IRenderer.drawFrameInto}, which re-renders
 * the last config and draws the canvas in the same task: a WebGPU canvas's
 * drawing buffer is replaced when it is presented, so reading the live
 * canvas from a later task (such as a click handler) yields a blank image.
 *
 * Uses `canvas.toBlob()` (async, off the main thread's synchronous encode
 * path) instead of `canvas.toDataURL()`, which synchronously base64-encodes
 * the entire image on the calling thread and produces a ~33% larger string.
 * The returned `blob:` URL must eventually be released with
 * `URL.revokeObjectURL()` — `downloadAsPNG` below does this automatically.
 *
 * @param renderer Renderer whose last rendered config is exported
 * @param options Export options; `width`/`height` are the drawn size, and the
 *   PNG measures `width * scale` by `height * scale` pixels
 * @returns Object URL (`blob:...`) pointing at the encoded PNG
 */
export async function exportToPNG(renderer: IRenderer, options: ExportPNGOptions): Promise<string> {
  const { width, height, scale = 1, backgroundColor, transparent = false } = options;

  // Create offscreen canvas for export
  const exportCanvas = document.createElement('canvas');
  exportCanvas.width = width * scale;
  exportCanvas.height = height * scale;

  const ctx = exportCanvas.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to get 2D context for export');
  }

  // Fill background if not transparent
  if (!transparent && backgroundColor) {
    ctx.fillStyle = colorToString(backgroundColor);
    ctx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);
  }

  // Scale, then let the renderer draw a fresh frame into the export context
  ctx.scale(scale, scale);
  renderer.drawFrameInto(ctx, width, height);

  // Convert to a PNG blob, then to an object URL.
  return new Promise<string>((resolve, reject) => {
    exportCanvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('Failed to encode canvas as PNG'));
        return;
      }
      resolve(URL.createObjectURL(blob));
    }, 'image/png');
  });
}

/**
 * Downloads a renderer's current plot as a PNG file
 * @param renderer Renderer whose last rendered config is exported
 * @param filename Output filename
 * @param options Export options
 */
export async function downloadAsPNG(
  renderer: IRenderer,
  filename: string,
  options: ExportPNGOptions,
): Promise<void> {
  const url = await exportToPNG(renderer, options);

  // Create download link
  const link = document.createElement('a');
  link.download = filename.endsWith('.png') ? filename : `${filename}.png`;
  link.href = url;
  document.body.appendChild(link);
  link.click();
  link.remove();

  // Defer revocation to the next tick — revoking synchronously can race the
  // browser's own read of `link.href` when it kicks off the download.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

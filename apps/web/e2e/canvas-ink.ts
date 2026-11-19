import type { Page } from '@playwright/test';

/**
 * The canvas ink census shared by the browser specs that assert a plot canvas is drawn, not blank:
 * the reduced-motion `/plot` case and the forced-colours `/` and `/plot` cases of
 * `visual/foundation.spec.ts`, and the R10 case of `line.spec.ts`. A spec takes the canvas's
 * screenshot with {@link CANVAS_ONLY} and measures it ({@link inkedFraction}, or the
 * forced-colours cases' most-common-colour census); a bare `canvas.screenshot()` counts the DOM
 * laid over the canvas box and the canvas border, which read as ink on a blank canvas.
 */

/**
 * Only the canvas pixels are painted while a census screenshot is taken: the tick labels, axis
 * names and toolbar are DOM laid over the canvas box, and the canvas's own border is drawn by CSS;
 * either would count as ink on a blank canvas. Every transition is off as well: an element that
 * transitions `all` (the `/plot` annotation toolbar's buttons) runs the injected
 * `visibility: hidden` as a transition and keeps painting while the screenshot is taken. Outside
 * reduced motion, a transparent `/plot` canvas measures 0.0014 with the toolbar painted that way
 * and 0 with transitions off.
 */
export const CANVAS_ONLY =
  '* { visibility: hidden !important; transition: none !important; } canvas { visibility: visible !important; border-color: transparent !important; }';

/** The share of a screenshot's pixels that differ from its first pixel by more than 24 in a channel. */
export async function inkedFraction(page: Page, png: Buffer): Promise<number> {
  return page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('no 2d canvas');
    context.drawImage(bitmap, 0, 0);
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    const [r0 = 0, g0 = 0, b0 = 0] = data;
    let inked = 0;
    for (let i = 0; i < data.length; i += 4) {
      const differs =
        Math.abs((data[i] ?? 0) - r0) > 24 ||
        Math.abs((data[i + 1] ?? 0) - g0) > 24 ||
        Math.abs((data[i + 2] ?? 0) - b0) > 24;
      if (differs) inked += 1;
    }
    return inked / (data.length / 4);
  }, png.toString('base64'));
}

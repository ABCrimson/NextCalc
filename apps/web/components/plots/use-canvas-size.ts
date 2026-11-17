'use client';

import { type RefObject, useLayoutEffect, useState } from 'react';

/** Size of a canvas container in CSS pixels and in device pixels. */
export interface CanvasSize {
  /** Content-box width in CSS pixels. */
  cssWidth: number;
  /** Content-box height in CSS pixels. */
  cssHeight: number;
  /** Width in device pixels: the backing-store width the canvas needs to stay sharp. */
  pixelWidth: number;
  /** Height in device pixels: the backing-store height the canvas needs to stay sharp. */
  pixelHeight: number;
  /** `window.devicePixelRatio` at measurement time, uncapped. */
  dpr: number;
}

function sameSize(a: CanvasSize | null, b: CanvasSize): boolean {
  return (
    a !== null &&
    a.cssWidth === b.cssWidth &&
    a.cssHeight === b.cssHeight &&
    a.pixelWidth === b.pixelWidth &&
    a.pixelHeight === b.pixelHeight &&
    a.dpr === b.dpr
  );
}

function currentDpr(): number {
  return window.devicePixelRatio || 1;
}

/** Size from a CSS box: device pixels are the CSS size times the pixel ratio, rounded. */
function fromCss(cssWidth: number, cssHeight: number, dpr: number): CanvasSize {
  return {
    cssWidth,
    cssHeight,
    pixelWidth: Math.round(cssWidth * dpr),
    pixelHeight: Math.round(cssHeight * dpr),
    dpr,
  };
}

/**
 * Size from a ResizeObserver entry. The browser's `devicePixelContentBoxSize` is the
 * exact device-pixel box (it snaps the way the compositor does); where a browser does
 * not report it, the content box times `devicePixelRatio`, rounded, stands in.
 */
function fromEntry(entry: ResizeObserverEntry): CanvasSize {
  const dpr = currentDpr();
  const content = entry.contentBoxSize?.[0];
  const cssWidth = content?.inlineSize ?? entry.contentRect.width;
  const cssHeight = content?.blockSize ?? entry.contentRect.height;
  const device = entry.devicePixelContentBoxSize?.[0];
  if (device === undefined) return fromCss(cssWidth, cssHeight, dpr);
  return {
    cssWidth,
    cssHeight,
    pixelWidth: device.inlineSize,
    pixelHeight: device.blockSize,
    dpr,
  };
}

/**
 * Tracks the content-box size of `containerRef`'s element in CSS and device pixels.
 *
 * The first size is measured synchronously before paint; later sizes come from a
 * `ResizeObserver` on the `device-pixel-content-box` (or `content-box` where that box
 * is not supported), so a sidebar toggle, split-pane drag or rotation reports a new size.
 * A pixel-ratio change alone is reported only where the device-pixel box is observed
 * (Chromium, Firefox); under the content-box fallback (Safari) the ratio is re-read at
 * the next size change. The pixel ratio is not capped. The returned object keeps its
 * identity while no value changes, so an unchanged observation does not re-render the
 * caller. Returns `null` until mounted.
 */
export function useCanvasSize(containerRef: RefObject<HTMLElement | null>): CanvasSize | null {
  const [size, setSize] = useState<CanvasSize | null>(null);

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    // Compared here, not in a state updater: React may render once before bailing out
    // of an updater that returns the previous state.
    let last: CanvasSize | null = null;
    const update = (next: CanvasSize) => {
      if (sameSize(last, next)) return;
      last = next;
      setSize(next);
    };
    const measure = () => {
      const rect = container.getBoundingClientRect();
      update(fromCss(rect.width, rect.height, currentDpr()));
    };
    measure();

    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      // The last entry is the newest size; a callback without entries re-measures.
      const entry = entries?.at(-1);
      if (entry) update(fromEntry(entry));
      else measure();
    });
    try {
      observer.observe(container, { box: 'device-pixel-content-box' });
    } catch {
      // A browser without the device-pixel box rejects the option; the content box
      // times devicePixelRatio is the fallback `fromEntry` uses.
      observer.observe(container, { box: 'content-box' });
    }
    return () => observer.disconnect();
  }, [containerRef]);

  return size;
}

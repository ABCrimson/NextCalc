/**
 * Interactive controls for 2D plots: pan, zoom, pinch and keyboard navigation.
 *
 * Input runs on Pointer Events, so mouse, pen and touch share one path. A
 * drag captures its pointer (`setPointerCapture`), so it keeps panning when
 * the cursor leaves the canvas, and `touch-action: none` hands touch gestures
 * to the controller instead of the browser. Pixel deltas are CSS pixels and
 * are converted with the canvas's CSS box (`getBoundingClientRect`), never
 * with its backing-store size, which is `devicePixelRatio` times larger on
 * high-DPI displays. Keyboard shortcuts listen on the canvas itself, which
 * `enable()` makes focusable, so they act only while the plot has focus.
 * Every `pan`, `zoom` and `reset` event carries a snapshot of the viewport, a
 * new object per emit. A listener may keep it, but the emit's listeners all
 * receive that one object, so a listener copies it before changing it.
 *
 * @module controls/interactions
 */

import type { ControlEvent, IInteractionController, Viewport } from '../types/index';

export interface InteractionState {
  viewport: Viewport;
  /** One pointer is down and dragging the viewport. */
  isPanning: boolean;
  /** Two pointers are down and pinching. */
  isZooming: boolean;
  /** CSS-pixel distance between the two pinching pointers at the last move. */
  pinchDistance: number;
}

/**
 * Zoom per CSS pixel of wheel delta: one 100 px mouse-wheel notch scales the
 * viewport by 1.1, and a trackpad gesture that streams many small deltas
 * zooms by the same total amount as one notch of equal distance.
 */
const WHEEL_ZOOM_PER_PIXEL = Math.log(1.1) / 100;

/** `WheelEvent.deltaMode` values (DOM UI Events): pixels, lines, pages. */
const DOM_DELTA_LINE = 1;
const DOM_DELTA_PAGE = 2;

/** CSS pixels per wheel "line" for `DOM_DELTA_LINE` deltas. */
const WHEEL_LINE_HEIGHT = 16;

/** Viewport scale per keyboard zoom step ("+" zooms in, "-" zooms out). */
const KEY_ZOOM_IN = 0.9;
const KEY_ZOOM_OUT = 1.1;

/** Fraction of the viewport an arrow key pans. */
const KEY_PAN_FRACTION = 0.1;

interface PointerPosition {
  x: number;
  y: number;
}

/**
 * 2D plot interaction controller
 */
export class Plot2DController implements IInteractionController {
  private canvas: HTMLCanvasElement;
  private state: InteractionState;
  private initialViewport: Viewport;
  private eventListeners: Map<string, Set<(event: ControlEvent) => void>> = new Map();

  /** Aborts every DOM listener `enable()` registered; `null` while disabled. */
  private listenerAbort: AbortController | null = null;

  /** Active pointers by `pointerId`, at their last seen client position. */
  private pointers = new Map<number, PointerPosition>();

  /** Canvas attributes `enable()` overrides, restored by `disable()`. */
  private savedTabIndex: string | null = null;
  private savedTouchAction = '';

  constructor(canvas: HTMLCanvasElement, initialViewport: Viewport) {
    this.canvas = canvas;
    this.initialViewport = { ...initialViewport };
    this.state = {
      viewport: { ...initialViewport },
      isPanning: false,
      isZooming: false,
      pinchDistance: 0,
    };
  }

  /**
   * Enables interaction controls: registers the listeners, makes the canvas
   * focusable (`tabIndex = 0` unless the host set one) and disables the
   * browser's own touch panning and zooming on it.
   */
  enable(): void {
    if (this.listenerAbort) return;

    const abort = new AbortController();
    const { signal } = abort;
    const canvas = this.canvas;

    canvas.addEventListener('pointerdown', (e) => this.handlePointerDown(e), { signal });
    canvas.addEventListener('pointermove', (e) => this.handlePointerMove(e), { signal });
    canvas.addEventListener('pointerup', (e) => this.handlePointerEnd(e), { signal });
    canvas.addEventListener('pointercancel', (e) => this.handlePointerEnd(e), { signal });
    canvas.addEventListener('wheel', (e) => this.handleWheel(e), { passive: false, signal });
    canvas.addEventListener('keydown', (e) => this.handleKeyDown(e), { signal });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault(), { signal });

    this.savedTabIndex = canvas.getAttribute('tabindex');
    if (this.savedTabIndex === null) canvas.tabIndex = 0;
    this.savedTouchAction = canvas.style.touchAction;
    canvas.style.touchAction = 'none';
    canvas.style.cursor = 'crosshair';

    this.listenerAbort = abort;
  }

  /**
   * Disables interaction controls, removing the listeners and restoring the
   * canvas's focusability and touch behaviour.
   */
  disable(): void {
    if (!this.listenerAbort) return;

    this.listenerAbort.abort();
    this.listenerAbort = null;
    this.pointers.clear();
    this.state.isPanning = false;
    this.state.isZooming = false;

    const canvas = this.canvas;
    if (this.savedTabIndex === null) canvas.removeAttribute('tabindex');
    canvas.style.touchAction = this.savedTouchAction;
    canvas.style.cursor = 'default';
  }

  /**
   * Resets viewport to initial state
   */
  reset(): void {
    this.state.viewport = { ...this.initialViewport };
    this.emit('reset', { viewport: this.snapshot() });
  }

  /**
   * Adds an event listener
   */
  addEventListener(type: string, handler: (event: ControlEvent) => void): void {
    if (!this.eventListeners.has(type)) {
      this.eventListeners.set(type, new Set());
    }
    this.eventListeners.get(type)!.add(handler);
  }

  /**
   * Removes an event listener
   */
  removeEventListener(type: string, handler: (event: ControlEvent) => void): void {
    const handlers = this.eventListeners.get(type);
    if (handlers) {
      handlers.delete(handler);
    }
  }

  /**
   * Emits an event to all listeners
   */
  private emit(type: string, data: unknown): void {
    const handlers = this.eventListeners.get(type);
    if (handlers) {
      const event: ControlEvent = { type: type as ControlEvent['type'], data };
      handlers.forEach((handler) => {
        handler(event);
      });
    }
  }

  /**
   * The canvas's CSS box, the space pointer coordinates live in. Falls back
   * to the element's layout size, then its backing size, when the box is
   * empty (no layout yet, or a detached canvas).
   */
  private cssBox(): { left: number; top: number; width: number; height: number } {
    const rect = this.canvas.getBoundingClientRect();
    return {
      left: rect.left,
      top: rect.top,
      width: rect.width || this.canvas.clientWidth || this.canvas.width,
      height: rect.height || this.canvas.clientHeight || this.canvas.height,
    };
  }

  /**
   * Starts a pan (first pointer) or a pinch (second pointer). Mouse buttons
   * other than the primary one are ignored.
   */
  private handlePointerDown(e: PointerEvent): void {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (this.pointers.size >= 2) return;

    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      // The pointer is already gone (released before capture); nothing to keep
    }

    if (this.pointers.size === 1) {
      this.state.isPanning = true;
      this.canvas.style.cursor = 'grabbing';
    } else {
      this.state.isPanning = false;
      this.state.isZooming = true;
      this.state.pinchDistance = this.pinchGeometry().distance;
    }
  }

  /**
   * Pans by the pointer's CSS-pixel delta, or zooms by the change in pinch
   * distance around the pinch centre.
   */
  private handlePointerMove(e: PointerEvent): void {
    const previous = this.pointers.get(e.pointerId);
    if (!previous) return;
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (this.state.isPanning) {
      this.panByPixels(e.clientX - previous.x, e.clientY - previous.y);
    } else if (this.state.isZooming) {
      const { distance, centerX, centerY } = this.pinchGeometry();
      if (distance === 0 || this.state.pinchDistance === 0) return;
      const factor = this.state.pinchDistance / distance;
      const box = this.cssBox();
      this.zoomViewport(
        (centerX - box.left) / box.width,
        1 - (centerY - box.top) / box.height,
        factor,
      );
      this.state.pinchDistance = distance;
      this.emit('zoom', { viewport: this.snapshot(), factor });
    }
  }

  /**
   * Ends a pointer. Lifting one finger of a pinch hands the gesture back to
   * a pan with the remaining pointer.
   */
  private handlePointerEnd(e: PointerEvent): void {
    if (!this.pointers.delete(e.pointerId)) return;

    this.state.isZooming = false;
    this.state.isPanning = this.pointers.size === 1;
    if (this.pointers.size === 0) this.canvas.style.cursor = 'crosshair';
  }

  /** Centre and separation (CSS pixels) of the two pinching pointers. */
  private pinchGeometry(): { distance: number; centerX: number; centerY: number } {
    const [a, b] = [...this.pointers.values()] as [PointerPosition, PointerPosition];
    return {
      distance: Math.hypot(a.x - b.x, a.y - b.y),
      centerX: (a.x + b.x) / 2,
      centerY: (a.y + b.y) / 2,
    };
  }

  /** Moves the viewport so the content follows a CSS-pixel drag. */
  private panByPixels(dx: number, dy: number): void {
    const box = this.cssBox();
    const worldWidth = this.state.viewport.xMax - this.state.viewport.xMin;
    const worldHeight = this.state.viewport.yMax - this.state.viewport.yMin;
    const worldDx = -(dx / box.width) * worldWidth;
    const worldDy = (dy / box.height) * worldHeight;

    this.state.viewport.xMin += worldDx;
    this.state.viewport.xMax += worldDx;
    this.state.viewport.yMin += worldDy;
    this.state.viewport.yMax += worldDy;

    this.emit('pan', { viewport: this.snapshot(), dx: worldDx, dy: worldDy });
  }

  /**
   * Zooms towards the cursor by `exp(delta · k)`, with the delta normalised
   * to CSS pixels, so zoom tracks scroll distance on wheels and trackpads.
   */
  private handleWheel(e: WheelEvent): void {
    e.preventDefault();

    const box = this.cssBox();
    const mouseX = (e.clientX - box.left) / box.width;
    const mouseY = 1 - (e.clientY - box.top) / box.height; // Flip y

    const deltaPixels =
      e.deltaMode === DOM_DELTA_LINE
        ? e.deltaY * WHEEL_LINE_HEIGHT
        : e.deltaMode === DOM_DELTA_PAGE
          ? e.deltaY * box.height
          : e.deltaY;
    const zoomFactor = Math.exp(deltaPixels * WHEEL_ZOOM_PER_PIXEL);

    this.zoomViewport(mouseX, mouseY, zoomFactor);

    this.emit('zoom', { viewport: this.snapshot(), factor: zoomFactor });
  }

  /**
   * Keyboard navigation while the canvas has focus: arrows pan, "+"/"=" and
   * "-"/"_" zoom, "r" resets. Chords with Ctrl, Meta or Alt are left to the
   * browser (Ctrl + "+" is page zoom).
   */
  private handleKeyDown(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    const worldWidth = this.state.viewport.xMax - this.state.viewport.xMin;
    const worldHeight = this.state.viewport.yMax - this.state.viewport.yMin;

    switch (e.key) {
      case 'ArrowLeft':
        e.preventDefault();
        this.state.viewport.xMin -= worldWidth * KEY_PAN_FRACTION;
        this.state.viewport.xMax -= worldWidth * KEY_PAN_FRACTION;
        this.emit('pan', { viewport: this.snapshot() });
        break;

      case 'ArrowRight':
        e.preventDefault();
        this.state.viewport.xMin += worldWidth * KEY_PAN_FRACTION;
        this.state.viewport.xMax += worldWidth * KEY_PAN_FRACTION;
        this.emit('pan', { viewport: this.snapshot() });
        break;

      case 'ArrowUp':
        e.preventDefault();
        this.state.viewport.yMin += worldHeight * KEY_PAN_FRACTION;
        this.state.viewport.yMax += worldHeight * KEY_PAN_FRACTION;
        this.emit('pan', { viewport: this.snapshot() });
        break;

      case 'ArrowDown':
        e.preventDefault();
        this.state.viewport.yMin -= worldHeight * KEY_PAN_FRACTION;
        this.state.viewport.yMax -= worldHeight * KEY_PAN_FRACTION;
        this.emit('pan', { viewport: this.snapshot() });
        break;

      case '+':
      case '=':
        e.preventDefault();
        this.zoomViewport(0.5, 0.5, KEY_ZOOM_IN);
        this.emit('zoom', { viewport: this.snapshot(), factor: KEY_ZOOM_IN });
        break;

      case '-':
      case '_':
        e.preventDefault();
        this.zoomViewport(0.5, 0.5, KEY_ZOOM_OUT);
        this.emit('zoom', { viewport: this.snapshot(), factor: KEY_ZOOM_OUT });
        break;

      case 'r':
      case 'R':
        e.preventDefault();
        this.reset();
        break;
    }
  }

  /**
   * Zooms viewport towards a point
   */
  private zoomViewport(normalizedX: number, normalizedY: number, factor: number): void {
    const worldX =
      this.state.viewport.xMin +
      normalizedX * (this.state.viewport.xMax - this.state.viewport.xMin);
    const worldY =
      this.state.viewport.yMin +
      normalizedY * (this.state.viewport.yMax - this.state.viewport.yMin);

    const newWidth = (this.state.viewport.xMax - this.state.viewport.xMin) * factor;
    const newHeight = (this.state.viewport.yMax - this.state.viewport.yMin) * factor;

    this.state.viewport.xMin = worldX - normalizedX * newWidth;
    this.state.viewport.xMax = worldX + (1 - normalizedX) * newWidth;
    this.state.viewport.yMin = worldY - normalizedY * newHeight;
    this.state.viewport.yMax = worldY + (1 - normalizedY) * newHeight;
  }

  /**
   * Disposes the controller, removing all event listeners and clearing handlers.
   */
  dispose(): void {
    this.disable();
    this.eventListeners.clear();
  }

  /**
   * TC39 Explicit Resource Management — enables `using controller = ...`
   */
  [Symbol.dispose](): void {
    this.dispose();
  }

  /** Returns a copy of the current viewport; mutating it does not move the controller. */
  getViewport(): Viewport {
    return this.snapshot();
  }

  /**
   * A new object holding the viewport's current values. Every event carries
   * one: the controller moves its own viewport in place, so a listener that
   * kept the live object would see it change under it, and React, which skips
   * a state update whose value is the object it already holds, would follow
   * only the first pan or zoom.
   */
  private snapshot(): Viewport {
    return { ...this.state.viewport };
  }

  /**
   * Sets viewport
   */
  setViewport(viewport: Viewport): void {
    this.state.viewport = { ...viewport };
    this.emit('pan', { viewport: this.snapshot() });
  }
}

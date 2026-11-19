/**
 * Tests for the Plot2DController interaction controller
 * @module controls/interactions.test
 */

import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import type { ControlEvent, Viewport } from '../types/index';
import { Plot2DController } from './interactions';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const DEFAULT_VIEWPORT: Viewport = { xMin: -10, xMax: 10, yMin: -10, yMax: 10 };

/** A spy typed as a controller event listener. */
type ControlEventSpy = Mock<(event: ControlEvent) => void>;

/** Returns the first event a spy received; fails with a clear error when it never ran. */
function firstEvent(spy: ControlEventSpy): ControlEvent {
  const call = spy.mock.calls.at(0);
  if (call === undefined) {
    throw new Error('expected the listener to have been called at least once');
  }
  return call[0];
}

function isViewport(value: unknown): value is Viewport {
  if (typeof value !== 'object' || value === null) return false;
  return (['xMin', 'xMax', 'yMin', 'yMax'] as const).every(
    (key) => key in value && typeof Reflect.get(value, key) === 'number',
  );
}

/**
 * The `viewport` an event carries, as the same object the listener received
 * (identity is what these tests check); fails with a clear error when the
 * event has none.
 */
function viewportOf(event: ControlEvent): Viewport {
  const { data } = event;
  const viewport =
    typeof data === 'object' && data !== null && 'viewport' in data ? data.viewport : undefined;
  if (!isViewport(viewport)) {
    throw new Error(`expected a ${event.type} event carrying a viewport`);
  }
  return viewport;
}

/** The `factor` a zoom event carries; fails with a clear error when it has none. */
function factorOf(event: ControlEvent): number {
  const { data } = event;
  const factor =
    typeof data === 'object' && data !== null && 'factor' in data ? data.factor : undefined;
  if (typeof factor !== 'number') {
    throw new Error(`expected a ${event.type} event carrying a factor`);
  }
  return factor;
}

/**
 * Creates a minimal HTMLCanvasElement stub. The canvas is 400×300 pixels;
 * getBoundingClientRect returns a rect anchored at the origin.
 */
function makeCanvas(width = 400, height = 300): HTMLCanvasElement {
  const canvas = {
    width,
    height,
    tabIndex: -1,
    style: { cursor: '', touchAction: '' },
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    getAttribute: vi.fn(() => null),
    removeAttribute: vi.fn(),
    getBoundingClientRect: vi.fn(() => ({
      left: 0,
      top: 0,
      width,
      height,
      right: width,
      bottom: height,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    })),
  } as unknown as HTMLCanvasElement;
  return canvas;
}

/** A bubbling pointer event; defaults to the primary mouse button, pointer 1. */
function pointer(type: string, init: PointerEventInit): PointerEvent {
  return new PointerEvent(type, {
    pointerId: 1,
    pointerType: 'mouse',
    button: 0,
    bubbles: true,
    ...init,
  });
}

/**
 * Returns a fresh controller, canvas, and initial viewport for each test.
 */
function makeController(
  viewportOverride?: Partial<Viewport>,
  canvasWidth = 400,
  canvasHeight = 300,
) {
  const viewport: Viewport = { ...DEFAULT_VIEWPORT, ...viewportOverride };
  const canvas = makeCanvas(canvasWidth, canvasHeight);
  const controller = new Plot2DController(canvas, viewport);
  return { controller, canvas, viewport };
}

// ---------------------------------------------------------------------------
// Construction
// ---------------------------------------------------------------------------

describe('Plot2DController construction', () => {
  it('should initialise with the provided viewport', () => {
    const { controller } = makeController();
    const vp = controller.getViewport();
    expect(vp).toEqual(DEFAULT_VIEWPORT);
  });

  it('should make a deep copy of the initial viewport', () => {
    const initial: Viewport = { xMin: -5, xMax: 5, yMin: -5, yMax: 5 };
    const canvas = makeCanvas();
    const controller = new Plot2DController(canvas, initial);

    // Mutate the original object
    initial.xMin = -999;

    // Controller should retain its own copy
    expect(controller.getViewport().xMin).toBe(-5);
  });

  it('should start in the disabled state (no listeners registered)', () => {
    const { canvas } = makeController();
    expect(canvas.addEventListener).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// enable / disable
// ---------------------------------------------------------------------------

describe('enable()', () => {
  it('should register pointer, wheel and keydown listeners on the canvas only', () => {
    const { controller, canvas } = makeController();
    const windowAddSpy = vi.spyOn(window, 'addEventListener');

    controller.enable();

    const types = (canvas.addEventListener as ReturnType<typeof vi.fn>).mock.calls.map(
      (call) => call[0],
    );
    expect(types).toEqual(
      expect.arrayContaining([
        'pointerdown',
        'pointermove',
        'pointerup',
        'pointercancel',
        'wheel',
        'keydown',
      ]),
    );
    expect(types).not.toContain('mousedown');
    expect(types).not.toContain('touchstart');
    expect(windowAddSpy).not.toHaveBeenCalled();

    windowAddSpy.mockRestore();
  });

  it('should make the canvas focusable and hand touch gestures to the controller', () => {
    const { controller, canvas } = makeController();
    controller.enable();
    expect(canvas.tabIndex).toBe(0);
    expect(canvas.style.touchAction).toBe('none');
  });

  it('should set canvas cursor to "crosshair"', () => {
    const { controller, canvas } = makeController();
    controller.enable();
    expect(canvas.style.cursor).toBe('crosshair');
  });

  it('should be idempotent — calling enable twice does not double-register listeners', () => {
    const { controller, canvas } = makeController();
    controller.enable();
    const callCount = (canvas.addEventListener as ReturnType<typeof vi.fn>).mock.calls.length;

    controller.enable(); // second call should be a no-op

    expect((canvas.addEventListener as ReturnType<typeof vi.fn>).mock.calls.length).toBe(callCount);
  });
});

describe('disable()', () => {
  it('should remove every canvas listener by aborting their shared signal', () => {
    const { controller, canvas } = makeController();

    controller.enable();
    const signals = (canvas.addEventListener as ReturnType<typeof vi.fn>).mock.calls.map(
      (call) => (call[2] as AddEventListenerOptions).signal,
    );
    controller.disable();

    expect(signals.length).toBeGreaterThan(0);
    expect(signals.every((signal) => signal?.aborted === true)).toBe(true);
  });

  it('should restore the canvas tabindex and touch-action it overrode', () => {
    const { controller, canvas } = makeController();
    controller.enable();
    controller.disable();
    expect(canvas.removeAttribute).toHaveBeenCalledWith('tabindex');
    expect(canvas.style.touchAction).toBe('');
  });

  it('should keep a tabindex the host already set', () => {
    const canvas = document.createElement('canvas');
    canvas.tabIndex = -1;
    const controller = new Plot2DController(canvas, { ...DEFAULT_VIEWPORT });
    controller.enable();
    expect(canvas.tabIndex).toBe(-1);
    controller.disable();
    expect(canvas.getAttribute('tabindex')).toBe('-1');
  });

  it('should set canvas cursor to "default"', () => {
    const { controller, canvas } = makeController();
    controller.enable();
    controller.disable();
    expect(canvas.style.cursor).toBe('default');
  });

  it('should be idempotent — calling disable when already disabled is a no-op', () => {
    const { controller, canvas } = makeController();
    // Never enabled — disable should do nothing
    controller.disable();
    expect(canvas.removeEventListener).not.toHaveBeenCalled();
  });

  it('should allow re-enabling after disable', () => {
    const { controller, canvas } = makeController();
    controller.enable();
    controller.disable();
    controller.enable();
    expect(canvas.style.cursor).toBe('crosshair');
  });
});

// ---------------------------------------------------------------------------
// reset()
// ---------------------------------------------------------------------------

describe('reset()', () => {
  it('should restore the viewport to the initial values', () => {
    const { controller } = makeController();

    controller.setViewport({ xMin: -99, xMax: 99, yMin: -99, yMax: 99 });
    controller.reset();

    expect(controller.getViewport()).toEqual(DEFAULT_VIEWPORT);
  });

  it('should emit a "reset" event with the restored viewport', () => {
    const { controller } = makeController();
    const handler = vi.fn<(event: ControlEvent) => void>();
    controller.addEventListener('reset', handler);

    controller.reset();

    expect(handler).toHaveBeenCalledOnce();
    const event: ControlEvent = firstEvent(handler);
    expect(event.type).toBe('reset');
    expect(viewportOf(event)).toEqual(DEFAULT_VIEWPORT);
  });
});

// ---------------------------------------------------------------------------
// getViewport / setViewport
// ---------------------------------------------------------------------------

describe('getViewport()', () => {
  it('should return a copy of the current viewport', () => {
    const { controller } = makeController();
    const vp = controller.getViewport();

    // Mutating the returned copy should not affect the controller's state
    vp.xMin = -999;
    expect(controller.getViewport().xMin).toBe(-10);
  });
});

describe('setViewport()', () => {
  it('should update the viewport to the provided values', () => {
    const { controller } = makeController();
    const newVp: Viewport = { xMin: 0, xMax: 5, yMin: 0, yMax: 5 };

    controller.setViewport(newVp);

    expect(controller.getViewport()).toEqual(newVp);
  });

  it('should emit a "pan" event when the viewport is set', () => {
    const { controller } = makeController();
    const handler = vi.fn<(event: ControlEvent) => void>();
    controller.addEventListener('pan', handler);

    controller.setViewport({ xMin: 1, xMax: 2, yMin: 1, yMax: 2 });

    expect(handler).toHaveBeenCalledOnce();
    const event: ControlEvent = firstEvent(handler);
    expect(event.type).toBe('pan');
  });

  it('should make a deep copy of the supplied viewport', () => {
    const { controller } = makeController();
    const newVp: Viewport = { xMin: 0, xMax: 5, yMin: 0, yMax: 5 };

    controller.setViewport(newVp);
    newVp.xMin = -999;

    expect(controller.getViewport().xMin).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// addEventListener / removeEventListener
// ---------------------------------------------------------------------------

describe('addEventListener / removeEventListener', () => {
  it('should call a registered handler when the matching event is emitted', () => {
    const { controller } = makeController();
    const handler = vi.fn();
    controller.addEventListener('reset', handler);

    controller.reset();

    expect(handler).toHaveBeenCalledOnce();
  });

  it('should support multiple handlers for the same event type', () => {
    const { controller } = makeController();
    const h1 = vi.fn();
    const h2 = vi.fn();
    controller.addEventListener('reset', h1);
    controller.addEventListener('reset', h2);

    controller.reset();

    expect(h1).toHaveBeenCalledOnce();
    expect(h2).toHaveBeenCalledOnce();
  });

  it('should support handlers for different event types independently', () => {
    const { controller } = makeController();
    const panHandler = vi.fn();
    const resetHandler = vi.fn();
    controller.addEventListener('pan', panHandler);
    controller.addEventListener('reset', resetHandler);

    controller.reset();

    expect(resetHandler).toHaveBeenCalledOnce();
    expect(panHandler).not.toHaveBeenCalled();
  });

  it('should not call a handler after it has been removed', () => {
    const { controller } = makeController();
    const handler = vi.fn();
    controller.addEventListener('reset', handler);
    controller.removeEventListener('reset', handler);

    controller.reset();

    expect(handler).not.toHaveBeenCalled();
  });

  it('should silently ignore removing a handler that was never added', () => {
    const { controller } = makeController();
    const handler = vi.fn();

    // Should not throw
    expect(() => controller.removeEventListener('reset', handler)).not.toThrow();
  });

  it('should not affect other handlers when one is removed', () => {
    const { controller } = makeController();
    const h1 = vi.fn();
    const h2 = vi.fn();
    controller.addEventListener('reset', h1);
    controller.addEventListener('reset', h2);

    controller.removeEventListener('reset', h1);
    controller.reset();

    expect(h1).not.toHaveBeenCalled();
    expect(h2).toHaveBeenCalledOnce();
  });
});

// ---------------------------------------------------------------------------
// Viewport zoom calculation (zoomViewport, exposed via setViewport + reset)
// ---------------------------------------------------------------------------

/**
 * zoomViewport logic tests, driven through the keyboard handler ("+"/"-"),
 * which zooms about the viewport centre (zoomViewport(0.5, 0.5, factor)).
 */
describe('zoomViewport calculations (via keyboard zoom)', () => {
  let canvas: HTMLCanvasElement;
  let controller: Plot2DController;

  beforeEach(() => {
    canvas = document.createElement('canvas');
    canvas.width = 400;
    canvas.height = 300;
    canvas.setAttribute('tabindex', '0');
    document.body.appendChild(canvas);
    canvas.focus();

    controller = new Plot2DController(canvas, { ...DEFAULT_VIEWPORT });
    controller.enable();
  });

  afterEach(() => {
    controller.disable();
    document.body.removeChild(canvas);
  });

  // Keyboard "+" → zoomViewport(0.5, 0.5, 0.9) — zooms in
  it('should zoom in (reduce extent) when "+" is pressed', () => {
    const before = controller.getViewport();
    const beforeWidth = before.xMax - before.xMin;

    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: '+', bubbles: true }));

    const after = controller.getViewport();
    const afterWidth = after.xMax - after.xMin;
    expect(afterWidth).toBeLessThan(beforeWidth);
  });

  // Keyboard "-" → zoomViewport(0.5, 0.5, 1.1) — zooms out
  it('should zoom out (increase extent) when "-" is pressed', () => {
    const before = controller.getViewport();
    const beforeWidth = before.xMax - before.xMin;

    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: '-', bubbles: true }));

    const after = controller.getViewport();
    const afterWidth = after.xMax - after.xMin;
    expect(afterWidth).toBeGreaterThan(beforeWidth);
  });

  it('should apply the exact zoom factor of 0.9 for "+" key', () => {
    const before = controller.getViewport();
    const beforeWidth = before.xMax - before.xMin;

    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: '+', bubbles: true }));

    const after = controller.getViewport();
    const afterWidth = after.xMax - after.xMin;
    expect(afterWidth).toBeCloseTo(beforeWidth * 0.9, 8);
  });

  it('should apply the exact zoom factor of 1.1 for "-" key', () => {
    const before = controller.getViewport();
    const beforeWidth = before.xMax - before.xMin;

    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: '-', bubbles: true }));

    const after = controller.getViewport();
    const afterWidth = after.xMax - after.xMin;
    expect(afterWidth).toBeCloseTo(beforeWidth * 1.1, 8);
  });

  it('should zoom towards the viewport centre (anchor point preserved)', () => {
    // The keyboard handler always zooms toward normalizedX=0.5, normalizedY=0.5.
    // For the symmetric viewport [-10,10]x[-10,10], the world anchor is (0,0).
    // After zooming, (0,0) should still be the midpoint.
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: '+', bubbles: true }));

    const vp = controller.getViewport();
    const midX = (vp.xMin + vp.xMax) / 2;
    const midY = (vp.yMin + vp.yMax) / 2;
    expect(midX).toBeCloseTo(0, 5);
    expect(midY).toBeCloseTo(0, 5);
  });

  it('should preserve viewport aspect ratio after zoom', () => {
    const before = controller.getViewport();
    const beforeRatio = (before.xMax - before.xMin) / (before.yMax - before.yMin);

    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: '+', bubbles: true }));

    const after = controller.getViewport();
    const afterRatio = (after.xMax - after.xMin) / (after.yMax - after.yMin);
    expect(afterRatio).toBeCloseTo(beforeRatio, 10);
  });
});

/**
 * Wheel event contract: zoom by exp(deltaPixels · ln(1.1)/100), so one 100 px
 * notch scales by 1.1 and the zoom tracks scroll distance, not event count.
 * happy-dom performs no layout (getBoundingClientRect is empty), so the
 * controller sizes the canvas by its backing store here: 400 × 300.
 */
describe('wheel event contract', () => {
  let canvas: HTMLCanvasElement;
  let controller: Plot2DController;

  beforeEach(() => {
    canvas = document.createElement('canvas');
    canvas.width = 400;
    canvas.height = 300;
    document.body.appendChild(canvas);

    controller = new Plot2DController(canvas, { ...DEFAULT_VIEWPORT });
    controller.enable();
  });

  afterEach(() => {
    controller.disable();
    document.body.removeChild(canvas);
  });

  const wheel = ({ clientX = 200, clientY = 150, ...init }: WheelEventInit) => {
    const event = new WheelEvent('wheel', { bubbles: true, cancelable: true, ...init });
    // happy-dom's WheelEvent drops the MouseEventInit coordinates
    Object.defineProperties(event, { clientX: { value: clientX }, clientY: { value: clientY } });
    canvas.dispatchEvent(event);
    return event;
  };

  it('should emit a "zoom" event with factor 1/1.1 for a 100 px scroll-up notch', () => {
    const handler = vi.fn<(event: ControlEvent) => void>();
    controller.addEventListener('zoom', handler);

    wheel({ deltaY: -100 });

    expect(handler).toHaveBeenCalledOnce();
    const event: ControlEvent = firstEvent(handler);
    expect(event.type).toBe('zoom');
    expect(factorOf(event)).toBeCloseTo(1 / 1.1, 12);
  });

  it('should emit a "zoom" event with factor 1.1 for a 100 px scroll-down notch', () => {
    const handler = vi.fn<(event: ControlEvent) => void>();
    controller.addEventListener('zoom', handler);

    wheel({ deltaY: 100 });

    expect(handler).toHaveBeenCalledOnce();
    const event: ControlEvent = firstEvent(handler);
    expect(event.type).toBe('zoom');
    expect(factorOf(event)).toBeCloseTo(1.1, 12);
  });

  it('zooms by scroll distance, not event count: 60 trackpad deltas of 2 px = one 120 px delta', () => {
    for (let i = 0; i < 60; i++) wheel({ deltaY: 2 });
    const streamed = controller.getViewport();

    controller.reset();
    wheel({ deltaY: 120 });
    const single = controller.getViewport();

    expect(streamed.xMax - streamed.xMin).toBeCloseTo(single.xMax - single.xMin, 9);
    expect(single.xMax - single.xMin).toBeCloseTo(20 * 1.1 ** 1.2, 9);
  });

  it('normalises line-mode deltas to pixels (16 px per line)', () => {
    const handler = vi.fn<(event: ControlEvent) => void>();
    controller.addEventListener('zoom', handler);

    wheel({ deltaY: 3, deltaMode: 1 }); // DOM_DELTA_LINE

    expect(factorOf(firstEvent(handler))).toBeCloseTo(1.1 ** 0.48, 12);
  });

  it('keeps the world point under the cursor fixed', () => {
    // Cursor at CSS (100, 75) of 400 × 300 = world (-5, 5)
    wheel({ deltaY: -100, clientX: 100, clientY: 75 });
    const vp = controller.getViewport();
    expect(vp.xMin + 0.25 * (vp.xMax - vp.xMin)).toBeCloseTo(-5, 9);
    expect(vp.yMin + 0.75 * (vp.yMax - vp.yMin)).toBeCloseTo(5, 9);
  });
});

// ---------------------------------------------------------------------------
// Pan calculations (via pointer events)
// ---------------------------------------------------------------------------

describe('pan calculations (via pointer events)', () => {
  let canvas: HTMLCanvasElement;
  let controller: Plot2DController;

  beforeEach(() => {
    canvas = document.createElement('canvas');
    canvas.width = 400;
    canvas.height = 300;
    document.body.appendChild(canvas);

    controller = new Plot2DController(canvas, { ...DEFAULT_VIEWPORT });
    controller.enable();
  });

  afterEach(() => {
    controller.disable();
    document.body.removeChild(canvas);
  });

  it('should emit a "pan" event during pointer move while panning', () => {
    const handler = vi.fn<(event: ControlEvent) => void>();
    controller.addEventListener('pan', handler);

    canvas.dispatchEvent(pointer('pointerdown', { button: 0, clientX: 100, clientY: 100 }));
    canvas.dispatchEvent(pointer('pointermove', { clientX: 150, clientY: 100 }));

    expect(handler).toHaveBeenCalled();
    const event: ControlEvent = firstEvent(handler);
    expect(event.type).toBe('pan');
  });

  it('should shift the viewport left when dragging right', () => {
    // Dragging right means the world moves left (xMin/xMax decrease)
    const before = controller.getViewport();

    canvas.dispatchEvent(pointer('pointerdown', { button: 0, clientX: 200, clientY: 150 }));
    canvas.dispatchEvent(pointer('pointermove', { clientX: 250, clientY: 150 })); // +50px right

    const after = controller.getViewport();
    // worldDx = -(50/400)*20 = -2.5  → xMin goes down
    expect(after.xMin).toBeLessThan(before.xMin);
    expect(after.xMax).toBeLessThan(before.xMax);
  });

  it('should shift the viewport right when dragging left', () => {
    const before = controller.getViewport();

    canvas.dispatchEvent(pointer('pointerdown', { button: 0, clientX: 200, clientY: 150 }));
    canvas.dispatchEvent(pointer('pointermove', { clientX: 150, clientY: 150 })); // -50px left

    const after = controller.getViewport();
    expect(after.xMin).toBeGreaterThan(before.xMin);
    expect(after.xMax).toBeGreaterThan(before.xMax);
  });

  it('should preserve the viewport width during a pan', () => {
    const before = controller.getViewport();
    const beforeWidth = before.xMax - before.xMin;

    canvas.dispatchEvent(pointer('pointerdown', { button: 0, clientX: 100, clientY: 100 }));
    canvas.dispatchEvent(pointer('pointermove', { clientX: 200, clientY: 200 }));

    const after = controller.getViewport();
    const afterWidth = after.xMax - after.xMin;
    expect(afterWidth).toBeCloseTo(beforeWidth, 10);
  });

  it('should not pan when right-click is held (button !== 0)', () => {
    const before = controller.getViewport();

    // Right-click drag
    canvas.dispatchEvent(pointer('pointerdown', { button: 2, clientX: 100, clientY: 100 }));
    canvas.dispatchEvent(pointer('pointermove', { clientX: 200, clientY: 200 }));

    const after = controller.getViewport();
    expect(after).toEqual(before);
  });

  it('should stop panning on pointerup', () => {
    const handler = vi.fn();
    controller.addEventListener('pan', handler);

    canvas.dispatchEvent(pointer('pointerdown', { button: 0, clientX: 100, clientY: 100 }));
    canvas.dispatchEvent(pointer('pointerup', {}));

    // Move after pointerup should produce no pan events
    canvas.dispatchEvent(pointer('pointermove', { clientX: 200, clientY: 200 }));

    expect(handler).not.toHaveBeenCalled();
  });

  it('should keep panning when the pointer leaves the canvas (pointer capture)', () => {
    const capture = vi.spyOn(canvas, 'setPointerCapture').mockImplementation(() => {});
    const handler = vi.fn();
    controller.addEventListener('pan', handler);

    canvas.dispatchEvent(pointer('pointerdown', { button: 0, clientX: 100, clientY: 100 }));
    canvas.dispatchEvent(pointer('pointerleave', { clientX: 500, clientY: 100 }));
    canvas.dispatchEvent(pointer('pointermove', { clientX: 500, clientY: 100 }));

    expect(capture).toHaveBeenCalledWith(1);
    expect(handler).toHaveBeenCalledOnce();
  });

  it('should stop panning on pointercancel', () => {
    const handler = vi.fn();
    controller.addEventListener('pan', handler);

    canvas.dispatchEvent(pointer('pointerdown', { button: 0, clientX: 100, clientY: 100 }));
    canvas.dispatchEvent(pointer('pointercancel', {}));
    canvas.dispatchEvent(pointer('pointermove', { clientX: 200, clientY: 200 }));

    expect(handler).not.toHaveBeenCalled();
  });

  it('should set cursor to "grabbing" while panning', () => {
    canvas.dispatchEvent(pointer('pointerdown', { button: 0, clientX: 100, clientY: 100 }));
    expect(canvas.style.cursor).toBe('grabbing');
  });

  it('should restore cursor to "crosshair" after pointerup', () => {
    canvas.dispatchEvent(pointer('pointerdown', { button: 0, clientX: 100, clientY: 100 }));
    canvas.dispatchEvent(pointer('pointerup', {}));
    expect(canvas.style.cursor).toBe('crosshair');
  });

  it('should compute pan delta correctly for a full-width drag', () => {
    // Dragging exactly canvas.width pixels to the right moves the world by
    // one full viewport width to the left.
    const before = controller.getViewport();
    const worldWidth = before.xMax - before.xMin; // 20

    canvas.dispatchEvent(pointer('pointerdown', { button: 0, clientX: 0, clientY: 150 }));
    canvas.dispatchEvent(pointer('pointermove', { clientX: 400, clientY: 150 }));

    const after = controller.getViewport();
    expect(after.xMin).toBeCloseTo(before.xMin - worldWidth, 8);
    expect(after.xMax).toBeCloseTo(before.xMax - worldWidth, 8);
  });
});

// ---------------------------------------------------------------------------
// High-DPR canvases: CSS-pixel input against a DPR-scaled backing store
// ---------------------------------------------------------------------------

describe('high-DPR canvas (backing store 2× the CSS box)', () => {
  let canvas: HTMLCanvasElement;
  let controller: Plot2DController;

  beforeEach(() => {
    canvas = document.createElement('canvas');
    canvas.width = 800; // devicePixelRatio 2 × 400 CSS px
    canvas.height = 600;
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 400, 300));
    vi.spyOn(canvas, 'setPointerCapture').mockImplementation(() => {});
    document.body.appendChild(canvas);
    controller = new Plot2DController(canvas, { ...DEFAULT_VIEWPORT });
    controller.enable();
  });

  afterEach(() => {
    controller.disable();
    document.body.removeChild(canvas);
  });

  it('pans the content exactly with the cursor: a full CSS-width drag moves one viewport', () => {
    canvas.dispatchEvent(pointer('pointerdown', { clientX: 0, clientY: 0 }));
    canvas.dispatchEvent(pointer('pointermove', { clientX: 400, clientY: 300 }));

    const vp = controller.getViewport();
    expect(vp.xMin).toBeCloseTo(-30, 8);
    expect(vp.yMin).toBeCloseTo(10, 8);
  });

  it('pinch-zooms about the CSS-pixel pinch centre', () => {
    // One finger rests at CSS (80, 75); the other moves from (120, 75) to
    // (160, 75): the separation doubles (factor ½) about the centre (120, 75),
    // i.e. normalised (0.3, 0.75) = world (-4, 5), which must stay put.
    canvas.dispatchEvent(
      pointer('pointerdown', { pointerId: 1, pointerType: 'touch', clientX: 80, clientY: 75 }),
    );
    canvas.dispatchEvent(
      pointer('pointerdown', { pointerId: 2, pointerType: 'touch', clientX: 120, clientY: 75 }),
    );
    canvas.dispatchEvent(
      pointer('pointermove', { pointerId: 2, pointerType: 'touch', clientX: 160, clientY: 75 }),
    );

    const vp = controller.getViewport();
    expect(vp.xMax - vp.xMin).toBeCloseTo(10, 8);
    expect(vp.yMax - vp.yMin).toBeCloseTo(10, 8);
    expect(vp.xMin + 0.3 * (vp.xMax - vp.xMin)).toBeCloseTo(-4, 8);
    expect(vp.yMin + 0.75 * (vp.yMax - vp.yMin)).toBeCloseTo(5, 8);
  });

  it('hands a pinch back to a pan when one finger lifts', () => {
    canvas.dispatchEvent(
      pointer('pointerdown', { pointerId: 1, pointerType: 'touch', clientX: 80, clientY: 75 }),
    );
    canvas.dispatchEvent(
      pointer('pointerdown', { pointerId: 2, pointerType: 'touch', clientX: 120, clientY: 75 }),
    );
    canvas.dispatchEvent(pointer('pointerup', { pointerId: 2, pointerType: 'touch' }));
    const before = controller.getViewport();
    canvas.dispatchEvent(
      pointer('pointermove', { pointerId: 1, pointerType: 'touch', clientX: 180, clientY: 75 }),
    );

    const after = controller.getViewport();
    expect(after.xMin).toBeCloseTo(before.xMin - 5, 8); // 100 CSS px of 400 = ¼ of 20
  });
});
// ---------------------------------------------------------------------------
// Keyboard navigation
// ---------------------------------------------------------------------------

describe('keyboard navigation', () => {
  let canvas: HTMLCanvasElement;
  let controller: Plot2DController;

  beforeEach(() => {
    canvas = document.createElement('canvas');
    canvas.width = 400;
    canvas.height = 300;
    document.body.appendChild(canvas);

    // Keys reach the controller only as keydown events on the focused
    // canvas, which enable() makes focusable.
    controller = new Plot2DController(canvas, { ...DEFAULT_VIEWPORT });
    controller.enable();
    canvas.focus();
  });

  afterEach(() => {
    controller.disable();
    document.body.removeChild(canvas);
  });

  it('should pan left when ArrowLeft is pressed', () => {
    const before = controller.getViewport();
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    const after = controller.getViewport();
    expect(after.xMin).toBeLessThan(before.xMin);
    expect(after.xMax).toBeLessThan(before.xMax);
  });

  it('should pan right when ArrowRight is pressed', () => {
    const before = controller.getViewport();
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    const after = controller.getViewport();
    expect(after.xMin).toBeGreaterThan(before.xMin);
    expect(after.xMax).toBeGreaterThan(before.xMax);
  });

  it('should pan up when ArrowUp is pressed', () => {
    const before = controller.getViewport();
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    const after = controller.getViewport();
    expect(after.yMin).toBeGreaterThan(before.yMin);
    expect(after.yMax).toBeGreaterThan(before.yMax);
  });

  it('should pan down when ArrowDown is pressed', () => {
    const before = controller.getViewport();
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    const after = controller.getViewport();
    expect(after.yMin).toBeLessThan(before.yMin);
    expect(after.yMax).toBeLessThan(before.yMax);
  });

  it('should zoom in when "+" is pressed', () => {
    const before = controller.getViewport();
    const beforeWidth = before.xMax - before.xMin;
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: '+', bubbles: true }));
    const after = controller.getViewport();
    const afterWidth = after.xMax - after.xMin;
    expect(afterWidth).toBeLessThan(beforeWidth);
  });

  it('should zoom in when "=" is pressed (same key, no shift)', () => {
    const before = controller.getViewport();
    const beforeWidth = before.xMax - before.xMin;
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: '=', bubbles: true }));
    const after = controller.getViewport();
    expect(after.xMax - after.xMin).toBeLessThan(beforeWidth);
  });

  it('should zoom out when "-" is pressed', () => {
    const before = controller.getViewport();
    const beforeWidth = before.xMax - before.xMin;
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: '-', bubbles: true }));
    const after = controller.getViewport();
    const afterWidth = after.xMax - after.xMin;
    expect(afterWidth).toBeGreaterThan(beforeWidth);
  });

  it('should zoom out when "_" is pressed', () => {
    const before = controller.getViewport();
    const beforeWidth = before.xMax - before.xMin;
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: '_', bubbles: true }));
    const after = controller.getViewport();
    expect(after.xMax - after.xMin).toBeGreaterThan(beforeWidth);
  });

  it('should reset when "r" is pressed', () => {
    controller.setViewport({ xMin: -99, xMax: 99, yMin: -99, yMax: 99 });
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', bubbles: true }));
    expect(controller.getViewport()).toEqual(DEFAULT_VIEWPORT);
  });

  it('should reset when "R" is pressed', () => {
    controller.setViewport({ xMin: -99, xMax: 99, yMin: -99, yMax: 99 });
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'R', bubbles: true }));
    expect(controller.getViewport()).toEqual(DEFAULT_VIEWPORT);
  });

  it('should shift exactly 10% of the viewport width for ArrowLeft', () => {
    const before = controller.getViewport();
    const panAmount = (before.xMax - before.xMin) * 0.1;
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    const after = controller.getViewport();
    expect(after.xMin).toBeCloseTo(before.xMin - panAmount, 10);
    expect(after.xMax).toBeCloseTo(before.xMax - panAmount, 10);
  });

  it('should emit a "pan" event on arrow key presses', () => {
    const handler = vi.fn<(event: ControlEvent) => void>();
    controller.addEventListener('pan', handler);
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(handler).toHaveBeenCalledOnce();
    expect(firstEvent(handler).type).toBe('pan');
  });

  it('should emit a "zoom" event on +/- key presses', () => {
    const handler = vi.fn<(event: ControlEvent) => void>();
    controller.addEventListener('zoom', handler);
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: '+', bubbles: true }));
    expect(handler).toHaveBeenCalledOnce();
    expect(firstEvent(handler).type).toBe('zoom');
  });

  it('should emit a "reset" event on "r" key press', () => {
    const handler = vi.fn<(event: ControlEvent) => void>();
    controller.addEventListener('reset', handler);
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', bubbles: true }));
    expect(handler).toHaveBeenCalledOnce();
    expect(firstEvent(handler).type).toBe('reset');
  });

  it('should preserve the viewport width when panning with arrow keys', () => {
    const before = controller.getViewport();
    const beforeWidth = before.xMax - before.xMin;

    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));

    const after = controller.getViewport();
    expect(after.xMax - after.xMin).toBeCloseTo(beforeWidth, 10);
  });

  it('ignores page-level keys: a window keydown with nothing focused is not hijacked', () => {
    canvas.blur();
    const event = new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true });
    window.dispatchEvent(event);
    document.body.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'r', bubbles: true, cancelable: true }),
    );

    expect(event.defaultPrevented).toBe(false);
    expect(controller.getViewport()).toEqual(DEFAULT_VIEWPORT);
  });

  it('prevents the default action only for the keys it handles', () => {
    const arrow = new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true });
    const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    canvas.dispatchEvent(arrow);
    canvas.dispatchEvent(tab);
    expect(arrow.defaultPrevented).toBe(true);
    expect(tab.defaultPrevented).toBe(false);
  });

  it('leaves Ctrl/Meta chords to the browser (Ctrl + "+" is page zoom)', () => {
    const chord = new KeyboardEvent('keydown', {
      key: '+',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    canvas.dispatchEvent(chord);
    expect(chord.defaultPrevented).toBe(false);
    expect(controller.getViewport()).toEqual(DEFAULT_VIEWPORT);
  });
});

// ---------------------------------------------------------------------------
// Emitted viewports are snapshots
// ---------------------------------------------------------------------------

describe('emitted viewports are snapshots', () => {
  let canvas: HTMLCanvasElement;
  let controller: Plot2DController;
  let events: ControlEvent[];

  beforeEach(() => {
    canvas = document.createElement('canvas');
    canvas.width = 400;
    canvas.height = 300;
    vi.spyOn(canvas, 'setPointerCapture').mockImplementation(() => {});
    document.body.appendChild(canvas);
    controller = new Plot2DController(canvas, { ...DEFAULT_VIEWPORT });
    controller.enable();
    canvas.focus();
    events = [];
    for (const type of ['pan', 'zoom', 'reset']) {
      controller.addEventListener(type, (event) => events.push(event));
    }
  });

  afterEach(() => {
    controller.disable();
    document.body.removeChild(canvas);
  });

  const press = (key: string) =>
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));

  it('two ArrowDown presses emit two distinct viewports with two different values', () => {
    press('ArrowDown');
    press('ArrowDown');

    expect(events).toHaveLength(2);
    const [first, second] = events.map(viewportOf);
    expect(second).not.toBe(first);
    expect(first?.yMax).toBeCloseTo(8, 10);
    expect(second?.yMax).toBeCloseTo(6, 10);
  });

  // Every way the controller moves the viewport: each emitted viewport must
  // keep its values when the controller moves again afterwards.
  const moves: [string, () => void][] = [
    ['ArrowLeft', () => press('ArrowLeft')],
    ['ArrowRight', () => press('ArrowRight')],
    ['ArrowUp', () => press('ArrowUp')],
    ['ArrowDown', () => press('ArrowDown')],
    ['the zoom-in key', () => press('+')],
    ['the zoom-out key', () => press('-')],
    [
      'a drag',
      () => {
        canvas.dispatchEvent(pointer('pointerdown', { clientX: 100, clientY: 100 }));
        canvas.dispatchEvent(pointer('pointermove', { clientX: 140, clientY: 130 }));
        canvas.dispatchEvent(pointer('pointerup', {}));
      },
    ],
    [
      'a wheel notch',
      () => {
        const wheel = new WheelEvent('wheel', { deltaY: -100, bubbles: true, cancelable: true });
        // happy-dom's WheelEvent drops the MouseEventInit coordinates
        Object.defineProperties(wheel, { clientX: { value: 200 }, clientY: { value: 150 } });
        canvas.dispatchEvent(wheel);
      },
    ],
    [
      'a pinch',
      () => {
        canvas.dispatchEvent(
          pointer('pointerdown', { pointerId: 1, pointerType: 'touch', clientX: 80, clientY: 75 }),
        );
        canvas.dispatchEvent(
          pointer('pointerdown', { pointerId: 2, pointerType: 'touch', clientX: 120, clientY: 75 }),
        );
        canvas.dispatchEvent(
          pointer('pointermove', { pointerId: 2, pointerType: 'touch', clientX: 160, clientY: 75 }),
        );
        canvas.dispatchEvent(pointer('pointerup', { pointerId: 1, pointerType: 'touch' }));
        canvas.dispatchEvent(pointer('pointerup', { pointerId: 2, pointerType: 'touch' }));
      },
    ],
    ['a reset', () => press('r')],
    ['setViewport()', () => controller.setViewport({ xMin: -3, xMax: 3, yMin: -2, yMax: 2 })],
  ];

  it.each(moves)(
    'a viewport emitted by %s keeps its values when the controller moves again',
    (_, move) => {
      press('ArrowUp'); // moves off the initial viewport, so a reset emits a change
      events = [];
      move();
      const emitted = events.map(viewportOf);
      expect(emitted.length).toBeGreaterThan(0);
      const kept = emitted.map((viewport) => ({ ...viewport }));

      // Pans left and zooms in: each follow-up moves the live viewport, so a
      // listener that kept the live object would see it change.
      press('ArrowLeft');
      press('+');

      expect(emitted).toEqual(kept);
    },
  );

  it('mutating an emitted viewport does not move the controller', () => {
    press('ArrowRight');
    const [emitted] = events.map(viewportOf);
    const before = controller.getViewport();

    if (emitted) emitted.yMax = 999;

    expect(controller.getViewport()).toEqual(before);
    press('ArrowDown');
    expect(controller.getViewport().yMax).toBeCloseTo(before.yMax - 2, 10);
  });

  it('hands the listeners of one emit the same viewport object, as the module header says', () => {
    const seen: Viewport[] = [];
    controller.addEventListener('pan', (event) => seen.push(viewportOf(event)));
    controller.addEventListener('pan', (event) => seen.push(viewportOf(event)));
    events = [];

    press('ArrowLeft');

    // The two listeners added here, after the one in beforeEach, share one object per emit.
    expect(seen).toHaveLength(2);
    expect(seen[0]).toBe(seen[1]);
    expect(seen[0]).toBe(events.map(viewportOf)[0]);
  });

  it('getViewport() returns a copy: mutating it does not move the controller', () => {
    const copy = controller.getViewport();
    copy.xMin = 999;
    expect(controller.getViewport()).toEqual(DEFAULT_VIEWPORT);
  });
});

// ---------------------------------------------------------------------------
// Context menu suppression
// ---------------------------------------------------------------------------

describe('context menu', () => {
  let canvas: HTMLCanvasElement;
  let controller: Plot2DController;

  beforeEach(() => {
    canvas = document.createElement('canvas');
    document.body.appendChild(canvas);
    controller = new Plot2DController(canvas, { ...DEFAULT_VIEWPORT });
    controller.enable();
  });

  afterEach(() => {
    controller.disable();
    document.body.removeChild(canvas);
  });

  it('should call preventDefault on the contextmenu event', () => {
    const event = new MouseEvent('contextmenu', { bubbles: true });
    const preventDefaultSpy = vi.spyOn(event, 'preventDefault');

    canvas.dispatchEvent(event);

    expect(preventDefaultSpy).toHaveBeenCalledOnce();
  });
});

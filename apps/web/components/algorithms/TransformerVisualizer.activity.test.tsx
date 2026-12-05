import { act } from '@testing-library/react';
import { Activity, type ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import en from '@/messages/en.json';
import { queueFrames } from '@/test/activity-kit';
import { renderWithIntl } from '@/test/renderWithIntl';
import { TransformerVisualizer } from './TransformerVisualizer';
import { transformerMessages } from './TransformerVisualizer.messages';

// The component reads `algorithms.transformer`; the real provider renders the English strings.
vi.unmock('next-intl');

const messages = {
  ...en,
  algorithms: { ...en.algorithms, transformer: transformerMessages },
};
const render = (ui: ReactElement) => renderWithIntl(ui, { messages });

// Motion stays on, so the component starts its flow loop (TransformerVisualizer.tsx, the effect that calls requestAnimationFrame(tick)).
vi.mock('motion/react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('motion/react')>()),
  useReducedMotion: () => false,
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Each instance records whether it was released: disconnected, or every target unobserved. */
function recordObservers<T extends typeof IntersectionObserver | typeof ResizeObserver>(
  name: string,
  Base: T,
) {
  const records: Array<{ disconnected: boolean }> = [];
  const Recorded = class extends (Base as typeof ResizeObserver) {
    private readonly record = { disconnected: false };
    // Radix's useSize releases its observer with unobserve, never disconnect.
    private readonly observed = new Set<Element>();
    constructor(...args: ConstructorParameters<typeof ResizeObserver>) {
      super(...args);
      records.push(this.record);
    }
    override observe(target: Element, options?: ResizeObserverOptions) {
      this.observed.add(target);
      super.observe(target, options);
    }
    override unobserve(target: Element) {
      this.observed.delete(target);
      if (this.observed.size === 0) this.record.disconnected = true;
      super.unobserve(target);
    }
    override disconnect() {
      this.record.disconnected = true;
      super.disconnect();
    }
  };
  vi.stubGlobal(name, Recorded);
  return records;
}

describe('TransformerVisualizer under Activity (E9 A2 row 12)', () => {
  it('releases what it started when hidden under Activity', () => {
    const frames = queueFrames();
    const intersections = recordObservers('IntersectionObserver', IntersectionObserver);
    const resizes = recordObservers('ResizeObserver', ResizeObserver);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const visualizer = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <TransformerVisualizer />
      </Activity>
    );
    const { rerender } = render(visualizer('visible'));
    expect(frames.queued('tick')).toBe(1);
    expect(intersections.length).toBeGreaterThan(0);
    expect(resizes.length).toBeGreaterThan(0);

    act(() => {
      rerender(visualizer('hidden'));
    });

    expect(frames.queued('tick')).toBe(0);
    expect(intersections.filter((observer) => !observer.disconnected)).toHaveLength(0);
    expect(resizes.filter((observer) => !observer.disconnected)).toHaveLength(0);
  });

  describe('flow canvas size', () => {
    // happy-dom lays nothing out: the canvas reports the box the test gives it, from its inline size when one is
    // set (as a browser does), and no box at all while `boxed` is false (display: none before the hide's cleanup).
    const layout = { boxed: true, w: 360, h: 224 };
    const sizeFrom = (inline: string, fallback: number) => Number.parseFloat(inline) || fallback;

    afterEach(() => {
      layout.boxed = true;
      layout.w = 360;
      // Removing the own properties uncovers the inherited ones (HTMLElement.prototype and Element.prototype in happy-dom) again.
      for (const key of ['clientWidth', 'clientHeight', 'getClientRects']) {
        Reflect.deleteProperty(HTMLCanvasElement.prototype, key);
      }
    });

    it('keeps following its container after a frame drawn while the hidden page has no box', () => {
      Object.defineProperties(HTMLCanvasElement.prototype, {
        clientWidth: {
          configurable: true,
          get(this: HTMLCanvasElement) {
            return layout.boxed ? sizeFrom(this.style.width, layout.w) : 0;
          },
        },
        clientHeight: {
          configurable: true,
          get(this: HTMLCanvasElement) {
            return layout.boxed ? sizeFrom(this.style.height, layout.h) : 0;
          },
        },
        getClientRects: {
          configurable: true,
          value(this: HTMLCanvasElement) {
            return layout.boxed ? [new DOMRect(0, 0, this.clientWidth, this.clientHeight)] : [];
          },
        },
      });
      // A 2d context whose every method is a no-op that returns the context (so a gradient takes color stops).
      const context: object = new Proxy({}, { get: () => () => context, set: () => true });
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
        // `never`: the spy types the return from the last getContext overload (a GPU context); the Proxy stands in
        // for the 2d context the draw asks for.
        context as never,
      );
      const frames = queueFrames();
      const visualizer = (mode: 'visible' | 'hidden') => (
        <Activity mode={mode}>
          <TransformerVisualizer />
        </Activity>
      );
      const { container, rerender } = render(visualizer('visible'));
      // The flow canvas, not the hidden export canvas beside it.
      const canvas = container.querySelector<HTMLCanvasElement>('canvas.w-full');
      expect(canvas).not.toBeNull();

      // A frame lands after the hide commit set display: none and before the passive cleanup ran.
      layout.boxed = false;
      act(() => {
        frames.step();
      });
      expect(canvas?.width).toBe(
        Math.round(layout.w * Math.min(window.devicePixelRatio || 1, 2.5)),
      );
      act(() => {
        rerender(visualizer('hidden'));
      });
      layout.boxed = true;
      act(() => {
        rerender(visualizer('visible'));
      });
      act(() => {
        frames.step();
      });

      expect(canvas?.style.width).not.toBe('600px');
      expect(canvas?.width).toBe(
        Math.round(layout.w * Math.min(window.devicePixelRatio || 1, 2.5)),
      );
      expect(canvas?.style.width).toBe('');
      expect(canvas?.style.height).toBe('');

      layout.w = 500;
      act(() => {
        frames.step();
      });
      expect(canvas?.width).toBe(Math.round(500 * Math.min(window.devicePixelRatio || 1, 2.5)));
    });
  });
});

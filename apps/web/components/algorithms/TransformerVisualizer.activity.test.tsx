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
});

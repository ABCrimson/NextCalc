import { act } from '@testing-library/react';
import { Activity } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type LineState, useLine } from '@/lib/line/use-line';
import { trackListeners } from '@/test/activity-kit';
import { renderWithIntl } from '@/test/renderWithIntl';
import { Line } from './line';

vi.unmock('next-intl');
vi.mock('@/lib/line/use-line', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/line/use-line')>();
  return { ...actual, useLine: vi.fn() };
});
vi.mock('@/components/math/math', () => ({
  MathTex: ({ tex }: { tex: string }) => <span data-testid="tex">{tex}</span>,
  warmMathFont: vi.fn(),
}));
// No theme, so no plot: happy-dom resolves no token colour and has no canvas context (line.test.tsx, its plot-theme mock).
vi.mock('@/lib/plot/plot-theme', () => ({ usePlotTheme: () => null }));

afterEach(() => {
  vi.unstubAllGlobals();
});

const EMPTY: LineState = {
  status: 'empty',
  runId: null,
  classification: null,
  views: [],
  withheld: [],
  example: false,
};

describe('Line under Activity (E9 A2 row 33)', () => {
  it('releases what it started when hidden under Activity', () => {
    vi.mocked(useLine).mockReturnValue({
      input: '',
      setInput: vi.fn(),
      commit: vi.fn(),
      state: EMPTY,
      compositionProps: { onCompositionStart: vi.fn(), onCompositionEnd: vi.fn() },
    });
    const documentListeners = trackListeners(document);
    const elementListeners = trackListeners(HTMLElement.prototype);
    const line = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <Line angleUnit="rad" />
      </Activity>
    );
    const { container, rerender } = renderWithIntl(line('visible'));
    const onLineRoot = (target: EventTarget) => target !== container;
    expect(elementListeners.count('focusin', onLineRoot)).toBe(1);
    expect(elementListeners.count('pointerenter', onLineRoot)).toBe(1);
    expect(documentListeners.count('keydown')).toBe(1);

    act(() => {
      rerender(line('hidden'));
    });

    expect(elementListeners.count('focusin', onLineRoot)).toBe(0);
    expect(elementListeners.count('pointerenter', onLineRoot)).toBe(0);
    expect(documentListeners.count('keydown')).toBe(0);
  });
});

import { act } from '@testing-library/react';
import { Activity } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { queueFrames, trackListeners } from '@/test/activity-kit';
import { renderWithIntl } from '@/test/renderWithIntl';
import { LogisticMapRenderer } from './logistic-map-renderer';

vi.unmock('next-intl');

afterEach(() => {
  vi.unstubAllGlobals();
});

const data = Array.from({ length: 60 }, (_, i) => 0.5 + 0.4 * Math.sin(i));

describe('LogisticMapRenderer under Activity (E9 A2 row 18)', () => {
  it('releases what it started when hidden under Activity', () => {
    const frames = queueFrames();
    const listeners = trackListeners(HTMLCanvasElement.prototype);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const renderer = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <LogisticMapRenderer data={data} />
      </Activity>
    );
    const { rerender } = renderWithIntl(renderer('visible'));
    expect(listeners.count('wheel')).toBe(1);
    expect(frames.queued()).toBe(1);

    act(() => {
      rerender(renderer('hidden'));
    });

    expect(listeners.count('wheel')).toBe(0);
    expect(frames.queued()).toBe(0);
  });
});

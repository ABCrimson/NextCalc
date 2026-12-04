import { act, render } from '@testing-library/react';
import { Activity } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { queueFrames, trackListeners } from '@/test/activity-kit';
import { FrequencySpectrumRenderer } from './frequency-spectrum-renderer';

afterEach(() => {
  vi.unstubAllGlobals();
});

const frequencies = Array.from({ length: 64 }, (_, i) => i * 10);
const magnitudes = Array.from({ length: 64 }, (_, i) => Math.abs(Math.sin(i / 5)));

describe('FrequencySpectrumRenderer under Activity (E9 A2 row 8)', () => {
  it('releases what it started when hidden under Activity', () => {
    const frames = queueFrames();
    const listeners = trackListeners(HTMLCanvasElement.prototype);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const renderer = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <FrequencySpectrumRenderer
          frequencies={frequencies}
          magnitudes={magnitudes}
          sampleRate={44100}
        />
      </Activity>
    );
    const { rerender } = render(renderer('visible'));
    expect(listeners.count('wheel')).toBe(1);
    expect(frames.queued()).toBe(1);

    act(() => {
      rerender(renderer('hidden'));
    });

    expect(listeners.count('wheel')).toBe(0);
    expect(frames.queued()).toBe(0);
  });
});

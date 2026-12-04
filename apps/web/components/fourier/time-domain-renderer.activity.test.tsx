import { act, render } from '@testing-library/react';
import { Activity } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { queueFrames, trackListeners } from '@/test/activity-kit';
import { TimeDomainRenderer } from './time-domain-renderer';

afterEach(() => {
  vi.unstubAllGlobals();
});

const signal = Array.from({ length: 256 }, (_, i) => Math.sin((2 * Math.PI * i) / 32));

describe('TimeDomainRenderer under Activity (E9 A2 row 9)', () => {
  it('releases what it started when hidden under Activity', () => {
    const frames = queueFrames();
    const listeners = trackListeners(HTMLCanvasElement.prototype);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const renderer = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <TimeDomainRenderer signal={signal} sampleRate={44100} />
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

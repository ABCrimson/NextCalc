import { act, render } from '@testing-library/react';
import { Activity } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { queueFrames, trackListeners } from '@/test/activity-kit';
import { BifurcationDiagramRenderer } from './bifurcation-diagram-renderer';

afterEach(() => {
  vi.unstubAllGlobals();
});

const SEED = [{ r: 3, x: 0.5 }];
const CANVAS_EVENTS = ['wheel', 'touchstart', 'touchmove', 'touchend', 'touchcancel'] as const;

describe('BifurcationDiagramRenderer under Activity (E9 A2 row 17)', () => {
  it('releases what it started when hidden under Activity', () => {
    const frames = queueFrames();
    const listeners = trackListeners(HTMLCanvasElement.prototype);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const diagram = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <BifurcationDiagramRenderer data={SEED} enableGPU={false} />
      </Activity>
    );
    const { rerender } = render(diagram('visible'));
    expect(CANVAS_EVENTS.map((type) => listeners.count(type))).toEqual([1, 1, 1, 1, 1]);
    expect(frames.queued()).toBe(1);

    act(() => {
      rerender(diagram('hidden'));
    });

    expect(CANVAS_EVENTS.map((type) => listeners.count(type))).toEqual([0, 0, 0, 0, 0]);
    expect(frames.queued()).toBe(0);
  });
});

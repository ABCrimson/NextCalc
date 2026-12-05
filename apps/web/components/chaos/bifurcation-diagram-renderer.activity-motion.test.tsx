import { act, fireEvent, render, screen } from '@testing-library/react';
import { domAnimation, LazyMotion, MotionConfig, MotionGlobalConfig } from 'motion/react';
import { Activity } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { queueFrames } from '@/test/activity-kit';
import { BifurcationDiagramRenderer } from './bifurcation-diagram-renderer';

// test/setup.ts replaces motion/react with a stub whose AnimatePresence passes its children through; this file
// runs the real library, so AnimatePresence keeps an exiting child until its exit animation completes.
vi.unmock('motion/react');

// On a manual clock Motion runs every animation in JS and advances it only when a test drives a frame
// (motion-dom 15.0.1 animation/waapi/supports/waapi.mjs:18-24), so no exit can finish on its own here.
beforeEach(() => {
  MotionGlobalConfig.useManualTiming = true;
});

afterEach(() => {
  MotionGlobalConfig.useManualTiming = false;
  vi.unstubAllGlobals();
});

const SEED = [{ r: 3, x: 0.5 }];

const diagram = (mode: 'visible' | 'hidden') => (
  <LazyMotion features={domAnimation}>
    <MotionConfig reducedMotion="never">
      <Activity mode={mode}>
        <BifurcationDiagramRenderer data={SEED} enableGPU={false} />
      </Activity>
    </MotionConfig>
  </LazyMotion>
);

describe('BifurcationDiagramRenderer under Activity with real motion', () => {
  it('drops the preset list during the hidden render, so it does not fade out on show', () => {
    queueFrames();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const { rerender } = render(diagram('visible'));
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'presets.selectLabel' }));
    });
    expect(document.querySelector('[role="listbox"]')).not.toBeNull();

    act(() => {
      rerender(diagram('hidden'));
    });
    expect(document.querySelector('[role="listbox"]')).toBeNull();
    act(() => {
      rerender(diagram('visible'));
    });

    expect(document.querySelector('[role="listbox"]')).toBeNull();
  });

  it('drops the hover tooltip during the hidden render, so it does not fade out on show', () => {
    queueFrames();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    // happy-dom lays nothing out; the canvas reports an 800 by 600 box so a pointer inside the plot finds a point.
    vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockReturnValue(
      DOMRect.fromRect({ x: 0, y: 0, width: 800, height: 600 }),
    );
    const { rerender } = render(diagram('visible'));
    const canvas = document.querySelector('canvas');
    if (!canvas) throw new Error('canvas missing');
    // Sweep the plot area until the pointer lands within the hover radius of a computed point.
    for (let clientX = 80; clientX < 750 && !screen.queryByText(/^tooltip\.r/); clientX += 8) {
      for (let clientY = 60; clientY < 530 && !screen.queryByText(/^tooltip\.r/); clientY += 8) {
        act(() => {
          fireEvent.mouseMove(canvas, { clientX, clientY });
        });
      }
    }
    expect(screen.queryByText(/^tooltip\.r/)).not.toBeNull();

    act(() => {
      rerender(diagram('hidden'));
    });
    expect(screen.queryByText(/^tooltip\.r/)).toBeNull();
    act(() => {
      rerender(diagram('visible'));
    });

    expect(screen.queryByText(/^tooltip\.r/)).toBeNull();
  });
});

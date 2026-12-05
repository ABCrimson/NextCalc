import { act, fireEvent, render, screen } from '@testing-library/react';
import { domAnimation, LazyMotion, MotionConfig, MotionGlobalConfig } from 'motion/react';
import { Activity } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { queueFrames } from '@/test/activity-kit';
import GraphAlgorithmsPage from './page';

// test/setup.ts replaces motion/react with a stub whose AnimatePresence passes its children through; this file
// runs the real library, so AnimatePresence keeps an exiting child until its exit animation completes.
vi.unmock('motion/react');

// On a manual clock Motion runs every animation in JS instead of through Element.animate
// (motion-dom 15.0.1 animation/waapi/supports/waapi.mjs:18-24); happy-dom's Animation rejects its finished
// promise when Motion cancels it, which would surface as unhandled rejections.
beforeEach(() => {
  MotionGlobalConfig.useManualTiming = true;
});

afterEach(() => {
  MotionGlobalConfig.useManualTiming = false;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('graphs-full page under Activity with real motion', () => {
  it('drops the node context menu during the hidden render, so no exit replays on show', () => {
    queueFrames();
    // happy-dom has no 2D canvas; the particle loop returns before drawing.
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const page = (mode: 'visible' | 'hidden') => (
      <LazyMotion features={domAnimation}>
        <MotionConfig reducedMotion="never">
          <Activity mode={mode}>
            <GraphAlgorithmsPage />
          </Activity>
        </MotionConfig>
      </LazyMotion>
    );
    const { rerender } = render(page('visible'));

    fireEvent.contextMenu(screen.getByRole('button', { name: 'canvas.node:{"id":"A"}' }));
    expect(document.querySelector('[role="menu"]')).not.toBeNull();

    act(() => {
      rerender(page('hidden'));
    });

    // A hidden Activity runs no layout effects, so an exit animation cannot start (or finish) while hidden; the
    // menu must already be gone from the DOM.
    expect(document.querySelector('[role="menu"]')).toBeNull();

    act(() => {
      rerender(page('visible'));
    });
    // Shown again: nothing to replay, the menu stays closed.
    expect(document.querySelector('[role="menu"]')).toBeNull();
  });
});

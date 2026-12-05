import { act, render } from '@testing-library/react';
import { domAnimation, LazyMotion, MotionConfig, MotionGlobalConfig } from 'motion/react';
import { Activity } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ShortcutsModal } from './shortcuts-modal';

// test/setup.ts replaces motion/react with a stub whose AnimatePresence passes its children through; this file
// runs the real library, so AnimatePresence keeps an exiting child until its exit animation completes.
vi.unmock('motion/react');

// On a manual clock Motion runs every animation in JS and advances it only when a test drives a frame
// (motion-dom 15.0.1 animation/waapi/supports/waapi.mjs:18-24), so no exit can finish on its own here.
beforeEach(() => {
  MotionGlobalConfig.useManualTiming = true;
  window.localStorage.clear();
});

afterEach(() => {
  MotionGlobalConfig.useManualTiming = false;
  vi.useRealTimers();
  window.localStorage.clear();
});

const modal = (mode: 'visible' | 'hidden') => (
  <LazyMotion features={domAnimation}>
    <MotionConfig reducedMotion="never">
      <Activity mode={mode}>
        <ShortcutsModal />
      </Activity>
    </MotionConfig>
  </LazyMotion>
);

describe('ShortcutsModal onboarding tip under Activity with real motion', () => {
  it('drops the onboarding tip during the hidden render, so it does not fade out on show', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { rerender } = render(modal('visible'));
    // The tip appears 1.5 s after the first visit's mount.
    act(() => {
      vi.advanceTimersByTime(1500);
    });
    expect(document.querySelector('[aria-label="tipLabel"]')).not.toBeNull();

    act(() => {
      rerender(modal('hidden'));
    });
    expect(document.querySelector('[aria-label="tipLabel"]')).toBeNull();
    act(() => {
      rerender(modal('visible'));
    });

    expect(document.querySelector('[aria-label="tipLabel"]')).toBeNull();
  });
});

import { act, fireEvent, render, screen } from '@testing-library/react';
import { domAnimation, LazyMotion, MotionConfig, MotionGlobalConfig } from 'motion/react';
import { Activity } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ShareButton } from './share-button';

const shareCalculation = vi.hoisted(() => vi.fn());

vi.mock('@apollo/client/react', () => ({ useMutation: () => [shareCalculation] }));
vi.mock('@/lib/share', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/share')>()),
  copyPermalinkUrl: async () => true,
}));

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

const route = (mode: 'visible' | 'hidden') => (
  <LazyMotion features={domAnimation}>
    <MotionConfig reducedMotion="never">
      <Activity mode={mode}>
        <ShareButton expression="2+2" result="4" />
      </Activity>
    </MotionConfig>
  </LazyMotion>
);

describe('ShareButton popover under Activity with real motion', () => {
  it('has no popover panel in the DOM right after the show, so it does not fade out on show', async () => {
    shareCalculation.mockResolvedValue({ data: { shareCalculation: { shortCode: 'abc123' } } });
    // This case takes the writeText path of handleCopy.
    vi.stubGlobal('ClipboardItem', undefined);
    const { rerender } = render(route('visible'));
    fireEvent.click(screen.getByRole('button', { name: 'triggerLabel' }));
    fireEvent.click(await screen.findByRole('button', { name: 'copyLabel' }));
    expect(await screen.findByRole('button', { name: 'copiedLabel' })).toBeInTheDocument();

    // The hide closes the popover in a layout-effect cleanup; the panel's AnimatePresence sits inside the Radix
    // Popover content, and Radix Presence unmounts that content on show, so no exit of the panel can play.
    await act(async () => {
      rerender(route('hidden'));
    });
    await act(async () => {
      rerender(route('visible'));
    });

    expect(screen.queryByText('heading')).toBeNull();
    expect(document.querySelector('[aria-label="panelLabel"]')).toBeNull();
  });
});

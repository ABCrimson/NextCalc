import { act, fireEvent, screen } from '@testing-library/react';
import { domAnimation, LazyMotion, MotionConfig, MotionGlobalConfig } from 'motion/react';
import { Activity, createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '@/messages/en.json';
import { renderWithIntl } from '@/test/renderWithIntl';
import FormulasPage from './page';

vi.unmock('next-intl');
// test/setup.ts replaces motion/react with a stub whose AnimatePresence passes its children through; this file
// runs the real library, so AnimatePresence keeps an exiting child until its exit animation completes.
vi.unmock('motion/react');
vi.mock('@/components/ui/math-renderer', () => ({
  MathRenderer: ({ expression }: { expression: string }) => createElement('span', null, expression),
}));

// On a manual clock Motion runs every animation in JS and advances it only when a test drives a frame
// (motion-dom 15.0.1 animation/waapi/supports/waapi.mjs:18-24), so no exit can finish on its own here.
beforeEach(() => {
  MotionGlobalConfig.useManualTiming = true;
});

afterEach(() => {
  MotionGlobalConfig.useManualTiming = false;
  vi.unstubAllGlobals();
});

/** The formulas page as its route renders it, inside the Activity boundary a client navigation toggles. */
function Route({ mode }: { mode: 'visible' | 'hidden' }) {
  return (
    <LazyMotion features={domAnimation}>
      <MotionConfig reducedMotion="never">
        <Activity mode={mode}>
          <FormulasPage />
        </Activity>
      </MotionConfig>
    </LazyMotion>
  );
}

describe('FormulasPage under Activity with real motion', () => {
  it('drops the copied overlay during the hidden render, so it does not fade out on show', async () => {
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: async () => {} } });
    const { rerender } = renderWithIntl(<Route mode="visible" />, { messages: en });
    fireEvent.click(screen.getByRole('button', { name: /Quadratic Formula/i }));
    expect(await screen.findByText('Copied!')).toBeInTheDocument();

    await act(async () => {
      rerender(<Route mode="hidden" />);
    });
    expect(screen.queryByText('Copied!')).toBeNull();
    await act(async () => {
      rerender(<Route mode="visible" />);
    });

    expect(screen.queryByText('Copied!')).toBeNull();
  });
});

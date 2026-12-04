import { act, render } from '@testing-library/react';
import { Activity } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { trackListeners } from '@/test/activity-kit';
import { ShortcutsModal } from './shortcuts-modal';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('ShortcutsModal under Activity (E9 A2 row 16)', () => {
  it('releases what it started when hidden under Activity', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const listeners = trackListeners(document);
    const modal = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <ShortcutsModal />
      </Activity>
    );
    const { rerender } = render(modal('visible'));
    expect(listeners.count('keydown')).toBe(1);
    // The onboarding's show timer (1.5 s) and auto-dismiss timer (7.5 s) are pending.
    expect(vi.getTimerCount()).toBe(2);

    act(() => {
      rerender(modal('hidden'));
    });

    expect(listeners.count('keydown')).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });
});

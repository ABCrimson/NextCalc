import { act, render } from '@testing-library/react';
import { Activity } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { trackListeners } from '@/test/activity-kit';
import { InstallPWA } from './install-pwa';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('InstallPWA under Activity (E9 A2 row 30)', () => {
  it('releases what it started when hidden under Activity', () => {
    const listeners = trackListeners(window);
    const prompt = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <InstallPWA />
      </Activity>
    );
    const { rerender } = render(prompt('visible'));
    expect(listeners.count('beforeinstallprompt')).toBe(1);
    expect(listeners.count('appinstalled')).toBe(1);

    act(() => {
      rerender(prompt('hidden'));
    });

    expect(listeners.count('beforeinstallprompt')).toBe(0);
    expect(listeners.count('appinstalled')).toBe(0);
  });
});

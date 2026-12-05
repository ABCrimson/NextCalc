import { act, render, screen } from '@testing-library/react';
import { Activity } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { trackListeners } from '@/test/activity-kit';
import { InstallPWA } from './install-pwa';

beforeEach(() => {
  vi.stubGlobal(
    'matchMedia',
    vi.fn().mockImplementation((query: string) => ({ matches: false, media: query })),
  );
  window.localStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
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

  it('closes the install toast on hide, so an install made while hidden leaves none on return', () => {
    const prompt = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <InstallPWA />
      </Activity>
    );
    const { rerender } = render(prompt('visible'));
    act(() => {
      window.dispatchEvent(new Event('beforeinstallprompt', { cancelable: true }));
    });
    expect(screen.getByRole('complementary')).toBeTruthy();

    act(() => {
      rerender(prompt('hidden'));
    });
    // No listener is attached while hidden, so this install goes unseen.
    act(() => {
      window.dispatchEvent(new Event('appinstalled'));
    });
    act(() => {
      rerender(prompt('visible'));
    });

    expect(screen.queryByRole('complementary')).toBeNull();
  });
});

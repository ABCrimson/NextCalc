import { act, render } from '@testing-library/react';
import { Activity } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UNAUTHENTICATED_EVENT } from '@/lib/graphql/client';
import { trackListeners } from '@/test/activity-kit';
import { useUnauthenticatedRedirect } from './use-unauthenticated-redirect';

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Mounts the redirect, as the locale layout's client shell does. */
function Probe() {
  useUnauthenticatedRedirect();
  return null;
}

describe('useUnauthenticatedRedirect under Activity (E9 A2 row 38)', () => {
  it('releases what it started when hidden under Activity', () => {
    const listeners = trackListeners(window);
    const probe = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <Probe />
      </Activity>
    );
    const { rerender } = render(probe('visible'));
    expect(listeners.count(UNAUTHENTICATED_EVENT)).toBe(1);

    act(() => {
      rerender(probe('hidden'));
    });

    expect(listeners.count(UNAUTHENTICATED_EVENT)).toBe(0);
  });
});

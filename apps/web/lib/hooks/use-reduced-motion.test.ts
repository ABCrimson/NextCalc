import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getAccessibleAnimationProps, useReducedMotion } from './use-reduced-motion';

function mockMatchMedia(initial: boolean) {
  let matches = initial;
  const listeners = new Set<() => void>();
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches() {
      return matches;
    },
    media: query,
    addEventListener: (_: string, l: () => void) => listeners.add(l),
    removeEventListener: (_: string, l: () => void) => listeners.delete(l),
  }));
  return (next: boolean) => {
    matches = next;
    for (const l of listeners) l();
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('useReducedMotion', () => {
  it('is true on the first render when the preference is set', () => {
    mockMatchMedia(true);
    const seen: boolean[] = [];
    renderHook(() => {
      const v = useReducedMotion();
      seen.push(v);
      return v;
    });
    expect(seen[0]).toBe(true);
  });

  it('tracks live changes', () => {
    const set = mockMatchMedia(false);
    const { result } = renderHook(() => useReducedMotion());
    expect(result.current).toBe(false);
    act(() => set(true));
    expect(result.current).toBe(true);
  });

  it('removes opacity/offset animation when reduced', () => {
    expect(getAccessibleAnimationProps(true).transition.duration).toBe(0);
  });
});

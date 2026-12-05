import { act, render } from '@testing-library/react';
import { Activity } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { trackListeners } from '@/test/activity-kit';

const { push } = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock('@/i18n/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('next-intl', () => ({
  useTranslations: () => (key: string) => `t:${key}`,
}));
vi.mock('@/lib/stores/calculator-store', () => ({
  useCalculatorDispatch: () => vi.fn(),
  useCalculatorHistory: () => [],
}));

import { CommandPalette } from './command-palette';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('CommandPalette under Activity (E9 A2 row 31)', () => {
  it('releases what it started when hidden under Activity', () => {
    const listeners = trackListeners(document);
    const palette = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <CommandPalette />
      </Activity>
    );
    const { rerender } = render(palette('visible'));
    // The palette's own listener (command-palette.tsx, the keydown effect) and modern-cmdk's KeyboardShortcutRegistry's, which
    // the Command adds on mount and suspends on hide (modern-cmdk dist/core/index.mjs:631, :637-646).
    expect(listeners.count('keydown')).toBe(2);

    act(() => {
      rerender(palette('hidden'));
    });

    expect(listeners.count('keydown')).toBe(0);
  });
});

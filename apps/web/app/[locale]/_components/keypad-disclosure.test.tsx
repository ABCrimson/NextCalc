/**
 * The home Keypad disclosure (ruling 92): closed above 40rem and open below on a first visit, the stored choice
 * wins, the keypad mounts only while open, and the scope it provides to the keypad's key handlers is the
 * <details> element (ruling 106, E19). HomeLine passes the calculator store's angle mode (ruling 103).
 */
import { act, render, screen } from '@testing-library/react';
import { type RefObject, use } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { isOutsideKeypadScope, KeypadScopeContext } from '@/components/calculator/keypad-scope';
import { useCalculatorStore } from '@/lib/stores/calculator-store';
import { HomeLine } from './home-line';
import {
  KEYPAD_NARROW_QUERY,
  KEYPAD_OPEN_STORAGE_KEY,
  KeypadDisclosure,
} from './keypad-disclosure';

vi.mock('@/components/line/line', () => ({
  Line: ({ angleUnit }: { angleUnit: 'rad' | 'deg' }) => (
    <div data-testid="line" data-angle={angleUnit} />
  ),
}));

/** `matches` for the narrow query only when `narrow`; the setup mock answers false otherwise. */
function viewport(narrow: boolean): void {
  vi.mocked(window.matchMedia).mockImplementation(
    (query: string) =>
      ({
        matches: narrow && query === KEYPAD_NARROW_QUERY,
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(() => true),
      }) as unknown as MediaQueryList,
  );
}

const seenScope = vi.fn<(scope: RefObject<HTMLElement | null> | null) => void>();

/** Stands in for the calculator: records the scope it reads, renders one key. */
function ScopeProbe() {
  seenScope(use(KeypadScopeContext));
  return <button type="button">keypad key</button>;
}

function renderDisclosure() {
  render(
    <KeypadDisclosure summary="Keypad">
      <ScopeProbe />
    </KeypadDisclosure>,
  );
  return screen.getByTestId('keypad-disclosure') as HTMLDetailsElement;
}

/** What a click on the summary does: the browser flips `open` and fires `toggle`. */
function userToggle(details: HTMLDetailsElement, open: boolean): void {
  act(() => {
    details.open = open;
    details.dispatchEvent(new Event('toggle'));
  });
}

describe('KeypadDisclosure (ruling 92)', () => {
  it('is closed above 40rem on a first visit and mounts no keypad', () => {
    viewport(false);
    const details = renderDisclosure();
    expect(details.tagName).toBe('DETAILS');
    expect(details.id).toBe('keypad-disclosure');
    expect(details.open).toBe(false);
    expect(screen.getByText('Keypad').tagName).toBe('SUMMARY');
    expect(screen.queryByRole('button', { name: 'keypad key' })).toBeNull();
    expect(localStorage.getItem(KEYPAD_OPEN_STORAGE_KEY)).toBeNull();
  });

  it('is open below 40rem on a first visit, mounts the keypad and stores no choice', () => {
    viewport(true);
    const details = renderDisclosure();
    expect(details.open).toBe(true);
    expect(screen.getByRole('button', { name: 'keypad key' })).toBeInTheDocument();
    expect(localStorage.getItem(KEYPAD_OPEN_STORAGE_KEY)).toBeNull();
  });

  it('lets the stored choice win over the viewport default', () => {
    viewport(false);
    localStorage.setItem(KEYPAD_OPEN_STORAGE_KEY, 'true');
    const { unmount } = render(
      <KeypadDisclosure summary="Keypad">
        <ScopeProbe />
      </KeypadDisclosure>,
    );
    expect((screen.getByTestId('keypad-disclosure') as HTMLDetailsElement).open).toBe(true);
    unmount();

    viewport(true);
    localStorage.setItem(KEYPAD_OPEN_STORAGE_KEY, 'false');
    const details = renderDisclosure();
    expect(details.open).toBe(false);
    expect(screen.queryByRole('button', { name: 'keypad key' })).toBeNull();
  });

  it('stores a user toggle and mounts the keypad only while open', () => {
    viewport(false);
    const details = renderDisclosure();
    userToggle(details, true);
    expect(localStorage.getItem(KEYPAD_OPEN_STORAGE_KEY)).toBe('true');
    expect(screen.getByRole('button', { name: 'keypad key' })).toBeInTheDocument();
    userToggle(details, false);
    expect(localStorage.getItem(KEYPAD_OPEN_STORAGE_KEY)).toBe('false');
    expect(screen.queryByRole('button', { name: 'keypad key' })).toBeNull();
  });

  it('provides the <details> element as the keypad key scope (ruling 106)', () => {
    viewport(true);
    const details = renderDisclosure();
    const scope = seenScope.mock.calls.at(-1)?.[0] ?? null;
    expect(scope?.current).toBe(details);
    const key = screen.getByRole('button', { name: 'keypad key' });
    expect(isOutsideKeypadScope(scope, key)).toBe(false);
    expect(isOutsideKeypadScope(scope, document.body)).toBe(true);
    expect(isOutsideKeypadScope(scope, null)).toBe(true);
    expect(isOutsideKeypadScope(null, document.body)).toBe(false);
    expect(isOutsideKeypadScope({ current: null }, key)).toBe(true);
  });
});

describe('HomeLine (ruling 103)', () => {
  it('runs the Line in the calculator store angle mode', async () => {
    render(<HomeLine />);
    expect(screen.getByTestId('line')).toHaveAttribute('data-angle', 'deg');
    await act(async () => {
      await useCalculatorStore.getState().dispatch({ type: 'SET_ANGLE_MODE', payload: 'rad' });
    });
    expect(screen.getByTestId('line')).toHaveAttribute('data-angle', 'rad');
  });
});

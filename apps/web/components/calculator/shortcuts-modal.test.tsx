import { fireEvent, render, screen } from '@testing-library/react';
import { type ReactNode, useRef } from 'react';
import { describe, expect, it } from 'vitest';
import { KeypadScopeContext } from './keypad-scope';
import { ShortcutsModal } from './shortcuts-modal';

describe('ShortcutsModal key list', () => {
  it('shows the ASCII hyphen-minus the user presses, not U+2212', () => {
    render(<ShortcutsModal />);
    fireEvent.keyDown(document, { key: '?' });
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).not.toContain('\u2212');
    const keys = Array.from(dialog.querySelectorAll('kbd'), (k) => k.textContent);
    expect(keys).toContain('-');
  });

  it('renders every heading and description from message keys', () => {
    render(<ShortcutsModal />);
    fireEvent.keyDown(document, { key: '?' });
    const dialog = screen.getByRole('dialog');

    expect(screen.getByText('title')).toBeTruthy();
    for (const heading of ['categoryCalculator', 'categoryNavigation', 'categoryGeneral']) {
      expect(screen.getByRole('heading', { name: heading })).toBeTruthy();
    }
    for (const id of [
      'calcDigits',
      'calcEvaluate',
      'navTab',
      'navEscape',
      'genOpen',
      'genSolver',
    ]) {
      expect(screen.getByText(id)).toBeTruthy();
    }
    expect(screen.getByRole('button', { name: 'openLabel', hidden: true })).toBeTruthy();
    // No English description string survives in the dialog.
    expect(dialog.textContent).not.toMatch(/Evaluate expression|Keyboard Shortcuts/);
  });

  it('keeps key names literal', () => {
    render(<ShortcutsModal />);
    fireEvent.keyDown(document, { key: '?' });
    const keys = Array.from(
      screen.getByRole('dialog').querySelectorAll('kbd'),
      (k) => k.textContent,
    );
    expect(keys).toEqual(expect.arrayContaining(['Enter', 'Esc', 'Tab', 'Backspace', 'Alt', 'P']));
  });
});

function Scoped({ children }: { children: ReactNode }) {
  const scope = useRef<HTMLDivElement>(null);
  return (
    <KeypadScopeContext value={scope}>
      <div ref={scope}>{children}</div>
    </KeypadScopeContext>
  );
}

describe('ShortcutsModal hotkey scope (ruling 106, E19)', () => {
  it('opens no dialog for ? typed outside the provided scope', () => {
    render(
      <Scoped>
        <ShortcutsModal />
      </Scoped>,
    );
    expect(fireEvent.keyDown(document.body, { key: '?' })).toBe(true);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('opens the dialog for ? typed inside the scope', () => {
    render(
      <Scoped>
        <button type="button">inside</button>
        <ShortcutsModal />
      </Scoped>,
    );
    fireEvent.keyDown(screen.getByRole('button', { name: 'inside' }), { key: '?' });
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});

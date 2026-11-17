import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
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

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
});

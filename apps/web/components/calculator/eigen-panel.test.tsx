import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { EigenPanel } from './eigen-panel';

function setCell(row: number, col: number, value: string) {
  fireEvent.change(screen.getByLabelText(`Row ${row}, column ${col}`), {
    target: { value },
  });
}

describe('EigenPanel complex eigenvalues', () => {
  it('reports ±i and λ² + 1 for the 90° rotation matrix instead of an unconverged diagonal', async () => {
    const user = userEvent.setup();
    render(<EigenPanel />);

    setCell(1, 1, '0');
    setCell(1, 2, '-1');
    setCell(2, 1, '1');
    setCell(2, 2, '0');
    await user.click(screen.getByRole('button', { name: /compute eigenvalues/i }));
    await screen.findByRole('region', { name: 'Eigendecomposition results' }, { timeout: 15_000 });

    // det(λI − A) = λ² + 1, roots ±i.
    expect(
      screen.getByLabelText('Characteristic polynomial: p(\\lambda) = \\lambda^{2} + 1'),
    ).toBeTruthy();
    expect(screen.getByLabelText('Eigenvalue 1 equals 0 + 1i')).toBeTruthy();
    expect(screen.getByLabelText('Eigenvalue 2 equals 0 - 1i')).toBeTruthy();
    expect(screen.queryByLabelText('Eigenvalue 1 equals 0')).toBeNull();
    expect(screen.getByText('complexNotice')).toBeTruthy();
  });

  it('keeps the real decomposition for [[4,1],[2,3]] (λ = 5, 2)', async () => {
    const user = userEvent.setup();
    render(<EigenPanel />);
    await user.click(screen.getByRole('button', { name: /compute eigenvalues/i }));
    await screen.findByRole('region', { name: 'Eigendecomposition results' }, { timeout: 15_000 });

    expect(
      screen.getByLabelText(
        'Characteristic polynomial: p(\\lambda) = \\lambda^{2} - 7\\lambda + 10',
      ),
    ).toBeTruthy();
    expect(screen.getByLabelText('Eigenvalue 1 equals 5')).toBeTruthy();
    expect(screen.getByLabelText('Eigenvalue 2 equals 2')).toBeTruthy();
    expect(screen.queryByText('complexNotice')).toBeNull();
  });
});

describe('EigenPanel input validation', () => {
  it('rejects a non-numeric cell such as "1/2" instead of computing with a partial parse', async () => {
    const user = userEvent.setup();
    render(<EigenPanel />);

    setCell(1, 1, '1/2');
    expect(screen.getByLabelText('Row 1, column 1').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByLabelText('Row 1, column 2').getAttribute('aria-invalid')).toBe('false');
    await user.click(screen.getByRole('button', { name: /compute eigenvalues/i }));

    expect(await screen.findByRole('alert')).toBeTruthy();
    // The global next-intl mock renders `key:${JSON.stringify(values)}`.
    expect(screen.getByText('invalidCell:{"row":1,"col":1}')).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Eigendecomposition results' })).toBeNull();
  });
});

describe('EigenPanel keyboard access', () => {
  it('lets Left/Right move the caret inside a cell and leave it only from the edge', async () => {
    const user = userEvent.setup();
    render(<EigenPanel />);
    const cell = screen.getByLabelText('Row 1, column 1') as HTMLInputElement;
    const right = screen.getByLabelText('Row 1, column 2');

    await user.clear(cell);
    await user.type(cell, '-1.25');
    expect(cell.value).toBe('-1.25');

    cell.setSelectionRange(2, 2);
    await user.keyboard('{ArrowRight}');
    expect(document.activeElement).toBe(cell);

    cell.setSelectionRange(5, 5);
    await user.keyboard('{ArrowRight}');
    expect(document.activeElement).toBe(right);

    await user.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(screen.getByLabelText('Row 2, column 2'));
  });

  it('exposes the size selector as a radio group with arrow-key selection', async () => {
    const user = userEvent.setup();
    render(<EigenPanel />);
    const group = screen.getByRole('radiogroup', { name: 'Matrix size:' });
    const two = within(group).getByRole('radio', { name: '2×2' });
    expect(two.getAttribute('aria-checked')).toBe('true');

    two.focus();
    // Hold the key: Radix moves focus on a deferred tick and checks the radio
    // that receives focus while an arrow key is down, as in a real browser.
    await user.keyboard('{ArrowRight>}');
    const three = within(group).getByRole('radio', { name: '3×3' });
    await waitFor(() => {
      expect(document.activeElement).toBe(three);
      expect(three.getAttribute('aria-checked')).toBe('true');
    });
    await user.keyboard('{/ArrowRight}');
    expect(screen.getByLabelText('Row 3, column 3')).toBeTruthy();
  });
});

import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { MatrixPanel } from './matrix-panel';

function resize(matrix: 'A' | 'B', rows: number, cols: number) {
  fireEvent.change(screen.getByLabelText(`Number of rows in matrix ${matrix}`), {
    target: { value: String(rows) },
  });
  fireEvent.change(screen.getByLabelText(`Number of columns in matrix ${matrix}`), {
    target: { value: String(cols) },
  });
}

function setCell(matrix: 'A' | 'B', row: number, col: number, value: number) {
  fireEvent.change(screen.getByLabelText(`${matrix} row ${row} column ${col}`), {
    target: { value: String(value) },
  });
}

describe('MatrixPanel per-matrix dimensions', () => {
  it('multiplies a 2x3 by a 3x2', async () => {
    const user = userEvent.setup();
    render(<MatrixPanel />);

    resize('A', 2, 3);
    resize('B', 3, 2);
    // A = [[1,2,3],[4,5,6]], B = [[7,8],[9,10],[11,12]]
    [
      [1, 2, 3],
      [4, 5, 6],
    ].forEach((row, i) => {
      row.forEach((v, j) => {
        setCell('A', i + 1, j + 1, v);
      });
    });
    [
      [7, 8],
      [9, 10],
      [11, 12],
    ].forEach((row, i) => {
      row.forEach((v, j) => {
        setCell('B', i + 1, j + 1, v);
      });
    });

    const multiply = screen.getByRole('button', { name: /multiply matrix a and b/i });
    expect((multiply as HTMLButtonElement).disabled).toBe(false);
    await user.click(multiply);

    const result = await screen.findByRole('group', { name: /result matrix/i });
    await waitFor(() => {
      expect(
        within(result)
          .getAllByText(/\d/)
          .map((c) => c.textContent),
      ).toEqual(['58.0000', '64.0000', '139.0000', '154.0000']);
    });
  });

  it('enables each operation from its own shape rule', () => {
    render(<MatrixPanel />);
    const btn = (name: RegExp) => screen.getByRole('button', { name }) as HTMLButtonElement;

    resize('A', 2, 3);
    resize('B', 3, 2);
    expect(btn(/add matrix a and b/i).disabled).toBe(true);
    expect(btn(/subtract matrix b from a/i).disabled).toBe(true);
    expect(btn(/multiply matrix a and b/i).disabled).toBe(false);
    expect(btn(/determinant of a/i).disabled).toBe(true);

    resize('A', 3, 3);
    expect(btn(/determinant of a/i).disabled).toBe(false);
    expect(btn(/determinant of b/i).disabled).toBe(true);
    expect(btn(/multiply matrix a and b/i).disabled).toBe(false);
    resize('B', 3, 3);
    expect(btn(/add matrix a and b/i).disabled).toBe(false);
    resize('B', 2, 3);
    expect(btn(/multiply matrix a and b/i).disabled).toBe(true);
  });

  it('copying a result into A leaves B exactly as shown', async () => {
    const user = userEvent.setup();
    render(<MatrixPanel />);
    resize('A', 2, 3);
    resize('B', 2, 2);

    await user.click(screen.getByRole('button', { name: /transpose matrix a/i }));
    await screen.findByRole('group', { name: /result matrix/i });
    await user.click(screen.getByRole('button', { name: /result options/i }));
    await user.click(await screen.findByRole('menuitem', { name: /matrix b/i }));

    // B now holds the 3x2 transpose; A keeps 2x3
    expect((screen.getByLabelText('Number of rows in matrix B') as HTMLInputElement).value).toBe(
      '3',
    );
    expect((screen.getByLabelText('Number of columns in matrix B') as HTMLInputElement).value).toBe(
      '2',
    );
    expect((screen.getByLabelText('Number of rows in matrix A') as HTMLInputElement).value).toBe(
      '2',
    );
    expect((screen.getByLabelText('Number of columns in matrix A') as HTMLInputElement).value).toBe(
      '3',
    );
  });
});

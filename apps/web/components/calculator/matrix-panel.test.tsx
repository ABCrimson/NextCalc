import { Matrix } from '@nextcalc/math-engine/matrix';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '@/test/renderWithIntl';
import { MatrixPanel } from './matrix-panel';
import { matrixPanelMessages } from './matrix-panel.test-messages';

// The global next-intl mock echoes keys; these tests render the real provider.
vi.unmock('next-intl');

function render(ui: ReactElement) {
  return renderWithIntl(ui, { messages: { matrixPanel: matrixPanelMessages } });
}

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

describe('MatrixPanel operation button names', () => {
  // The name is the visible text (a superscript counts as its own word) followed by a
  // visually hidden description, so speech input can use what is on screen (WCAG 2.5.3).
  it('starts every operation button name with its visible text (WCAG 2.5.3)', () => {
    render(<MatrixPanel />);
    for (const name of [
      'Reset to Identity',
      'A + B Add matrix A and B',
      'A − B Subtract matrix B from A',
      'A × B Multiply matrix A and B',
      'A T Transpose matrix A',
      'B T Transpose matrix B',
      'det(A) Calculate determinant of A',
      'det(B) Calculate determinant of B',
      'A -1 Calculate inverse of A',
      'B -1 Calculate inverse of B',
    ]) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument();
    }
  });
});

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

/** Deterministic pseudo-random integers in [-4, 5] so a failure reproduces. */
function seeded(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return (state % 10) - 4;
  };
}

function randomData(rows: number, cols: number, next: () => number): number[][] {
  return Array.from({ length: rows }, () => Array.from({ length: cols }, next));
}

function fillMatrix(label: 'A' | 'B', data: number[][]) {
  resize(label, data.length, data[0]?.length ?? 1);
  data.forEach((row, i) => {
    row.forEach((v, j) => {
      setCell(label, i + 1, j + 1, v);
    });
  });
}

/** The rows of the displayed result matrix, read from its grid. */
function readResult(name: string | RegExp = /result matrix/i): number[][] {
  const group = screen.getByRole('group', { name });
  const cells = within(group)
    .getAllByText(/\d/)
    .map((c) => Number(c.textContent));
  const cols = Number.parseInt(
    group.style.gridTemplateColumns.match(/repeat\((\d+)/)?.[1] ?? '1',
    10,
  );
  return Array.from({ length: cells.length / cols }, (_, i) =>
    cells.slice(i * cols, (i + 1) * cols),
  );
}

describe('MatrixPanel shape rules (unmocked engine)', () => {
  it.each([
    [1, 3, 2],
    [2, 3, 4],
    [3, 1, 3],
  ])(
    'with m=%i, n=%i, p=%i, A(m x n) times B(n x p) is the true m x p product',
    async (m, n, p) => {
      const user = userEvent.setup();
      render(<MatrixPanel />);
      const next = seeded(m * 100 + n * 10 + p);
      const a = randomData(m, n, next);
      const b = randomData(n, p, next);
      fillMatrix('A', a);
      fillMatrix('B', b);

      await user.click(screen.getByRole('button', { name: /multiply matrix a and b/i }));
      await screen.findByRole('group', { name: /result matrix/i });

      const expected = a.map((row) =>
        Array.from({ length: p }, (_, j) =>
          row.reduce((sum, v, k) => sum + v * (b[k]?.[j] ?? 0), 0),
        ),
      );
      await waitFor(() => {
        expect(readResult()).toEqual(expected);
      });
    },
  );

  it('refuses a product with mismatched inner dimensions: no result and no alert', async () => {
    const user = userEvent.setup();
    render(<MatrixPanel />);
    resize('A', 2, 3);
    resize('B', 2, 2);

    const multiply = screen.getByRole('button', { name: /multiply matrix a and b/i });
    expect((multiply as HTMLButtonElement).disabled).toBe(true);
    await user.click(multiply);

    expect(screen.queryByRole('group', { name: /result matrix/i })).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows the engine error in the alert when an operation throws', async () => {
    const user = userEvent.setup();
    render(<MatrixPanel />);
    fillMatrix('A', [
      [1, 2],
      [2, 4],
    ]);

    await user.click(screen.getByRole('button', { name: /calculate inverse of a/i }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent?.length ?? 0).toBeGreaterThan(0);
    expect(screen.queryByRole('group', { name: /result matrix/i })).toBeNull();
  });
});

describe('MatrixPanel QR(A) (unmocked engine)', () => {
  it.each([
    [3, 3],
    [3, 2],
    [2, 3],
  ])(
    'QR of a %i x %i matrix returns a square orthogonal Q with R upper triangular',
    async (m, n) => {
      const user = userEvent.setup();
      render(<MatrixPanel />);
      const a = randomData(m, n, seeded(m * 31 + n));
      fillMatrix('A', a);

      await user.click(screen.getByText('QR(A)'));
      await screen.findByRole('group', { name: 'Result matrix Q' });
      const shown = readResult('Result matrix Q');
      const shownR = readResult('Result matrix R');
      expect(shown).toHaveLength(m);
      for (const row of shown) expect(row).toHaveLength(m);

      // The grid rounds to 4 decimals; the engine factors carry the 1e-9 checks.
      const { Q, R } = new Matrix(a).qrDecomposition();
      Q.toArray().forEach((row, i) => {
        row.forEach((v, j) => {
          expect(Math.abs(v - (shown[i]?.[j] ?? Number.NaN))).toBeLessThan(5e-5);
        });
      });
      Q.transpose()
        .multiply(Q)
        .toArray()
        .forEach((row, i) => {
          row.forEach((v, j) => {
            expect(Math.abs(v - (i === j ? 1 : 0))).toBeLessThan(1e-9);
          });
        });
      R.toArray().forEach((row, i) => {
        row.forEach((v, j) => {
          expect(Math.abs(v - (shownR[i]?.[j] ?? Number.NaN))).toBeLessThan(5e-5);
          if (i > j) expect(Math.abs(v)).toBeLessThan(1e-9);
        });
      });
      Q.multiply(R)
        .toArray()
        .forEach((row, i) => {
          row.forEach((v, j) => {
            expect(Math.abs(v - (a[i]?.[j] ?? Number.NaN))).toBeLessThan(1e-9);
          });
        });
    },
  );
});

describe('MatrixPanel condition number (unmocked engine)', () => {
  it('renders Infinity for a singular matrix', async () => {
    const user = userEvent.setup();
    render(<MatrixPanel />);
    fillMatrix('A', [
      [1, 2],
      [2, 4],
    ]);

    await user.click(screen.getByText('κ(A)'));

    const region = await screen.findByRole('region', { name: 'Result' });
    expect(within(region).getByText('Infinity')).toBeTruthy();
  });

  it('renders 1 for the identity matrix', async () => {
    const user = userEvent.setup();
    render(<MatrixPanel />);

    await user.click(screen.getByText('κ(A)'));

    const region = await screen.findByRole('region', { name: 'Result' });
    expect(within(region).getByText('1')).toBeTruthy();
  });
});

describe('MatrixPanel copy feedback timer', () => {
  it('re-arming clears the previous timer and unmount clears the last one', async () => {
    const user = userEvent.setup();
    const setSpy = vi.spyOn(globalThis, 'setTimeout');
    const clearSpy = vi.spyOn(globalThis, 'clearTimeout');
    /** Timer ids handed out for the copy-feedback timeout. */
    const feedbackIds = () =>
      setSpy.mock.calls.flatMap((call, i) =>
        call[1] === 2000 ? [setSpy.mock.results[i]?.value] : [],
      );
    try {
      const view = render(<MatrixPanel />);
      await user.click(screen.getByRole('button', { name: /determinant of a/i }));
      const copy = await screen.findByRole('button', { name: /copy result to clipboard/i });

      await user.click(copy);
      await user.click(copy);

      await waitFor(() => {
        expect(feedbackIds()).toHaveLength(2);
      });
      const [first, second] = feedbackIds();
      expect(clearSpy).toHaveBeenCalledWith(first);

      view.unmount();
      expect(clearSpy).toHaveBeenCalledWith(second);
    } finally {
      setSpy.mockRestore();
      clearSpy.mockRestore();
    }
  });
});

describe('MatrixPanel eigenvalues (unmocked engine)', () => {
  it('shows both eigenvalues of maximal modulus for [[0,1],[1,0]]', async () => {
    const user = userEvent.setup();
    render(<MatrixPanel />);
    fillMatrix('A', [
      [0, 1],
      [1, 0],
    ]);

    await user.click(screen.getByText('λ(A)'));

    const region = await screen.findByRole('region', { name: 'Result' });
    expect(within(region).getByText('λ = 1, -1')).toBeTruthy();
  });

  it('shows the complex pair of [[0,-1],[1,0]] as ±i', async () => {
    const user = userEvent.setup();
    render(<MatrixPanel />);
    fillMatrix('A', [
      [0, -1],
      [1, 0],
    ]);

    await user.click(screen.getByText('λ(A)'));

    const region = await screen.findByRole('region', { name: 'Result' });
    expect(within(region).getByText('λ = 0 + 1i, 0 - 1i')).toBeTruthy();
  });

  it('shows the single dominant eigenvalue 5 of [[4,1],[2,3]]', async () => {
    const user = userEvent.setup();
    render(<MatrixPanel />);
    fillMatrix('A', [
      [4, 1],
      [2, 3],
    ]);

    await user.click(screen.getByText('λ(A)'));

    const region = await screen.findByRole('region', { name: 'Result' });
    expect(within(region).getByText('λ = 5')).toBeTruthy();
  });
});

describe('MatrixPanel result kinds (unmocked engine)', () => {
  const product = (x: number[][], y: number[][]) =>
    x.map((row) => y[0]?.map((_, j) => row.reduce((s, v, k) => s + v * (y[k]?.[j] ?? 0), 0)) ?? []);

  it('shows both Q and R for the QR of a 2x2 matrix', async () => {
    const user = userEvent.setup();
    render(<MatrixPanel />);
    const a = [
      [1, 2],
      [3, 4],
    ];
    fillMatrix('A', a);

    await user.click(screen.getByText('QR(A)'));
    await screen.findByRole('group', { name: 'Result matrix Q' });

    const q = readResult('Result matrix Q');
    const r = readResult('Result matrix R');
    product(q, r).forEach((row, i) => {
      row.forEach((v, j) => {
        expect(v).toBeCloseTo(a[i]?.[j] ?? Number.NaN, 3);
      });
    });
    expect(Math.abs(r[1]?.[0] ?? 1)).toBeLessThan(1e-9);
  });

  it('shows P, L and U for the LU of a matrix, with PA = LU', async () => {
    const user = userEvent.setup();
    render(<MatrixPanel />);
    const a = [
      [1, 2],
      [3, 4],
    ];
    fillMatrix('A', a);

    await user.click(screen.getByText('LU(A)'));
    await screen.findByRole('group', { name: 'Result matrix U' });

    const p = readResult('Result matrix P');
    const l = readResult('Result matrix L');
    const u = readResult('Result matrix U');
    const pa = product(p, a);
    product(l, u).forEach((row, i) => {
      row.forEach((v, j) => {
        expect(v).toBeCloseTo(pa[i]?.[j] ?? Number.NaN, 3);
      });
    });
  });

  it('lists the single null-space vector of [[1,2],[2,4]]', async () => {
    const user = userEvent.setup();
    render(<MatrixPanel />);
    fillMatrix('A', [
      [1, 2],
      [2, 4],
    ]);

    await user.click(screen.getByText('null(A)'));

    const items = await screen.findAllByRole('listitem');
    expect(items).toHaveLength(1);
    const [x = Number.NaN, y = Number.NaN] = within(items[0] as HTMLElement)
      .getAllByText(/\d/)
      .filter((c) => c.classList.contains('font-mono'))
      .map((c) => Number(c.textContent));
    expect(x + 2 * y).toBeCloseTo(0, 3);
    expect(Math.abs(x) + Math.abs(y)).toBeGreaterThan(0.1);
  });

  it('lists both null-space vectors of a rank-1 3x3 matrix', async () => {
    const user = userEvent.setup();
    render(<MatrixPanel />);
    fillMatrix('A', [
      [1, 2, 3],
      [2, 4, 6],
      [3, 6, 9],
    ]);

    await user.click(screen.getByText('null(A)'));

    const items = await screen.findAllByRole('listitem');
    expect(items).toHaveLength(2);
    for (const item of items) {
      const [x = Number.NaN, y = Number.NaN, z = Number.NaN] = within(item)
        .getAllByText(/\d/)
        .filter((c) => c.classList.contains('font-mono'))
        .map((c) => Number(c.textContent));
      expect(x + 2 * y + 3 * z).toBeCloseTo(0, 3);
    }
  });

  it('says the null space is trivial in words, not as a zero scalar', async () => {
    const user = userEvent.setup();
    render(<MatrixPanel />);

    await user.click(screen.getByText('null(A)'));

    expect(await screen.findByText('Nullspace: trivial (only the zero vector)')).toBeTruthy();
    expect(screen.queryByText('0.00000000')).toBeNull();
    expect(screen.queryByRole('listitem')).toBeNull();
  });

  it('says the column space is empty for the zero matrix', async () => {
    const user = userEvent.setup();
    render(<MatrixPanel />);
    await user.click(screen.getAllByText('Preset')[0] as HTMLElement);
    await user.click(await screen.findByRole('menuitem', { name: /zero matrix/i }));

    await user.click(screen.getByText('col(A)'));

    expect(await screen.findByText('Column space: empty')).toBeTruthy();
  });

  it('shows the determinant of [[1,2],[3,4]] as -2', async () => {
    const user = userEvent.setup();
    render(<MatrixPanel />);
    fillMatrix('A', [
      [1, 2],
      [3, 4],
    ]);

    await user.click(screen.getByRole('button', { name: /determinant of a/i }));

    const region = await screen.findByRole('region', { name: 'Result' });
    expect(within(region).getByText('-2')).toBeTruthy();
    expect(within(region).queryByText('-2.00000000')).toBeNull();
  });

  it('shows the LaTeX source of a result in a code element', async () => {
    const user = userEvent.setup();
    render(<MatrixPanel />);

    await user.click(screen.getByRole('button', { name: /transpose matrix a/i }));
    await screen.findByRole('group', { name: /result matrix/i });

    const code = document.querySelector('details code');
    expect(code?.textContent).toBe(
      String.raw`A^{T} = \begin{bmatrix} 1 & 0 \\ 0 & 1 \end{bmatrix}`,
    );
  });

  it('copies both factors of a QR result, each named', async () => {
    const user = userEvent.setup();
    render(<MatrixPanel />);
    fillMatrix('A', [
      [1, 2],
      [3, 4],
    ]);

    await user.click(screen.getByText('QR(A)'));
    await screen.findByRole('group', { name: 'Result matrix Q' });
    await user.click(screen.getByRole('button', { name: /result options/i }));
    await user.click(await screen.findByRole('menuitem', { name: /copy to clipboard/i }));

    const copied = await navigator.clipboard.readText();
    const { Q, R } = new Matrix([
      [1, 2],
      [3, 4],
    ]).qrDecomposition();
    const rows = (m: Matrix) =>
      m
        .toArray()
        .map((row) => row.join('\t'))
        .join('\n');
    expect(copied).toBe(`Q\n${rows(Q)}\n\nR\n${rows(R)}`);
  });

  it('documents LU as PA = LU in the help text', async () => {
    const user = userEvent.setup();
    render(<MatrixPanel />);
    await user.click(screen.getByText(matrixPanelMessages.help.title));
    const help = screen.getByText(matrixPanelMessages.help.title).closest('details');
    expect(help?.textContent).toContain('PA = LU');
    expect(help?.textContent).not.toContain('A = PLU');
  });
});

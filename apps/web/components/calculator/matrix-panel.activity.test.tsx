import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Activity, type ReactNode, useState, useTransition } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '@/test/renderWithIntl';
import { MatrixPanel } from './matrix-panel';
import { matrixPanelMessages } from './matrix-panel.test-messages';

// The global next-intl mock echoes keys; these tests render the real provider.
vi.unmock('next-intl');

/** The matrix page as the route renders it, inside the Activity boundary a client navigation toggles. */
function Route({ mode }: { mode: 'visible' | 'hidden' }) {
  return (
    <Activity mode={mode}>
      <MatrixPanel />
    </Activity>
  );
}

/**
 * A transition outside the panel, as the router's navigation is one: its button reads its count and
 * is busy while the transition is pending.
 */
function Bystander() {
  const [isPending, startTransition] = useTransition();
  const [count, setCount] = useState(0);
  return (
    <button
      type="button"
      aria-busy={isPending}
      onClick={() => startTransition(() => setCount((c) => c + 1))}
    >
      {`Bystander ${count}`}
    </button>
  );
}

/**
 * Holds the next import of the matrix engine until `release` is called. The mock is armed after the
 * panel has loaded, as the solver panel's Activity test does; `undo` lifts it at the end of a case.
 */
function holdEngineChunk(): { release: () => void; undo: () => void } {
  const held = Promise.withResolvers<void>();
  vi.resetModules();
  vi.doMock('@nextcalc/math-engine/matrix', async (importOriginal) => {
    await held.promise;
    return importOriginal();
  });
  return {
    release: () => held.resolve(),
    undo: () => {
      vi.doUnmock('@nextcalc/math-engine/matrix');
      vi.resetModules();
    },
  };
}

function renderRoute() {
  return renderWithIntl(<Route mode="visible" />, {
    messages: { matrixPanel: matrixPanelMessages },
  });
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

function fillMatrix(label: 'A' | 'B', data: number[][]) {
  resize(label, data.length, data[0]?.length ?? 1);
  data.forEach((row, i) => {
    row.forEach((v, j) => {
      setCell(label, i + 1, j + 1, v);
    });
  });
}

async function hideAndShow(rerender: (ui: ReactNode) => void): Promise<void> {
  await act(async () => {
    rerender(<Route mode="hidden" />);
  });
  await act(async () => {
    rerender(<Route mode="visible" />);
  });
}

describe('MatrixPanel under Activity (preserving-ui-state.md, transient UI resets on hide)', () => {
  it('drops the copied check mark when hidden inside its 2 s window', async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    const { rerender, container } = renderRoute();

    await user.click(screen.getByRole('button', { name: /determinant of a/i }));
    await user.click(await screen.findByRole('button', { name: /copy result to clipboard/i }));
    await waitFor(() => expect(container.querySelector('.lucide-check')).not.toBeNull());

    await hideAndShow(rerender);
    expect(container.querySelector('.lucide-check')).toBeNull();
  });

  it('drops a copy failure when hidden', async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'));
    const { rerender } = renderRoute();

    await user.click(screen.getByRole('button', { name: /determinant of a/i }));
    await user.click(await screen.findByRole('button', { name: /copy result to clipboard/i }));
    expect((await screen.findByRole('alert')).textContent).toContain('Failed to copy to clipboard');

    await hideAndShow(rerender);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('keeps an operation error when hidden', async () => {
    const user = userEvent.setup();
    const { rerender } = renderRoute();

    // A singular A: its inverse fails with the operation's own error.
    fillMatrix('A', [
      [1, 2],
      [2, 4],
    ]);
    await user.click(screen.getByRole('button', { name: /calculate inverse of a/i }));
    const text = (await screen.findByRole('alert')).textContent;

    await hideAndShow(rerender);
    expect(screen.getByRole('alert').textContent).toBe(text);
  });

  it('closes an open preset menu when hidden', async () => {
    const user = userEvent.setup();
    const { rerender } = renderRoute();

    await user.click(screen.getByRole('button', { name: 'Matrix A preset options' }));
    expect(await screen.findByRole('menu')).toBeInTheDocument();

    await hideAndShow(rerender);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('shows the result of an operation that a hide cut off once the page is shown again', async () => {
    const user = userEvent.setup();
    const { rerender } = renderRoute();
    const engine = holdEngineChunk();

    try {
      await user.click(screen.getByRole('button', { name: /transpose matrix a/i }));
      // The operation is still held when the hide lands.
      expect(
        (screen.getByRole('button', { name: /transpose matrix a/i }) as HTMLButtonElement).disabled,
      ).toBe(true);
      await hideAndShow(rerender);
      // The return shows the panel while the operation is still held, its buttons still disabled.
      const transpose = screen.getByRole('button', { name: /transpose matrix a/i });
      expect(transpose).toBeVisible();
      expect(transpose).toBeDisabled();
      await act(async () => {
        engine.release();
        await new Promise((resolve) => setTimeout(resolve, 150));
      });

      expect(
        await screen.findByRole('group', { name: /result matrix/i }, { timeout: 5000 }),
      ).toBeVisible();
      expect(
        (screen.getByRole('button', { name: /transpose matrix a/i }) as HTMLButtonElement).disabled,
      ).toBe(false);
    } finally {
      engine.undo();
    }
  });

  it('shows the result of an operation that settled while the page was hidden', async () => {
    const user = userEvent.setup();
    const { rerender } = renderRoute();
    const engine = holdEngineChunk();

    try {
      await user.click(screen.getByRole('button', { name: /transpose matrix a/i }));
      expect(screen.getByRole('button', { name: /transpose matrix a/i })).toBeDisabled();
      await act(async () => {
        rerender(<Route mode="hidden" />);
      });
      // The engine chunk arrives and the operation settles while the page is hidden.
      await act(async () => {
        engine.release();
        await new Promise((resolve) => setTimeout(resolve, 150));
      });
      await act(async () => {
        rerender(<Route mode="visible" />);
      });

      expect(
        await screen.findByRole('group', { name: /result matrix/i }, { timeout: 5000 }),
      ).toBeVisible();
      expect(screen.getByRole('button', { name: /transpose matrix a/i })).toBeEnabled();
    } finally {
      engine.undo();
    }
  });

  it('lets another transition commit while an operation is held, then shows the result once', async () => {
    const user = userEvent.setup();
    renderWithIntl(
      <>
        <Route mode="visible" />
        <Bystander />
      </>,
      { messages: { matrixPanel: matrixPanelMessages } },
    );
    const engine = holdEngineChunk();

    try {
      await user.click(screen.getByRole('button', { name: /transpose matrix a/i }));
      expect(screen.getByRole('button', { name: /transpose matrix a/i })).toBeDisabled();

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Bystander 0' }));
      });
      expect(screen.getByRole('button', { name: 'Bystander 1' })).toHaveAttribute(
        'aria-busy',
        'false',
      );

      await act(async () => {
        engine.release();
        await new Promise((resolve) => setTimeout(resolve, 150));
      });

      expect(
        await screen.findAllByRole('group', { name: /result matrix/i }, { timeout: 5000 }),
      ).toHaveLength(1);
      expect(screen.getByRole('button', { name: /transpose matrix a/i })).toBeEnabled();
    } finally {
      engine.undo();
    }
  });

  it('closes an open result menu when hidden', async () => {
    const user = userEvent.setup();
    const { rerender } = renderRoute();

    await user.click(screen.getByRole('button', { name: /transpose matrix a/i }));
    await user.click(await screen.findByRole('button', { name: 'Result options' }));
    expect(await screen.findByRole('menu')).toBeInTheDocument();

    await hideAndShow(rerender);
    expect(screen.queryByRole('menu')).toBeNull();
  });
});

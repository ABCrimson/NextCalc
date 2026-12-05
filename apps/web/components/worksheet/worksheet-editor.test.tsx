/**
 * Component tests for the worksheet editor: the Publish toggle (also under Activity),
 * the variables sidebar, import and export, the add-cell strips and mobile menu, and
 * the cell limit.
 *
 * Cells and the collaboration bar are swapped for stubs; the server action is
 * mocked per case (a promise the test resolves where the pending window matters).
 */

import { MAX_WORKSHEET_CELLS } from '@nextcalc/contracts';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Activity, type ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setWorksheetVisibility } from '@/lib/actions/worksheet';
import { useWorksheetStore } from '@/lib/stores/worksheet-store';
import { WorksheetEditor } from './worksheet-editor';

vi.mock('@/lib/actions/worksheet', () => ({
  setWorksheetVisibility: vi.fn(),
}));
vi.mock('./cell', () => ({ WorksheetCell: () => <div data-testid="cell" /> }));
vi.mock('./collab-bar', () => ({ CollabBar: () => null }));

beforeEach(() => {
  useWorksheetStore.getState().resetWorksheet();
  useWorksheetStore.setState({ worksheetId: 'ws-1', version: 1, visibility: 'PRIVATE' });
});

describe('WorksheetEditor publish toggle', () => {
  it('disables itself while the visibility change is pending, so a double click sends one request', async () => {
    const user = userEvent.setup();
    let resolve: (value: Awaited<ReturnType<typeof setWorksheetVisibility>>) => void = () => {};
    vi.mocked(setWorksheetVisibility).mockImplementation(
      () =>
        new Promise((r) => {
          resolve = r;
        }),
    );

    render(<WorksheetEditor />);
    const button = screen.getByRole('button', { name: 'publish' });

    await user.click(button);
    await waitFor(() => expect(button).toBeDisabled());
    await user.click(button);
    expect(setWorksheetVisibility).toHaveBeenCalledTimes(1);

    resolve({ success: true, data: { worksheetId: 'ws-1', visibility: 'PUBLIC' } });
    await waitFor(() => expect(useWorksheetStore.getState().visibility).toBe('PUBLIC'));
    expect(button).toBeEnabled();
  });
});

const editor = (mode: 'visible' | 'hidden'): ReactElement => (
  <Activity mode={mode}>
    <WorksheetEditor />
  </Activity>
);

describe('WorksheetEditor under Activity (census S9, S35)', () => {
  it('applies a publish result once, so a return does not overwrite a reset made since', async () => {
    vi.mocked(setWorksheetVisibility).mockResolvedValue({
      success: true,
      data: { worksheetId: 'ws-1', visibility: 'PUBLIC' },
    });
    const user = userEvent.setup();
    const { rerender } = render(editor('visible'));

    await user.click(screen.getByRole('button', { name: 'publish' }));
    await waitFor(() => expect(useWorksheetStore.getState().visibility).toBe('PUBLIC'));
    act(() => useWorksheetStore.getState().resetWorksheet());

    await act(async () => {
      rerender(editor('hidden'));
    });
    act(() => {
      rerender(editor('visible'));
    });

    expect(useWorksheetStore.getState().visibility).toBe('PRIVATE');
    expect(await screen.findByRole('button', { name: 'publish' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('applies a publish result once, so a return does not overwrite a peer snapshot made since', async () => {
    vi.mocked(setWorksheetVisibility).mockResolvedValue({
      success: true,
      data: { worksheetId: 'ws-1', visibility: 'PUBLIC' },
    });
    const user = userEvent.setup();
    const { rerender } = render(editor('visible'));

    await user.click(screen.getByRole('button', { name: 'publish' }));
    await waitFor(() => expect(useWorksheetStore.getState().visibility).toBe('PUBLIC'));
    // A peer's snapshot of another document detaches the session and sets it back to PRIVATE.
    const peerDocument = {
      ...structuredClone(useWorksheetStore.getState().worksheet),
      id: crypto.randomUUID(),
    };
    act(() => {
      expect(useWorksheetStore.getState().applyPeerSnapshot(peerDocument)).toBe(true);
    });
    expect(useWorksheetStore.getState().visibility).toBe('PRIVATE');

    await act(async () => {
      rerender(editor('hidden'));
    });
    act(() => {
      rerender(editor('visible'));
    });

    expect(useWorksheetStore.getState().visibility).toBe('PRIVATE');
    expect(await screen.findByRole('button', { name: 'publish' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('closes the mobile add-cell menu when the page is hidden', () => {
    const { rerender } = render(editor('visible'));
    fireEvent.click(screen.getByRole('button', { name: 'Open add-cell menu' }));
    expect(screen.getByRole('button', { name: 'Close add-cell menu' })).toBeInTheDocument();

    act(() => {
      rerender(editor('hidden'));
    });
    act(() => {
      rerender(editor('visible'));
    });

    expect(screen.getByRole('button', { name: 'Open add-cell menu' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
  });
});

describe('WorksheetEditor variables sidebar', () => {
  it('lists a reassigned variable once per cell without duplicate-key warnings and marks the shadowed one', () => {
    const { addCell, setMathResult } = useWorksheetStore.getState();
    addCell('math');
    addCell('math');
    const [first, second] = useWorksheetStore.getState().worksheet.cells;
    setMathResult(first?.id ?? '', '1', '1', [{ name: 'x', value: 1 }]);
    setMathResult(second?.id ?? '', '2', '2', [{ name: 'x', value: 2 }]);

    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<WorksheetEditor />);
    const items = screen.getAllByRole('listitem');
    const rows = items.filter((li) => li.textContent?.includes('from cell'));
    expect(rows).toHaveLength(2);
    expect(rows[0]?.textContent).toContain('overridden below');
    expect(rows[1]?.textContent).not.toContain('overridden below');
    expect(error.mock.calls.flat().join(' ')).not.toContain('same key');
    error.mockRestore();
  });
});

describe('WorksheetEditor import and export', () => {
  const fileInput = (container: HTMLElement) => {
    const input = container.querySelector<HTMLInputElement>('input[type="file"]');
    if (!input) throw new Error('import input missing');
    return input;
  };

  it('announces a file that is not a worksheet and leaves the open worksheet alone', async () => {
    const user = userEvent.setup();
    const before = useWorksheetStore.getState().worksheet;
    const { container } = render(<WorksheetEditor />);

    await user.upload(
      fileInput(container),
      new File(['{ not json'], 'broken.json', { type: 'application/json' }),
    );

    expect(await screen.findByRole('alert')).toHaveTextContent('importFailed');
    expect(useWorksheetStore.getState().worksheet).toBe(before);
  });

  it('imports a valid worksheet file and clears an earlier failure notice', async () => {
    const user = userEvent.setup();
    const exported = {
      ...JSON.parse(useWorksheetStore.getState().exportAsJSON()),
      title: 'Imported sheet',
    };
    const { container } = render(<WorksheetEditor />);

    await user.upload(fileInput(container), new File(['nope'], 'bad.json'));
    expect(await screen.findByRole('alert')).toHaveTextContent('importFailed');

    await user.upload(
      fileInput(container),
      new File([JSON.stringify(exported)], 'good.json', { type: 'application/json' }),
    );

    await waitFor(() =>
      expect(useWorksheetStore.getState().worksheet.title).toBe('Imported sheet'),
    );
    expect(screen.getByRole('alert')).toBeEmptyDOMElement();
  });

  it('revokes the export object URL only after the download has started', async () => {
    vi.useFakeTimers();
    const original = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };
    const revokeObjectURL = vi.fn();
    URL.createObjectURL = vi.fn(() => 'blob:worksheet');
    URL.revokeObjectURL = revokeObjectURL;
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    try {
      render(<WorksheetEditor />);
      screen.getByRole('button', { name: 'Export worksheet as JSON' }).click();

      expect(click).toHaveBeenCalledTimes(1);
      expect(revokeObjectURL).not.toHaveBeenCalled();
      vi.runAllTimers();
      expect(revokeObjectURL).toHaveBeenCalledWith('blob:worksheet');
    } finally {
      click.mockRestore();
      URL.createObjectURL = original.create;
      URL.revokeObjectURL = original.revoke;
      vi.useRealTimers();
    }
  });
});

describe('WorksheetEditor add-cell strips', () => {
  it('adds a cell at the beginning from the top strip and after a cell from its own strip', async () => {
    const user = userEvent.setup();
    const [original] = useWorksheetStore.getState().worksheet.cells;
    render(<WorksheetEditor />);

    const top = screen.getByRole('toolbar', { name: 'Add cell at the beginning' });
    await user.click(within(top).getByRole('button', { name: 'Add text cell' }));
    const afterTop = useWorksheetStore.getState().worksheet.cells;
    expect(afterTop.map((c) => c.kind)).toEqual(['text', 'math']);
    expect(afterTop[1]?.id).toBe(original?.id);

    const afterSecond = screen.getByRole('toolbar', { name: 'Add cell after cell 2' });
    await user.click(
      within(afterSecond).getByRole('button', { name: 'Add plot cell after current cell' }),
    );
    expect(useWorksheetStore.getState().worksheet.cells.map((c) => c.kind)).toEqual([
      'text',
      'math',
      'plot',
    ]);
  });
});

describe('WorksheetEditor cell limit', () => {
  it('tells the user when the worksheet is full instead of dropping the click silently', async () => {
    const { addCell } = useWorksheetStore.getState();
    while (useWorksheetStore.getState().worksheet.cells.length < MAX_WORKSHEET_CELLS) {
      if (addCell('text') === null) throw new Error('addCell refused a cell below the limit');
    }
    render(<WorksheetEditor />);
    const status = screen.getByRole('status', { name: '' });
    expect(status).toBeEmptyDOMElement();

    const top = screen.getByRole('toolbar', { name: 'Add cell at the beginning' });
    fireEvent.click(within(top).getByRole('button', { name: 'Add text cell' }));

    expect(useWorksheetStore.getState().worksheet.cells).toHaveLength(MAX_WORKSHEET_CELLS);
    expect(status).toHaveTextContent(
      `limits.cells:${JSON.stringify({ max: MAX_WORKSHEET_CELLS })}`,
    );

    const first = useWorksheetStore.getState().worksheet.cells[0];
    if (!first) throw new Error('cell missing');
    act(() => useWorksheetStore.getState().deleteCell(first.id));
    expect(status).toBeEmptyDOMElement();
  });
});

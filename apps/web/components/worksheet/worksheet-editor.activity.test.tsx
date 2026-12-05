/**
 * Activity tests for the worksheet toolbar's transient prompts: a hide drops the inline reset confirm and the
 * import failure, so a return shows neither (census S34).
 */

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Activity, type ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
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

const editor = (mode: 'visible' | 'hidden'): ReactElement => (
  <Activity mode={mode}>
    <WorksheetEditor />
  </Activity>
);

function hideThenShow(rerender: (ui: ReactElement) => void) {
  act(() => {
    rerender(editor('hidden'));
  });
  act(() => {
    rerender(editor('visible'));
  });
}

describe('WorksheetEditor toolbar under Activity (census S34)', () => {
  it('drops the armed reset confirm when the page is hidden', () => {
    const { rerender } = render(editor('visible'));
    fireEvent.click(screen.getByRole('button', { name: /Reset worksheet/ }));
    expect(screen.getByRole('button', { name: 'Confirm reset' })).toBeInTheDocument();

    hideThenShow(rerender);

    expect(screen.queryByRole('button', { name: 'Confirm reset' })).toBeNull();
    expect(screen.getByRole('button', { name: /Reset worksheet/ })).toBeInTheDocument();
  });

  it('drops the import failure when the page is hidden', async () => {
    const { container, rerender } = render(editor('visible'));
    const input = container.querySelector<HTMLInputElement>('input[type="file"]');
    if (!input) throw new Error('import input missing');
    fireEvent.change(input, { target: { files: [new File(['not json'], 'x.json')] } });
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('importFailed'));

    hideThenShow(rerender);

    expect(screen.getByRole('alert')).toBeEmptyDOMElement();
  });
});

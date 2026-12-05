/**
 * Autosave behaviour of the worksheet client wrapper: one save in flight at a
 * time, no stale-version self-conflict, visible failures, and conflict
 * resolution; and the load result on a return to the page (Activity), applied
 * once. The editor is stubbed; the save action is a controllable promise.
 */

import { act, fireEvent, render, screen } from '@testing-library/react';
import { Activity } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ActionResult } from '@/lib/actions/types';
import {
  type LoadWorksheetResult,
  loadWorksheet,
  type SaveWorksheetResult,
  saveWorksheet,
} from '@/lib/actions/worksheet';
import { useWorksheetStore } from '@/lib/stores/worksheet-store';
import { WorksheetClientWrapper } from './client-wrapper';

vi.mock('next/dynamic', () => ({ default: () => () => null }));
vi.mock('@/lib/actions/worksheet', () => ({
  saveWorksheet: vi.fn(),
  loadWorksheet: vi.fn(async () => ({ success: false })),
}));

type SaveResult = ActionResult<SaveWorksheetResult>;

/** Each call to the mocked save returns a promise the test settles. */
const pending: Array<(result: SaveResult) => void> = [];

function sentForm(call: number): FormData {
  return vi.mocked(saveWorksheet).mock.calls[call]?.[1] as FormData;
}

async function edit(title: string) {
  await act(async () => {
    // Each edit lands on a later timestamp, as a real keystroke would
    vi.advanceTimersByTime(1);
    useWorksheetStore.getState().setTitle(title);
  });
}

async function passDebounce() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1500);
  });
}

async function settle(index: number, result: SaveResult) {
  await act(async () => {
    pending[index]?.(result);
  });
}

beforeEach(() => {
  // The debounce timer and the edit timestamps are faked; React's scheduler keeps real time
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  pending.length = 0;
  vi.mocked(saveWorksheet).mockImplementation(
    () =>
      new Promise<SaveResult>((resolve) => {
        pending.push(resolve);
      }),
  );
  useWorksheetStore.getState().resetWorksheet();
  useWorksheetStore.setState({ worksheetId: 'ws-1', version: 0 });
});

afterEach(async () => {
  // React entangles async transitions: a save left pending would hold back the next test's updates
  await act(async () => {
    for (const resolve of pending) resolve({ success: false });
  });
  vi.useRealTimers();
});

describe('WorksheetClientWrapper autosave', () => {
  it('queues edits made during a save and resends them with the new version', async () => {
    render(<WorksheetClientWrapper />);

    await edit('A');
    await passDebounce();
    expect(saveWorksheet).toHaveBeenCalledTimes(1);
    expect(sentForm(0).get('expectedVersion')).toBe('0');

    // Typing on while save A is in flight must not send a second, stale save
    await edit('AB');
    await passDebounce();
    expect(saveWorksheet).toHaveBeenCalledTimes(1);

    await settle(0, { success: true, data: { worksheetId: 'ws-1', version: 1 } });

    // A's response must not mark B's edits clean; B goes out against v1
    expect(useWorksheetStore.getState().version).toBe(1);
    expect(saveWorksheet).toHaveBeenCalledTimes(2);
    expect(sentForm(1).get('title')).toBe('AB');
    expect(sentForm(1).get('expectedVersion')).toBe('1');
    expect(useWorksheetStore.getState().isDirty).toBe(true);

    await settle(1, { success: true, data: { worksheetId: 'ws-1', version: 2 } });
    expect(useWorksheetStore.getState().isDirty).toBe(false);
    expect(useWorksheetStore.getState().version).toBe(2);
  });

  it('shows why a save failed', async () => {
    render(<WorksheetClientWrapper />);

    await edit('A');
    await passDebounce();
    await settle(0, {
      success: false,
      error: 'Sign in to save worksheets',
      code: 'UNAUTHENTICATED',
    });

    expect(screen.getByRole('alert')).toHaveTextContent('notSaved signIn');
    expect(useWorksheetStore.getState().isDirty).toBe(true);
  });

  it('pauses autosave on a conflict until the user overwrites', async () => {
    render(<WorksheetClientWrapper />);

    await edit('A');
    await passDebounce();
    await settle(0, {
      success: false,
      error: 'Worksheet was modified elsewhere',
      code: 'CONFLICT',
      data: { worksheetId: 'ws-1', version: 4, conflict: true, serverVersion: 4 },
    });

    expect(screen.getByRole('alert')).toHaveTextContent('conflict');
    await edit('AB');
    await passDebounce();
    expect(saveWorksheet).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'overwrite' }));
    expect(saveWorksheet).toHaveBeenCalledTimes(2);
    expect(sentForm(1).get('expectedVersion')).toBe('4');
    expect(sentForm(1).get('title')).toBe('AB');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('saves a copy as a new worksheet after a conflict', async () => {
    render(<WorksheetClientWrapper />);

    await edit('Mine');
    await passDebounce();
    await settle(0, {
      success: false,
      error: 'Worksheet was modified elsewhere',
      code: 'CONFLICT',
      data: { worksheetId: 'ws-1', version: 4, conflict: true, serverVersion: 4 },
    });

    fireEvent.click(screen.getByRole('button', { name: 'saveCopy' }));
    expect(saveWorksheet).toHaveBeenCalledTimes(2);
    expect(sentForm(1).has('worksheetId')).toBe(false);
    expect(sentForm(1).get('title')).toBe('Mine');
    expect(sentForm(1).get('expectedVersion')).toBe('0');
  });

  it('does not bring back a save failure when only the load re-runs after the page returns', async () => {
    const view = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <WorksheetClientWrapper worksheetId="ws-1" />
      </Activity>
    );
    const { rerender } = render(view('visible'));

    await edit('A');
    await passDebounce();
    await settle(0, { success: false, error: 'Save failed', code: 'FAILED' });
    expect(screen.getByRole('alert')).toHaveTextContent('notSaved failed');
    expect(loadWorksheet).toHaveBeenCalledTimes(1);

    // Hiding the page dismisses the banner; showing it re-runs the load effect, not a save
    await act(async () => {
      rerender(view('hidden'));
    });
    await act(async () => {
      rerender(view('visible'));
    });

    expect(loadWorksheet).toHaveBeenCalledTimes(2);
    expect(saveWorksheet).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/notSaved/)).toBeNull();
  });

  it('does not bring back a dismissed save failure while the next save is in flight', async () => {
    const view = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <WorksheetClientWrapper />
      </Activity>
    );
    const { rerender } = render(view('visible'));

    await edit('A');
    await passDebounce();
    await settle(0, { success: false, error: 'Save failed', code: 'FAILED' });
    expect(screen.getByRole('alert')).toHaveTextContent('notSaved failed');

    await act(async () => {
      rerender(view('hidden'));
    });
    await act(async () => {
      rerender(view('visible'));
    });
    expect(screen.queryByText(/notSaved/)).toBeNull();

    // The next save is in flight: its own result is not in yet, so no alert shows
    await edit('AB');
    await passDebounce();
    expect(saveWorksheet).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(/notSaved/)).toBeNull();

    // The next save's own failure, settled after the return while visible, shows
    await settle(1, { success: false, error: 'Save failed', code: 'FAILED' });
    expect(screen.getByRole('alert')).toHaveTextContent('notSaved failed');
  });

  it.each([
    ['without a worksheet id', undefined],
    ['with a worksheet id', 'ws-1'],
  ])(
    'shows a save failure that settles while the page is hidden %s',
    async (_label, worksheetId) => {
      const view = (mode: 'visible' | 'hidden') => (
        <Activity mode={mode}>
          <WorksheetClientWrapper {...(worksheetId ? { worksheetId } : {})} />
        </Activity>
      );
      const { rerender } = render(view('visible'));

      await edit('A');
      await passDebounce();
      expect(saveWorksheet).toHaveBeenCalledTimes(1);

      await act(async () => {
        rerender(view('hidden'));
      });
      await settle(0, { success: false, error: 'Save failed', code: 'FAILED' });
      await act(async () => {
        rerender(view('visible'));
      });

      expect(useWorksheetStore.getState().isDirty).toBe(true);
      expect(screen.getByRole('alert')).toHaveTextContent('notSaved failed');
    },
  );
});

describe('WorksheetClientWrapper load on return', () => {
  const firstDocument: LoadWorksheetResult = {
    worksheetId: 'ws-1',
    title: 'First load',
    cells: [],
    version: 1,
    isOwner: true,
    visibility: 'PRIVATE',
  };
  const firstLoad: ActionResult<LoadWorksheetResult> = { success: true, data: firstDocument };

  const view = (mode: 'visible' | 'hidden') => (
    <Activity mode={mode}>
      <WorksheetClientWrapper worksheetId="ws-1" />
    </Activity>
  );

  /** Loads the first version, edits it and autosaves it as version 2, then hides and shows the page. */
  async function editSaveAndReturn() {
    const { rerender } = render(view('visible'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(useWorksheetStore.getState().worksheet.title).toBe('First load');

    await edit('Edited and saved');
    await passDebounce();
    await settle(0, { success: true, data: { worksheetId: 'ws-1', version: 2 } });
    expect(useWorksheetStore.getState().version).toBe(2);

    await act(async () => {
      rerender(view('hidden'));
    });
    await act(async () => {
      rerender(view('visible'));
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(50);
    });
  }

  it('keeps the saved document when the reload on return fails', async () => {
    vi.mocked(loadWorksheet)
      .mockResolvedValueOnce(firstLoad)
      .mockResolvedValue({ success: false, code: 'FAILED' });

    await editSaveAndReturn();

    expect(loadWorksheet).toHaveBeenCalledTimes(2);
    expect(useWorksheetStore.getState().worksheet.title).toBe('Edited and saved');
    expect(useWorksheetStore.getState().version).toBe(2);
  });

  it('applies the reload on return when it brings a newer document', async () => {
    vi.mocked(loadWorksheet)
      .mockResolvedValueOnce(firstLoad)
      .mockResolvedValue({
        success: true,
        data: { ...firstDocument, title: 'From another device', version: 3 },
      });

    await editSaveAndReturn();

    expect(loadWorksheet).toHaveBeenCalledTimes(2);
    expect(useWorksheetStore.getState().worksheet.title).toBe('From another device');
    expect(useWorksheetStore.getState().version).toBe(3);
  });
});

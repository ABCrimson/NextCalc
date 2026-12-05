import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Activity, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { type WorksheetSummary, WorksheetsPageClient } from './worksheets-page-client';

const deleteWorksheet = vi.hoisted(() => vi.fn());

vi.mock('@/lib/actions/worksheet', () => ({ deleteWorksheet }));
vi.mock('motion/react', async () => (await import('@/test/mocks/motion')).motionMock);
vi.mock('next-intl', () => ({
  useTranslations: () => (key: string) => key,
  useFormatter: () => ({ relativeTime: () => 'REL', dateTime: () => 'date' }),
}));

const worksheet: WorksheetSummary = {
  id: 'w1',
  title: 'First',
  description: null,
  visibility: 'PRIVATE',
  views: 0,
  version: 1,
  cellCount: 2,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-02T00:00:00Z',
};

/** The worksheets page as its route renders it, inside the Activity boundary a client navigation toggles. */
function Route({ mode }: { mode: 'visible' | 'hidden' }) {
  return (
    <Activity mode={mode}>
      <WorksheetsPageClient initialWorksheets={[worksheet]} user={{ id: 'u', name: null }} />
    </Activity>
  );
}

async function hideAndShow(rerender: (ui: ReactNode) => void): Promise<void> {
  await act(async () => {
    rerender(<Route mode="hidden" />);
  });
  await act(async () => {
    rerender(<Route mode="visible" />);
  });
}

describe('WorksheetsPageClient under Activity (spec 6.6 A4, A4 row 14)', () => {
  it('closes the delete confirmation when hidden and shown again', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Route mode="visible" />);

    await user.click(screen.getByRole('button', { name: 'delete' }));
    expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
    await hideAndShow(rerender);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(deleteWorksheet).not.toHaveBeenCalled();
  });

  it('drops a failed delete message when hidden and shown again', async () => {
    deleteWorksheet.mockResolvedValue({ success: false, error: 'Unauthorized' });
    const user = userEvent.setup();
    const { rerender } = render(<Route mode="visible" />);

    await user.click(screen.getByRole('button', { name: 'delete' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'delete' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('deleteFailed');
    await hideAndShow(rerender);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByText('First')).toBeInTheDocument();
  });
});

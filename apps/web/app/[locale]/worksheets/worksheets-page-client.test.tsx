import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { type WorksheetSummary, WorksheetsPageClient } from './worksheets-page-client';

const deleteWorksheet = vi.hoisted(() => vi.fn());

vi.mock('@/lib/actions/worksheet', () => ({ deleteWorksheet }));
vi.mock('@/i18n/navigation', () => ({
  Link: ({ children, href, ...rest }: { children: ReactNode; href: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('motion/react', () => ({
  AnimatePresence: ({ children }: { children: ReactNode }) => <>{children}</>,
  m: new Proxy(
    {},
    {
      get:
        (_target, tag: string) =>
        ({ children, className }: { children?: ReactNode; className?: string }) => {
          const Tag = tag as 'div';
          return <Tag className={className}>{children}</Tag>;
        },
    },
  ),
}));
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

async function confirmDelete() {
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'delete' }));
  const dialog = await screen.findByRole('alertdialog');
  await user.click(within(dialog).getByRole('button', { name: 'delete' }));
}

describe('WorksheetsPageClient', () => {
  beforeEach(() => {
    deleteWorksheet.mockReset();
  });

  it('labels the search, sort-direction and sort-field controls', () => {
    render(<WorksheetsPageClient initialWorksheets={[worksheet]} user={{ id: 'u', name: null }} />);
    expect(screen.getByRole('textbox', { name: 'searchPlaceholder' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'sortDirection' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'sortBy' })).toBeInTheDocument();
  });

  it('keeps the delete button visible on coarse pointers', () => {
    render(<WorksheetsPageClient initialWorksheets={[worksheet]} user={{ id: 'u', name: null }} />);
    expect(screen.getByRole('button', { name: 'delete' }).className).toContain(
      'pointer-coarse:opacity-100',
    );
  });

  it('deletes through the server action and removes the row', async () => {
    deleteWorksheet.mockResolvedValue({ success: true, data: { worksheetId: 'w1' } });
    render(<WorksheetsPageClient initialWorksheets={[worksheet]} user={{ id: 'u', name: null }} />);
    await confirmDelete();
    await waitFor(() => expect(screen.queryByText('First')).toBeNull());
    const formData = deleteWorksheet.mock.calls[0]?.[1] as FormData;
    expect(formData.get('worksheetId')).toBe('w1');
  });

  it('announces a failed delete and keeps the row', async () => {
    deleteWorksheet.mockResolvedValue({ success: false, error: 'Unauthorized' });
    render(<WorksheetsPageClient initialWorksheets={[worksheet]} user={{ id: 'u', name: null }} />);
    await confirmDelete();
    expect(await screen.findByRole('alert')).toHaveTextContent('deleteFailed');
    expect(screen.getByText('First')).toBeInTheDocument();
  });

  it('renders the updated time as a <time> element with the ISO instant', () => {
    const { container } = render(
      <WorksheetsPageClient initialWorksheets={[worksheet]} user={{ id: 'u', name: null }} />,
    );
    // '2026-01-02T00:00:00Z' prints as '2026-01-02T00:00:00.000Z': select the normalised form.
    const time = container.querySelector(
      `time[datetime="${new Date(worksheet.updatedAt).toISOString()}"]`,
    );
    expect(time).not.toBeNull();
    expect(time?.textContent).toBe('REL');
  });
});

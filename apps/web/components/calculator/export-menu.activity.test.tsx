import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Activity, type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ExportError, type ExportFormat } from '@/lib/export-client';
import { ExportMenu } from './export-menu';

const exportAndDownload = vi.fn<(format: ExportFormat, latex: string) => Promise<unknown>>();

vi.mock('@/lib/export-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/export-client')>();
  return {
    ...actual,
    exportAndDownload: (format: ExportFormat, latex: string) => exportAndDownload(format, latex),
  };
});

/** The export control as the calculator display renders it, inside the Activity boundary a client navigation toggles. */
function Route({ mode }: { mode: 'visible' | 'hidden' }) {
  return (
    <Activity mode={mode}>
      <ExportMenu latex={String.raw`\frac{1}{2}`} />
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

describe('ExportMenu under Activity (preserving-ui-state.md, transient UI resets on hide)', () => {
  beforeEach(() => {
    exportAndDownload.mockReset();
  });

  it('closes an open menu when hidden', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Route mode="visible" />);

    await user.click(screen.getByRole('button', { name: 'exportLabel' }));
    expect(await screen.findByRole('menu')).toBeInTheDocument();

    await hideAndShow(rerender);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('drops a failed export alert when hidden', async () => {
    exportAndDownload.mockRejectedValue(new ExportError('x', 'EXPORT_FAILED'));
    const user = userEvent.setup();
    const { rerender } = render(<Route mode="visible" />);

    await user.click(screen.getByRole('button', { name: 'exportLabel' }));
    await user.click(await screen.findByRole('menuitem', { name: 'exportPdf' }));
    expect((await screen.findByRole('alert')).textContent).toBe('exportError');

    await hideAndShow(rerender);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

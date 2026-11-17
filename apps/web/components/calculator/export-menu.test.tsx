import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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

const LATEX = String.raw`\frac{1}{2}`;

async function openMenu(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'exportLabel' }));
}

describe('ExportMenu', () => {
  beforeEach(() => {
    exportAndDownload.mockReset();
    exportAndDownload.mockResolvedValue({ filename: 'x', blob: new Blob() });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    ['exportPdf', 'pdf'],
    ['exportPng', 'png'],
    ['exportSvg', 'svg'],
  ] as const)('%s exports the current expression as %s', async (itemKey, format) => {
    const user = userEvent.setup();
    render(<ExportMenu latex={LATEX} />);

    await openMenu(user);
    await user.click(await screen.findByRole('menuitem', { name: itemKey }));

    await waitFor(() => expect(exportAndDownload).toHaveBeenCalledWith(format, LATEX));
    expect(exportAndDownload).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('disables the trigger for an empty expression', () => {
    render(<ExportMenu latex="  " />);
    expect(screen.getByRole('button', { name: 'exportLabel' })).toHaveProperty('disabled', true);
  });

  it('announces a translated error and writes nothing to the console when an export fails', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    exportAndDownload.mockRejectedValue(new ExportError('worker said no', 'EXPORT_FAILED'));
    const user = userEvent.setup();
    render(<ExportMenu latex={LATEX} />);

    await openMenu(user);
    await user.click(await screen.findByRole('menuitem', { name: 'exportPdf' }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('exportError');
    expect(alert.getAttribute('aria-live')).toBe('assertive');
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('shows the same translated error for a non-ExportError rejection', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    exportAndDownload.mockRejectedValue(new TypeError('network'));
    const user = userEvent.setup();
    render(<ExportMenu latex={LATEX} />);

    await openMenu(user);
    await user.click(await screen.findByRole('menuitem', { name: 'exportSvg' }));

    expect((await screen.findByRole('alert')).textContent).toBe('exportError');
    expect(consoleError).not.toHaveBeenCalled();
  });
});

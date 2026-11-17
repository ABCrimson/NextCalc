import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/components/plots/Plot2D', () => ({ Plot2D: () => null }));
vi.mock('@/components/ui/math-renderer', () => ({
  MathRenderer: ({ expression }: { expression: string }) => <span>{expression}</span>,
}));

import { useCollabStore } from '@/lib/stores/collab-store';
import { type MathCell, useWorksheetStore } from '@/lib/stores/worksheet-store';
import { WorksheetCell } from './cell';

beforeEach(() => {
  useWorksheetStore.getState().resetWorksheet();
  useCollabStore.setState({ session: null });
});

function renderTextCell(content: string) {
  const { addCell, updateTextContent } = useWorksheetStore.getState();
  const id = addCell('text');
  updateTextContent(id, content);
  const cell = useWorksheetStore.getState().worksheet.cells.find((c) => c.id === id);
  if (!cell) throw new Error('cell missing');
  return render(
    <WorksheetCell
      cell={cell}
      cellIndex={0}
      totalCells={1}
      isFirst
      isLast
      getVariablesUpTo={() => ({})}
    />,
  );
}

describe('text cell markdown preview', () => {
  it('renders block content outside any button, with list items under a list', () => {
    renderTextCell('# Title\n- one\n- two\n1. first\n> quote');
    const region = screen.getByRole('region');
    for (const button of within(region).getAllByRole('button')) {
      expect(button.querySelector('h1, li, blockquote')).toBeNull();
    }
    const lists = region.querySelectorAll('ul, ol');
    expect(lists).toHaveLength(2);
    expect(region.querySelectorAll('li')).toHaveLength(3);
    for (const li of region.querySelectorAll('li')) {
      expect(li.parentElement?.tagName).toMatch(/^(UL|OL)$/);
    }
    expect(within(region).getByRole('button', { name: /edit/i })).toBeVisible();
  });
});

describe('math cell live regions', () => {
  function mathCellProps(overrides: Partial<MathCell>) {
    const id = useWorksheetStore.getState().addCell('math');
    const cell = useWorksheetStore.getState().worksheet.cells.find((c) => c.id === id);
    if (cell?.kind !== 'math') throw new Error('math cell missing');
    return {
      cell: { ...cell, ...overrides },
      cellIndex: 0,
      totalCells: 1,
      isFirst: true,
      isLast: true,
      getVariablesUpTo: () => ({}),
    };
  }

  it('announces results and errors through regions mounted before them', () => {
    const idle = mathCellProps({ input: '2 + 3' });
    const { rerender } = render(<WorksheetCell {...idle} />);

    // Screen readers only announce changes to a live region already in the tree
    const status = screen.getByRole('status');
    const alert = screen.getByRole('alert');
    expect(status).toBeEmptyDOMElement();
    expect(alert).toBeEmptyDOMElement();

    rerender(<WorksheetCell {...idle} cell={{ ...idle.cell, status: 'success', result: '5' }} />);
    expect(screen.getByRole('status')).toBe(status);
    expect(within(status).getByText('5')).toBeInTheDocument();

    rerender(
      <WorksheetCell
        {...idle}
        cell={{ ...idle.cell, status: 'error', errorMessage: 'Undefined symbol y' }}
      />,
    );
    expect(screen.getByRole('alert')).toBe(alert);
    expect(within(alert).getByText('Undefined symbol y')).toBeInTheDocument();
  });
});

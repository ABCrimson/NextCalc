import type { MathCell } from '@nextcalc/contracts';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const plotConfigs: Array<{
  xAxis: { grid: { color: string }; ticks: { format: (v: number) => string } };
}> = [];
vi.mock('@/components/plots/Plot2D', () => ({
  Plot2D: ({ config }: { config: (typeof plotConfigs)[number] }) => {
    plotConfigs.push(config);
    return null;
  },
}));
vi.mock('@/components/ui/math-renderer', () => ({
  MathRenderer: ({ expression, ariaLabel }: { expression: string; ariaLabel?: string }) => (
    <span data-testid="math" data-aria-label={ariaLabel}>
      {expression}
    </span>
  ),
}));

import { useCollabStore } from '@/lib/stores/collab-store';
import { MAX_BINDING_NAME, useWorksheetStore } from '@/lib/stores/worksheet-store';
import { WorksheetCell } from './cell';

beforeEach(() => {
  useWorksheetStore.getState().resetWorksheet();
  useCollabStore.setState({ session: null });
});

function renderTextCell(content: string) {
  const { addCell, updateTextContent } = useWorksheetStore.getState();
  const id = addCell('text');
  if (id === null) throw new Error('addCell refused the text cell');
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

  it('renders the result with a light-theme contrast variant', () => {
    const props = mathCellProps({ input: '2 + 3', status: 'success', result: '5' });
    render(<WorksheetCell {...props} />);
    expect(screen.getByText('5')).toHaveClass('text-emerald-700', 'dark:text-emerald-400');
  });
});

describe('markdown preview structure', () => {
  it('renders a heading inside a div, and inline math without an ariaLabel override', () => {
    const { container } = renderTextCell('# h\nsee $x^2$ here');
    const h1 = container.querySelector('h1');
    expect(h1?.textContent).toBe('h');
    expect(h1?.parentElement?.tagName).toBe('DIV');
    const math = screen.getByTestId('math');
    expect(math).toHaveTextContent('x^2');
    expect(math).not.toHaveAttribute('data-aria-label');
  });
});

describe('expression LaTeX path', () => {
  it('renders 2*pi as the TeX command pi through expressionToLatex, without an ariaLabel override', () => {
    const id = useWorksheetStore.getState().addCell('math');
    const base = useWorksheetStore.getState().worksheet.cells.find((c) => c.id === id);
    if (base?.kind !== 'math') throw new Error('math cell missing');
    render(
      <WorksheetCell
        cell={{ ...base, input: '2*pi', status: 'success', result: '6.28', latex: '2 \\pi' }}
        cellIndex={0}
        totalCells={1}
        isFirst
        isLast
        getVariablesUpTo={() => ({})}
      />,
    );
    const math = screen.getByTestId('math');
    expect(math.textContent).toContain('\\pi');
    expect(math).not.toHaveAttribute('data-aria-label');
  });
});

describe('plot cell ticks', () => {
  it('keeps distinct labels on a zoomed viewport', async () => {
    const id = useWorksheetStore.getState().addCell('plot');
    const base = useWorksheetStore.getState().worksheet.cells.find((c) => c.id === id);
    if (base?.kind !== 'plot') throw new Error('plot cell missing');
    plotConfigs.length = 0;
    render(
      <WorksheetCell
        cell={base}
        cellIndex={0}
        totalCells={1}
        isFirst
        isLast
        getVariablesUpTo={() => ({})}
      />,
    );
    await waitFor(() => expect(plotConfigs.length).toBeGreaterThan(0));
    const format = plotConfigs.at(-1)?.xAxis.ticks.format;
    if (!format) throw new Error('Plot2D never rendered');
    expect(format(0.02)).toBe('0.02');
    expect(format(0.1)).toBe('0.1');
    expect(format(5)).toBe('5');
    expect(format(1000.1)).toBe('1000.1');
    expect(format(3.0001)).toBe('3.0001');
    expect(format(0.1 + 0.2)).toBe('0.3');
  });

  afterEach(() => {
    document.documentElement.removeAttribute('data-theme');
  });

  it('plot grid colour follows data-theme', async () => {
    document.documentElement.setAttribute('data-theme', 'light');
    const id = useWorksheetStore.getState().addCell('plot');
    const base = useWorksheetStore.getState().worksheet.cells.find((c) => c.id === id);
    if (base?.kind !== 'plot') throw new Error('plot cell missing');
    plotConfigs.length = 0;
    render(
      <WorksheetCell
        cell={base}
        cellIndex={0}
        totalCells={1}
        isFirst
        isLast
        getVariablesUpTo={() => ({})}
      />,
    );
    await waitFor(() => expect(plotConfigs.at(-1)?.xAxis.grid.color).toBe('#6b7280'));
    act(() => document.documentElement.setAttribute('data-theme', 'dark'));
    await waitFor(() => expect(plotConfigs.at(-1)?.xAxis.grid.color).toBe('#9ca3af'));
  });
});

/** Renders the store's current copy of cell `id`, so store writes reach the component. */
function LiveCell({ id }: { id: string }) {
  const cell = useWorksheetStore((s) => s.worksheet.cells.find((c) => c.id === id));
  if (!cell) return null;
  return (
    <WorksheetCell
      cell={cell}
      cellIndex={0}
      totalCells={1}
      isFirst
      isLast
      getVariablesUpTo={() => ({})}
    />
  );
}

describe('math cell binding-name limit', () => {
  it('refuses a binding name longer than MAX_BINDING_NAME and says why', async () => {
    const { addCell, updateMathInput } = useWorksheetStore.getState();
    const id = addCell('math');
    if (id === null) throw new Error('addCell refused the math cell');
    updateMathInput(id, `${'a'.repeat(MAX_BINDING_NAME + 1)} = 2`);
    render(<LiveCell id={id} />);

    fireEvent.click(screen.getByRole('button', { name: 'Run cell 1' }));

    const alert = screen.getByRole('alert');
    await waitFor(() =>
      expect(alert).toHaveTextContent(
        `limits.bindingName:${JSON.stringify({ max: MAX_BINDING_NAME })}`,
      ),
    );
    const cell = useWorksheetStore.getState().worksheet.cells.find((c) => c.id === id);
    expect(cell?.kind === 'math' && cell.variables).toEqual([]);
  });

  it('still binds a name of exactly MAX_BINDING_NAME characters', async () => {
    const { addCell, updateMathInput } = useWorksheetStore.getState();
    const id = addCell('math');
    if (id === null) throw new Error('addCell refused the math cell');
    const name = 'a'.repeat(MAX_BINDING_NAME);
    updateMathInput(id, `${name} = 2`);
    render(<LiveCell id={id} />);

    fireEvent.click(screen.getByRole('button', { name: 'Run cell 1' }));

    await waitFor(() => {
      const cell = useWorksheetStore.getState().worksheet.cells.find((c) => c.id === id);
      expect(cell?.kind === 'math' && cell.variables).toEqual([{ name, value: 2 }]);
    });
    expect(screen.getByRole('alert')).toBeEmptyDOMElement();
  });
});

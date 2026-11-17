/**
 * Accessibility regression test for the ZKP commitment-cell grid.
 *
 * Guards the WAI-ARIA grid pattern in ZKPComputeVisualizer:
 *   role="grid"  →  role="row" (display:contents)  →  role="gridcell"
 *
 * A previous flatter structure (gridcells directly under role="grid", no row
 * layer) satisfied the Biome a11y lint rules but FAILED axe-core's
 * `aria-required-children` / `aria-required-parent` checks. This test renders
 * the real component and asserts both the DOM containment and a clean axe run,
 * so the row layer can never silently regress. It also asserts the roving
 * tabindex: one gridcell is the tab stop and arrow/Home/End keys move DOM focus.
 */

import { fireEvent, render, screen } from '@testing-library/react';
import { axe } from 'jest-axe';
import { describe, expect, it } from 'vitest';
import { ZKPComputeVisualizer } from '@/components/algorithms/ZKPComputeVisualizer';

describe('ZKPComputeVisualizer grid accessibility (WAI-ARIA grid pattern)', () => {
  it('renders a grid → row → gridcell hierarchy with no axe violations', async () => {
    // 16 rounds × 8 cols = 2 rows; injectFailures off keeps the run deterministic.
    const { container } = render(<ZKPComputeVisualizer roundCount={16} injectFailures={false} />);

    // The auto-build effect seeds the cells asynchronously — wait for them.
    const cells = await screen.findAllByRole('gridcell');
    expect(cells).toHaveLength(16);

    // Exactly one grid, owning the expected number of rows.
    const grids = screen.getAllByRole('grid');
    expect(grids).toHaveLength(1);
    const grid = grids[0];

    const rows = screen.getAllByRole('row');
    expect(rows).toHaveLength(Math.ceil(16 / 8));

    // Containment: every row's parent is the grid; every gridcell's parent is a row.
    for (const row of rows) {
      expect(row.parentElement).toBe(grid);
    }
    for (const cell of cells) {
      expect(cell.parentElement?.getAttribute('role')).toBe('row');
    }

    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it('uses a roving tabindex: one tab stop, and arrow keys move DOM focus', async () => {
    render(<ZKPComputeVisualizer roundCount={16} injectFailures={false} />);
    const cells = await screen.findAllByRole('gridcell');

    // Exactly one gridcell is in the tab order; the grid container itself is not.
    expect(cells.filter((c) => c.tabIndex === 0)).toHaveLength(1);
    expect(cells[0]?.tabIndex).toBe(0);
    expect(screen.getByRole('grid').tabIndex).toBe(-1);

    cells[0]?.focus();
    fireEvent.keyDown(cells[0] as HTMLElement, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(cells[1]);
    expect(cells[1]?.tabIndex).toBe(0);
    expect(cells[0]?.tabIndex).toBe(-1);

    fireEvent.keyDown(cells[1] as HTMLElement, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(cells[9]);

    fireEvent.keyDown(cells[9] as HTMLElement, { key: 'Home' });
    expect(document.activeElement).toBe(cells[8]);
    fireEvent.keyDown(cells[8] as HTMLElement, { key: 'End' });
    expect(document.activeElement).toBe(cells[15]);
    expect(cells[15]?.getAttribute('aria-selected')).toBe('true');
  });
});

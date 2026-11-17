/**
 * Tests for the editable regression data table: header identity across
 * column additions and in-progress cell text across row removal.
 */

import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { DataTable, type DataTableValue } from './DataTable';

function Harness({ initial }: { initial: DataTableValue }) {
  const [value, setValue] = useState(initial);
  return <DataTable columns={value.columns} rows={value.rows} onChange={setValue} />;
}

describe('DataTable', () => {
  it('keeps header inputs mounted when a column is added', () => {
    render(<Harness initial={{ columns: ['x1', 'y1'], rows: [[1, 2]] }} />);
    const [first] = screen.getAllByLabelText('columnName');
    fireEvent.click(screen.getByRole('button', { name: 'addColumn' }));

    expect(screen.getAllByLabelText('columnName')).toHaveLength(3);
    expect(screen.getAllByLabelText('columnName')[0]).toBe(first);
  });

  it('drops in-progress cell text when a row is removed', () => {
    render(
      <Harness
        initial={{
          columns: ['x1', 'y1'],
          rows: [
            [1, 2],
            [3, 4],
            [5, 6],
          ],
        }}
      />,
    );
    // Start editing row 2 (index 1) with a partial entry that is not the stored value.
    fireEvent.change(screen.getByLabelText('x1 2'), { target: { value: '7.' } });
    expect(screen.getByLabelText('x1 2')).toHaveValue('7.');

    fireEvent.click(screen.getByRole('button', { name: 'removeRow 1' }));

    // The row that moved into index 1 shows its own stored value.
    expect(screen.getByLabelText('x1 2')).toHaveValue('5');
  });
});

import { describe, expect, it } from 'vitest';
import { cellAt, flattenGrid } from './webgpu-heatmap';

// One orientation everywhere: row 0 of `data` is the top row of the canvas, the
// GPU buffers hold `flattenGrid(data)` unflipped, and hover maps through `cellAt`.
describe('heatmap grid orientation', () => {
  const data = [
    [1, 2, 3],
    [4, 5, 6],
  ];

  it('flattens row-major without flipping rows', () => {
    expect(Array.from(flattenGrid(data))).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('maps a pointer near the top-left to row 0 and the bottom-right to the last row', () => {
    expect(cellAt(0.01, 0.01, 3, 2)).toEqual({ x: 0, y: 0, index: 0 });
    expect(cellAt(0.99, 0.99, 3, 2)).toEqual({ x: 2, y: 1, index: 5 });
  });

  it('addresses the same value through the hover index and the uploaded buffer', () => {
    const flat = flattenGrid(data);
    for (const [fx, fy] of [
      [0.1, 0.1],
      [0.5, 0.2],
      [0.9, 0.7],
    ] as const) {
      const cell = cellAt(fx, fy, 3, 2);
      expect(cell).not.toBeNull();
      if (cell) expect(flat[cell.index]).toBe(data[cell.y]?.[cell.x]);
    }
  });

  it('returns null outside the grid', () => {
    expect(cellAt(-0.01, 0.5, 3, 2)).toBeNull();
    expect(cellAt(0.5, 1, 3, 2)).toBeNull();
  });
});

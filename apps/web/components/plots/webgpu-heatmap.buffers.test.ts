import { describe, expect, it } from 'vitest';
import { flattenGrid } from './webgpu-heatmap';

describe('heatmap field buffer sizing', () => {
  // The heatmap binds the field as a storage buffer written with queue.writeBuffer and
  // sized cells * 4. Storage buffers need 4-byte alignment only; the 256-byte
  // bytesPerRow rule belongs to texture/buffer copies, which the heatmap never makes.
  it.each([
    [3, 5],
    [7, 7],
    [64, 48],
    [100, 100],
  ])('uploads exactly cols*rows*4 bytes for a %i x %i grid, a multiple of 4', (cols, rows) => {
    const grid = Array.from({ length: rows }, (_, r) =>
      Array.from({ length: cols }, (_, c) => r * cols + c),
    );
    const flat = flattenGrid(grid);
    expect(flat.byteLength).toBe(cols * rows * 4);
    expect(flat.byteLength % 4).toBe(0);
  });

  it('fills missing cells of ragged rows with zero without changing the byte length', () => {
    const flat = flattenGrid([[1, 2, 3], [4]]);
    expect(flat.byteLength).toBe(2 * 3 * 4);
    expect(Array.from(flat)).toEqual([1, 2, 3, 4, 0, 0]);
  });
});

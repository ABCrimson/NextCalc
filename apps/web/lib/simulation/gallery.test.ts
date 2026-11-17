import type { MathCell, SimulationCell, SimulationKind, TextCell } from '@nextcalc/contracts';
import { describe, expect, it } from 'vitest';
import {
  filterGalleryWorksheets,
  isSimulationCellData,
  simKindsOf,
} from '@/lib/simulation/gallery';

interface Worksheet {
  id: string;
  content: unknown;
}

let nextId = 0;

/** A simulation cell in the stored worksheet shape (`@nextcalc/contracts`). */
function simCell(sim: SimulationKind): SimulationCell {
  nextId += 1;
  return {
    id: `sim-${nextId}`,
    kind: 'simulation',
    sim,
    preset: 'default',
    params: { alpha: 0.1 },
    createdAt: 1,
    updatedAt: 1,
  };
}

function textCell(content: string): TextCell {
  nextId += 1;
  return { id: `text-${nextId}`, kind: 'text', content, createdAt: 1, updatedAt: 1 };
}

function mathCell(input: string): MathCell {
  nextId += 1;
  return {
    id: `math-${nextId}`,
    kind: 'math',
    input,
    result: null,
    latex: null,
    variables: [],
    status: 'idle',
    errorMessage: null,
    createdAt: 1,
    updatedAt: 1,
  };
}

describe('isSimulationCellData', () => {
  it('accepts a simulation cell shape', () => {
    expect(isSimulationCellData(simCell('lorenz'))).toBe(true);
  });

  it('rejects non-simulation cell kinds', () => {
    expect(isSimulationCellData(mathCell('2+2'))).toBe(false);
    expect(isSimulationCellData(textCell('hi'))).toBe(false);
  });

  it('rejects malformed / non-object values', () => {
    expect(isSimulationCellData(null)).toBe(false);
    expect(isSimulationCellData(undefined)).toBe(false);
    expect(isSimulationCellData('simulation')).toBe(false);
    expect(isSimulationCellData(42)).toBe(false);
    const { sim: _sim, ...missingSim } = simCell('lorenz');
    expect(isSimulationCellData(missingSim)).toBe(false); // missing sim
    const { kind: _kind, ...missingKind } = simCell('lorenz');
    expect(isSimulationCellData(missingKind)).toBe(false); // missing kind
    expect(isSimulationCellData({ ...simCell('lorenz'), sim: 5 })).toBe(false); // sim not a string
  });

  it('rejects a simulation cell the shared cell schema refuses', () => {
    expect(isSimulationCellData({ ...simCell('lorenz'), sim: 'quantum-foam' })).toBe(false);
    expect(isSimulationCellData({ kind: 'simulation', sim: 'lorenz' })).toBe(false); // no id/params
    expect(
      isSimulationCellData({ ...simCell('lorenz'), params: { alpha: Number.POSITIVE_INFINITY } }),
    ).toBe(false);
  });
});

describe('simKindsOf', () => {
  it('collects unique simulation kinds from a cell array', () => {
    const content = [
      mathCell('x=1'),
      simCell('pde-heat'),
      simCell('lorenz'),
      simCell('pde-heat'), // duplicate
    ];
    expect(simKindsOf(content).sort()).toEqual(['lorenz', 'pde-heat']);
  });

  it('returns an empty array for a worksheet with no simulation cells', () => {
    const content = [mathCell('x=1'), textCell('notes')];
    expect(simKindsOf(content)).toEqual([]);
  });

  it('returns an empty array for malformed content (not an array)', () => {
    expect(simKindsOf(null)).toEqual([]);
    expect(simKindsOf(undefined)).toEqual([]);
    expect(simKindsOf('not-an-array')).toEqual([]);
    expect(simKindsOf(simCell('lorenz'))).toEqual([]);
  });

  it('skips malformed cells within an otherwise valid array', () => {
    const content = [null, 42, simCell('lorenz'), { notACell: true }];
    expect(simKindsOf(content)).toEqual(['lorenz']);
  });

  it('ignores cells in the legacy { cells: [{ type }] } shape', () => {
    expect(simKindsOf({ cells: [{ id: 'cell-1', type: 'markdown', content: '# x' }] })).toEqual([]);
  });
});

describe('filterGalleryWorksheets', () => {
  it('keeps only worksheets containing at least one simulation cell', () => {
    const worksheets: Worksheet[] = [
      { id: 'text-only', content: [textCell('hi')] },
      { id: 'has-sim', content: [simCell('lorenz')] },
      { id: 'empty', content: [] },
      {
        id: 'multi-sim',
        content: [simCell('pde-wave'), simCell('direction-field')],
      },
    ];

    const result = filterGalleryWorksheets(worksheets);

    expect(result.map((item) => item.worksheet.id)).toEqual(['has-sim', 'multi-sim']);
  });

  it('attaches the distinct simKinds alongside each surviving worksheet', () => {
    const worksheets: Worksheet[] = [
      {
        id: 'multi-sim',
        content: [simCell('pde-wave'), simCell('direction-field')],
      },
    ];

    const result = filterGalleryWorksheets(worksheets);

    expect(result).toHaveLength(1);
    expect(result[0]?.simKinds.sort()).toEqual(['direction-field', 'pde-wave']);
  });

  it('returns an empty array when nothing qualifies', () => {
    const worksheets: Worksheet[] = [
      { id: 'a', content: [textCell('hi')] },
      { id: 'b', content: [] },
    ];
    expect(filterGalleryWorksheets(worksheets)).toEqual([]);
  });

  it('returns an empty array for an empty worksheet list', () => {
    expect(filterGalleryWorksheets([])).toEqual([]);
  });
});

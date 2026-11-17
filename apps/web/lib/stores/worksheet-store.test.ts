import { MAX_WORKSHEET_CELLS, type WorksheetCell } from '@nextcalc/contracts';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useWorksheetStore, type WorksheetDocument } from '@/lib/stores/worksheet-store';

const getStore = () => useWorksheetStore.getState();

function mathCell(over: Partial<WorksheetCell> = {}): WorksheetCell {
  return {
    id: 'c1',
    kind: 'math',
    input: '1+1',
    result: '2',
    latex: '2',
    variables: [],
    status: 'success',
    errorMessage: null,
    createdAt: 1_000,
    updatedAt: 1_000,
    ...over,
  } as WorksheetCell;
}

function doc(over: Partial<WorksheetDocument> = {}): WorksheetDocument {
  return {
    id: 'doc-1',
    title: 'Imported',
    cells: [mathCell()],
    createdAt: 1_000,
    updatedAt: 1_000,
    ...over,
  };
}

/** Adds a cell and returns its id; below MAX_WORKSHEET_CELLS a refusal is a test failure. */
function addCellId(...args: Parameters<ReturnType<typeof getStore>['addCell']>): string {
  const id = getStore().addCell(...args);
  if (id === null) throw new Error('addCell refused a cell below MAX_WORKSHEET_CELLS');
  return id;
}

describe('worksheet-store import and peer sync', () => {
  beforeEach(() => getStore().resetWorksheet());
  afterEach(() => getStore().resetWorksheet());

  describe('importFromJSON (web-lib-config-06)', () => {
    it('forks: detaches from the open database row', () => {
      getStore().hydrate({ worksheetId: 'db-row', title: 'Mine', cells: [mathCell()], version: 7 });
      const ok = getStore().importFromJSON(JSON.stringify(doc()));
      expect(ok).toBe(true);
      expect(getStore().worksheetId).toBeNull();
      expect(getStore().version).toBe(0);
      expect(getStore().visibility).toBe('PRIVATE');
      expect(getStore().isDirty).toBe(true);
      expect(getStore().worksheet.title).toBe('Imported');
      expect(getStore().worksheet.id).not.toBe('doc-1');
    });

    it('rejects a plot cell with non-numeric viewport', () => {
      const bad = {
        ...doc(),
        cells: [
          {
            id: 'p',
            kind: 'plot',
            expressions: 'x',
            xMin: 'a',
            xMax: 1,
            yMin: 0,
            yMax: 1,
            status: 'idle',
            errorMessage: null,
            createdAt: 1,
            updatedAt: 1,
          },
        ],
      };
      const before = getStore().worksheet;
      expect(getStore().importFromJSON(JSON.stringify(bad))).toBe(false);
      expect(getStore().worksheet).toBe(before);
    });

    it('rejects a simulation cell with non-numeric params', () => {
      const bad = {
        ...doc(),
        cells: [
          {
            id: 's',
            kind: 'simulation',
            sim: 'pde-heat',
            preset: 'x',
            params: { a: 'nope' },
            createdAt: 1,
            updatedAt: 1,
          },
        ],
      };
      expect(getStore().importFromJSON(JSON.stringify(bad))).toBe(false);
    });
  });

  describe('applyPeerSnapshot (web-lib-config-06)', () => {
    it('keeps the database row when the snapshot is the same document', () => {
      getStore().hydrate({
        worksheetId: 'doc-1',
        title: 'Mine',
        cells: [mathCell()],
        version: 3,
      });
      const ok = getStore().applyPeerSnapshot(doc({ id: 'doc-1', title: 'Peer title' }));
      expect(ok).toBe(true);
      expect(getStore().worksheetId).toBe('doc-1');
      expect(getStore().version).toBe(3);
      expect(getStore().worksheet.title).toBe('Peer title');
    });

    it('detaches from the database row when the snapshot is a different document', () => {
      getStore().hydrate({ worksheetId: 'db-row', title: 'Mine', cells: [mathCell()], version: 3 });
      expect(getStore().applyPeerSnapshot(doc({ id: 'other' }))).toBe(true);
      expect(getStore().worksheetId).toBeNull();
      expect(getStore().version).toBe(0);
    });

    it('rejects malformed snapshots', () => {
      expect(getStore().applyPeerSnapshot({ cells: [{ kind: 'math' }] })).toBe(false);
    });
  });

  describe('bigint bindings (web-lib-config-07)', () => {
    it('exportAsJSON does not throw and round-trips a bigint binding', () => {
      const big = 2n ** 70n;
      getStore().setMathResult(getStore().worksheet.cells[0]!.id, '1', '1', [
        { name: 'x', value: big },
      ]);
      const json = getStore().exportAsJSON();
      expect(getStore().importFromJSON(json)).toBe(true);
      const cell = getStore().worksheet.cells[0]!;
      expect(cell.kind === 'math' && cell.variables[0]?.value).toBe(big);
    });

    it('persists a bigint binding to storage without throwing', () => {
      getStore().setMathResult(getStore().worksheet.cells[0]!.id, '1', '1', [
        { name: 'x', value: 2n ** 70n },
      ]);
      const raw = localStorage.getItem('worksheet-storage');
      expect(raw).toContain('1180591620717411303424');
    });

    it('hydrate revives serialized bigint bindings from the database', () => {
      getStore().hydrate({
        worksheetId: 'db-row',
        title: 'Mine',
        cells: [
          mathCell({
            variables: [{ name: 'x', value: { $bigint: '1180591620717411303424' } }],
          } as unknown as Partial<WorksheetCell>),
        ],
        version: 1,
      });
      const cell = getStore().worksheet.cells[0]!;
      expect(cell.kind === 'math' && cell.variables[0]?.value).toBe(2n ** 70n);
    });
  });

  describe('rehydrate from storage (web-lib-config-47)', () => {
    const STORAGE_KEY = 'worksheet-storage';

    function seed(state: unknown, version: number): void {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ state, version }));
    }

    /**
     * Simulates a page reload: the saved envelope is put back after the store
     * has been reset, so rehydrate must restore it rather than keep in-memory state.
     */
    async function reload(): Promise<void> {
      const saved = localStorage.getItem(STORAGE_KEY);
      getStore().resetWorksheet();
      if (saved !== null) localStorage.setItem(STORAGE_KEY, saved);
      await useWorksheetStore.persist.rehydrate();
    }

    it('writes the envelope at version 1', () => {
      getStore().setTitle('Versioned');
      const envelope = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
      expect(envelope.version).toBe(1);
      expect(envelope.state.worksheet.title).toBe('Versioned');
    });

    it('keeps a valid version-0 document and rewrites it at version 1', async () => {
      seed(
        {
          worksheet: doc({ title: 'Saved' }),
          worksheetId: 'row-1',
          version: 4,
          visibility: 'PUBLIC',
        },
        0,
      );

      await useWorksheetStore.persist.rehydrate();

      expect(getStore().worksheet).toEqual(doc({ title: 'Saved' }));
      expect(getStore().worksheetId).toBe('row-1');
      expect(getStore().version).toBe(4);
      expect(getStore().visibility).toBe('PUBLIC');
      expect(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null').version).toBe(1);
    });

    it('revives bigint bindings before validating a stored document', async () => {
      seed(
        {
          worksheet: doc({
            cells: [
              mathCell({
                variables: [{ name: 'x', value: { $bigint: '1180591620717411303424' } }],
              } as unknown as Partial<WorksheetCell>),
            ],
          }),
          worksheetId: null,
          version: 0,
          visibility: 'PRIVATE',
        },
        1,
      );

      await useWorksheetStore.persist.rehydrate();

      const cell = getStore().worksheet.cells[0]!;
      expect(cell.kind === 'math' && cell.variables[0]?.value).toBe(2n ** 70n);
    });

    it.each([0, 1])(
      'discards a version-%i document with a cell of unknown kind and keeps a fresh worksheet',
      async (storedVersion) => {
        seed(
          {
            worksheet: doc({
              title: 'Corrupt',
              cells: [{ ...mathCell(), kind: 'spreadsheet' } as unknown as WorksheetCell],
            }),
            worksheetId: 'row-9',
            version: 7,
            visibility: 'PUBLIC',
          },
          storedVersion,
        );

        await useWorksheetStore.persist.rehydrate();

        const { worksheet } = getStore();
        expect(worksheet.id).not.toBe('doc-1');
        expect(worksheet.title).toBe('Untitled Worksheet');
        expect(worksheet.cells).toHaveLength(1);
        expect(worksheet.cells[0]?.kind).toBe('math');
        expect(getStore().worksheetId).toBeNull();
        expect(getStore().version).toBe(0);
        expect(getStore().visibility).toBe('PRIVATE');
      },
    );

    it('discards stored metadata of the wrong type', async () => {
      seed({ worksheet: doc(), worksheetId: 42, version: 'two', visibility: 'SECRET' }, 1);

      await useWorksheetStore.persist.rehydrate();

      expect(getStore().worksheet.title).toBe('Untitled Worksheet');
      expect(getStore().worksheetId).toBeNull();
      expect(getStore().version).toBe(0);
    });

    it('clamps an over-long title so the store’s own document survives rehydrate', async () => {
      getStore().addCell('text');
      getStore().setTitle('x'.repeat(501));
      const { id, cells } = getStore().worksheet;

      await reload();

      expect(getStore().worksheet.id).toBe(id);
      expect(getStore().worksheet.cells).toEqual(cells);
      expect(getStore().worksheet.title).toHaveLength(500);
    });

    it('gives a hydrated worksheet with no cells one cell, so it survives rehydrate', async () => {
      getStore().hydrate({ worksheetId: 'w1', title: 'T', cells: [], version: 2 });
      const { id } = getStore().worksheet;

      await reload();

      expect(getStore().worksheet.id).toBe(id);
      expect(getStore().worksheetId).toBe('w1');
      expect(getStore().worksheet.cells).toHaveLength(1);
    });

    it('drops a binding whose name is over 256 characters, so the worksheet survives reload', async () => {
      const cellId = getStore().worksheet.cells[0]!.id;
      getStore().setMathResult(cellId, '1', '1', [
        { name: 'y'.repeat(257), value: 1 },
        { name: 'x', value: 2 },
      ]);
      const { id } = getStore().worksheet;

      await reload();

      expect(getStore().worksheet.id).toBe(id);
      const cell = getStore().worksheet.cells[0]!;
      expect(cell.kind === 'math' && cell.variables).toEqual([{ name: 'x', value: 2 }]);
    });

    it('refuses a cell past MAX_WORKSHEET_CELLS, so the worksheet survives reload', async () => {
      while (getStore().worksheet.cells.length < MAX_WORKSHEET_CELLS) {
        expect(getStore().addCell('text')).not.toBeNull();
      }
      const { id } = getStore().worksheet;

      expect(getStore().addCell('text')).toBeNull();
      expect(getStore().worksheet.cells).toHaveLength(MAX_WORKSHEET_CELLS);

      await reload();

      expect(getStore().worksheet.id).toBe(id);
      expect(getStore().worksheet.cells).toHaveLength(MAX_WORKSHEET_CELLS);
    });

    it('refuses a non-finite plot viewport, so the worksheet survives reload', async () => {
      const plotId = addCellId('plot');
      getStore().updatePlotViewport(plotId, {
        xMin: -5,
        xMax: Number.POSITIVE_INFINITY,
        yMin: -2,
        yMax: 2,
      });
      const { id } = getStore().worksheet;

      await reload();

      expect(getStore().worksheet.id).toBe(id);
      const plot = getStore().worksheet.cells.find((c) => c.id === plotId);
      expect(plot).toMatchObject({ kind: 'plot', xMin: -10, xMax: 10 });
    });

    it('refuses non-finite simulation params, so the worksheet survives reload', async () => {
      const simId = addCellId('simulation');
      const before = getStore().worksheet.cells.find((c) => c.id === simId);
      getStore().updateSimulation(simId, { params: { alpha: Number.NaN } });
      const { id } = getStore().worksheet;

      await reload();

      expect(getStore().worksheet.id).toBe(id);
      const sim = getStore().worksheet.cells.find((c) => c.id === simId);
      expect(sim?.kind === 'simulation' && sim.params).toEqual(
        before?.kind === 'simulation' && before.params,
      );
    });
  });

  describe('applyRemoteCells (web-lib-config-08)', () => {
    it('writes the remote cell verbatim, keeping its updatedAt', () => {
      getStore().applyRemoteCells([mathCell({ id: 'r1', input: 'x', updatedAt: 5_000 })]);
      const cell = getStore().worksheet.cells.find((c) => c.id === 'r1');
      expect(cell?.updatedAt).toBe(5_000);
      expect(cell?.kind === 'math' && cell.input).toBe('x');
      expect(cell?.kind === 'math' && cell.result).toBe('2');
    });

    it('ignores an older remote cell and invalid cells', () => {
      getStore().applyRemoteCells([mathCell({ id: 'r1', input: 'new', updatedAt: 5_000 })]);
      getStore().applyRemoteCells([
        mathCell({ id: 'r1', input: 'old', updatedAt: 4_000 }),
        { kind: 'math', id: 'bad' },
      ]);
      const cells = getStore().worksheet.cells;
      expect(cells.find((c) => c.id === 'r1')?.kind === 'math').toBe(true);
      expect(cells.some((c) => c.id === 'bad')).toBe(false);
      const r1 = cells.find((c) => c.id === 'r1');
      expect(r1?.kind === 'math' && r1.input).toBe('new');
    });

    it('skips new remote cells once the worksheet holds MAX_WORKSHEET_CELLS', () => {
      const remote = Array.from({ length: MAX_WORKSHEET_CELLS }, (_, i) =>
        mathCell({ id: `r${i}`, updatedAt: 5_000 }),
      );
      const applied = getStore().applyRemoteCells(remote);
      expect(applied).toHaveLength(MAX_WORKSHEET_CELLS - 1);
      expect(getStore().worksheet.cells).toHaveLength(MAX_WORKSHEET_CELLS);
    });
  });
});

describe('worksheet-store cell editing', () => {
  beforeEach(() => {
    getStore().resetWorksheet();
  });

  afterEach(() => {
    getStore().resetWorksheet();
  });

  describe('initial state', () => {
    it('starts with a default worksheet', () => {
      const { worksheet } = getStore();
      expect(worksheet.title).toBe('Untitled Worksheet');
      expect(worksheet.cells).toHaveLength(1);
      expect(worksheet.cells[0]!.kind).toBe('math');
    });

    it('starts with isDirty false', () => {
      expect(getStore().isDirty).toBe(false);
    });

    it('starts with no worksheetId', () => {
      expect(getStore().worksheetId).toBeNull();
    });
  });

  describe('addCell', () => {
    it('adds a math cell at the end', () => {
      getStore().addCell('math');
      expect(getStore().worksheet.cells).toHaveLength(2);
      expect(getStore().worksheet.cells[1]!.kind).toBe('math');
    });

    it('adds a text cell', () => {
      getStore().addCell('text');
      const cells = getStore().worksheet.cells;
      expect(cells[cells.length - 1]!.kind).toBe('text');
    });

    it('adds a plot cell', () => {
      getStore().addCell('plot');
      const cells = getStore().worksheet.cells;
      const plotCell = cells[cells.length - 1]!;
      expect(plotCell).toMatchObject({ kind: 'plot', expressions: 'sin(x)', xMin: -10, xMax: 10 });
    });

    it('inserts after a specific cell', () => {
      const firstId = getStore().worksheet.cells[0]!.id;
      const secondId = addCellId('math');
      const thirdId = addCellId('math');
      const insertedId = addCellId('text', firstId);
      const cells = getStore().worksheet.cells;
      expect(cells.map((c) => c.id)).toEqual([firstId, insertedId, secondId, thirdId]);
      expect(cells[1]!.kind).toBe('text');
    });

    it('inserts at the beginning when afterId is null', () => {
      const firstId = getStore().worksheet.cells[0]!.id;
      const secondId = addCellId('math');
      const insertedId = addCellId('text', null);
      expect(getStore().worksheet.cells.map((c) => c.id)).toEqual([insertedId, firstId, secondId]);
    });

    it('appends when afterId is undefined', () => {
      const firstId = getStore().worksheet.cells[0]!.id;
      const appendedId = addCellId('text', undefined);
      expect(getStore().worksheet.cells.map((c) => c.id)).toEqual([firstId, appendedId]);
    });

    it('returns the new cell id', () => {
      const id = getStore().addCell('math');
      expect(typeof id).toBe('string');
      expect(id?.length).toBeGreaterThan(0);
      expect(getStore().worksheet.cells.at(-1)?.id).toBe(id);
    });

    it('marks the worksheet as dirty', () => {
      getStore().addCell('math');
      expect(getStore().isDirty).toBe(true);
    });
  });

  describe('deleteCell', () => {
    it('removes a cell by id', () => {
      const secondId = addCellId('math');
      getStore().deleteCell(secondId);
      expect(getStore().worksheet.cells).toHaveLength(1);
    });

    it('keeps at least one cell', () => {
      const onlyCell = getStore().worksheet.cells[0]!.id;
      getStore().deleteCell(onlyCell);
      expect(getStore().worksheet.cells).toHaveLength(1);
    });

    it('does nothing for non-existent id', () => {
      getStore().addCell('math');
      getStore().deleteCell('nonexistent');
      expect(getStore().worksheet.cells).toHaveLength(2);
    });
  });

  describe('moveCellUp / moveCellDown', () => {
    it('moves a cell up', () => {
      const secondId = addCellId('text');
      const firstId = getStore().worksheet.cells[0]!.id;

      getStore().moveCellUp(secondId);

      const cells = getStore().worksheet.cells;
      expect(cells[0]!.id).toBe(secondId);
      expect(cells[1]!.id).toBe(firstId);
    });

    it('does not move the first cell up', () => {
      getStore().addCell('text');
      const firstId = getStore().worksheet.cells[0]!.id;
      getStore().moveCellUp(firstId);
      expect(getStore().worksheet.cells[0]!.id).toBe(firstId);
    });

    it('moves a cell down', () => {
      const firstId = getStore().worksheet.cells[0]!.id;
      const secondId = addCellId('text');

      getStore().moveCellDown(firstId);

      const cells = getStore().worksheet.cells;
      expect(cells[0]!.id).toBe(secondId);
      expect(cells[1]!.id).toBe(firstId);
    });

    it('does not move the last cell down', () => {
      const secondId = addCellId('text');
      getStore().moveCellDown(secondId);
      const cells = getStore().worksheet.cells;
      expect(cells[cells.length - 1]!.id).toBe(secondId);
    });
  });

  describe('content mutations', () => {
    it('updates math cell input', () => {
      const cellId = getStore().worksheet.cells[0]!.id;
      getStore().updateMathInput(cellId, '2 + 3');

      const cell = getStore().worksheet.cells[0]!;
      expect(cell.kind === 'math' && cell.input).toBe('2 + 3');
    });

    it('resets math cell state when input changes', () => {
      const cellId = getStore().worksheet.cells[0]!.id;
      getStore().setMathResult(cellId, '5', '2+3', []);
      getStore().updateMathInput(cellId, 'new input');

      const cell = getStore().worksheet.cells[0]!;
      expect(cell).toMatchObject({ kind: 'math', status: 'idle', result: null, latex: null });
    });

    it('updates text cell content', () => {
      const textId = addCellId('text');
      getStore().updateTextContent(textId, '# Hello');
      const cell = getStore().worksheet.cells.find((c) => c.id === textId);
      expect(cell?.kind === 'text' && cell.content).toBe('# Hello');
    });

    it('updates plot expressions', () => {
      const plotId = addCellId('plot');
      getStore().updatePlotExpressions(plotId, 'cos(x), tan(x)');
      const cell = getStore().worksheet.cells.find((c) => c.id === plotId);
      expect(cell?.kind === 'plot' && cell.expressions).toBe('cos(x), tan(x)');
    });

    it('updates plot viewport', () => {
      const plotId = addCellId('plot');
      getStore().updatePlotViewport(plotId, { xMin: -5, xMax: 5, yMin: -2, yMax: 2 });
      const cell = getStore().worksheet.cells.find((c) => c.id === plotId);
      expect(cell).toMatchObject({ kind: 'plot', xMin: -5, xMax: 5, yMin: -2, yMax: 2 });
    });
  });

  describe('evaluation state', () => {
    it('sets math cell to pending', () => {
      const cellId = getStore().worksheet.cells[0]!.id;
      getStore().setMathPending(cellId);

      const cell = getStore().worksheet.cells[0]!;
      expect(cell.kind === 'math' && cell.status).toBe('pending');
    });

    it('sets math result', () => {
      const cellId = getStore().worksheet.cells[0]!.id;
      getStore().setMathResult(cellId, '42', '42', [{ name: 'x', value: 42 }]);

      const cell = getStore().worksheet.cells[0]!;
      expect(cell).toMatchObject({
        kind: 'math',
        result: '42',
        latex: '42',
        status: 'success',
        variables: [{ name: 'x', value: 42 }],
      });
    });

    it('sets math error', () => {
      const cellId = getStore().worksheet.cells[0]!.id;
      getStore().setMathError(cellId, 'Division by zero');

      const cell = getStore().worksheet.cells[0]!;
      expect(cell).toMatchObject({
        kind: 'math',
        status: 'error',
        errorMessage: 'Division by zero',
        result: null,
      });
    });

    it('sets plot status', () => {
      const plotId = addCellId('plot');
      getStore().setPlotStatus(plotId, 'error', 'Invalid function');

      const cell = getStore().worksheet.cells.find((c) => c.id === plotId);
      expect(cell).toMatchObject({
        kind: 'plot',
        status: 'error',
        errorMessage: 'Invalid function',
      });
    });
  });

  describe('getVariablesUpTo', () => {
    it('collects variables from cells before the target', () => {
      const cell1Id = getStore().worksheet.cells[0]!.id;
      const cell2Id = addCellId('math');
      const cell3Id = addCellId('math');

      getStore().setMathResult(cell1Id, '5', 'x=5', [{ name: 'x', value: 5 }]);
      getStore().setMathResult(cell2Id, '10', 'y=10', [{ name: 'y', value: 10 }]);

      const scope = getStore().getVariablesUpTo(cell3Id);
      expect(scope).toEqual({ x: 5, y: 10 });
    });

    it('does not include variables from the target cell itself', () => {
      const cell1Id = getStore().worksheet.cells[0]!.id;
      getStore().setMathResult(cell1Id, '5', 'x=5', [{ name: 'x', value: 5 }]);

      const scope = getStore().getVariablesUpTo(cell1Id);
      expect(scope).toEqual({});
    });

    it('skips non-math and error cells', () => {
      const cell1Id = getStore().worksheet.cells[0]!.id;
      getStore().addCell('text');
      const cell3Id = addCellId('math');

      getStore().setMathResult(cell1Id, '5', 'x=5', [{ name: 'x', value: 5 }]);

      const scope = getStore().getVariablesUpTo(cell3Id);
      expect(scope).toEqual({ x: 5 });
    });
  });

  describe('setTitle', () => {
    it('updates the worksheet title', () => {
      getStore().setTitle('My Worksheet');
      expect(getStore().worksheet.title).toBe('My Worksheet');
      expect(getStore().isDirty).toBe(true);
    });
  });

  describe('resetWorksheet', () => {
    it('resets to a fresh worksheet', () => {
      getStore().addCell('math');
      getStore().setTitle('Modified');

      getStore().resetWorksheet();

      expect(getStore().worksheet.title).toBe('Untitled Worksheet');
      expect(getStore().worksheet.cells).toHaveLength(1);
      expect(getStore().isDirty).toBe(false);
      expect(getStore().worksheetId).toBeNull();
    });
  });

  describe('hydrate', () => {
    it('replaces the worksheet with hydrated data', () => {
      getStore().hydrate({
        worksheetId: 'ws-123',
        title: 'Hydrated',
        cells: [],
        version: 5,
      });

      expect(getStore().worksheet.title).toBe('Hydrated');
      expect(getStore().worksheetId).toBe('ws-123');
      expect(getStore().version).toBe(5);
      expect(getStore().isDirty).toBe(false);
    });

    it('gives an empty cell list one math cell, as every stored document has at least one', () => {
      getStore().hydrate({ worksheetId: 'ws-empty', title: 'Empty', cells: [], version: 1 });
      expect(getStore().worksheet.cells).toHaveLength(1);
      expect(getStore().worksheet.cells[0]?.kind).toBe('math');
    });
  });

  describe('markClean', () => {
    it('updates version and clears dirty flag', () => {
      getStore().addCell('math');
      expect(getStore().isDirty).toBe(true);

      getStore().markClean(3, 'ws-456');

      expect(getStore().isDirty).toBe(false);
      expect(getStore().version).toBe(3);
      expect(getStore().worksheetId).toBe('ws-456');
    });
  });

  describe('exportAsJSON / importFromJSON', () => {
    it('round-trips a worksheet', () => {
      getStore().setTitle('Export Test');
      getStore().addCell('text');

      const json = getStore().exportAsJSON();
      getStore().resetWorksheet();
      getStore().importFromJSON(json);

      expect(getStore().worksheet.title).toBe('Export Test');
      expect(getStore().worksheet.cells).toHaveLength(2);
    });

    it('silently ignores invalid JSON', () => {
      const titleBefore = getStore().worksheet.title;
      getStore().importFromJSON('not valid json');
      expect(getStore().worksheet.title).toBe(titleBefore);
    });

    it('rejects invalid structure', () => {
      const titleBefore = getStore().worksheet.title;
      getStore().importFromJSON(JSON.stringify({ invalid: true }));
      expect(getStore().worksheet.title).toBe(titleBefore);
    });
  });
});

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  useWorksheetStore,
  type WorksheetCell,
  type WorksheetDocument,
} from '@/lib/stores/worksheet-store';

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
  });
});

/**
 * Worksheet Store
 *
 * Zustand store for the Jupyter-like worksheet/notebook interface.
 * Manages cells, variable scope across cells, auto-save, and export.
 */

import {
  MAX_WORKSHEET_CELLS,
  type MathCell,
  type PlotCell,
  plotCellSchema,
  type SimulationCell,
  type SimulationKind,
  simulationCellSchema,
  type TextCell,
  type VariableBinding,
  variableBindingSchema,
  type WorksheetCell,
  worksheetCellSchema,
  worksheetJsonReplacer,
  worksheetJsonReviver,
} from '@nextcalc/contracts';
import { create } from 'zustand';
import { createJSONStorage, devtools, persist } from 'zustand/middleware';
import { immer } from 'zustand/middleware/immer';
import { useShallow } from 'zustand/react/shallow';
import { DEFAULT_PARAMS, DEFAULT_PRESET } from '@/lib/simulation/registry';
import { generateId } from '@/lib/utils';
import { worksheetDocumentSchema } from '@/lib/validations/worksheet';

// ---------------------------------------------------------------------------
// Domain types
// ---------------------------------------------------------------------------

/** Discriminated union for cell kind */
export type CellKind = WorksheetCell['kind'];

/** Evaluation state for math/plot cells */
export type EvalStatus = MathCell['status'];

/** Gallery visibility (mirrors the Prisma WorksheetVisibility enum) */
export type WorksheetVisibility = 'PRIVATE' | 'UNLISTED' | 'PUBLIC';

/** Serialisable worksheet document (for JSON export / localStorage) */
export interface WorksheetDocument {
  readonly id: string;
  title: string;
  cells: WorksheetCell[];
  readonly createdAt: number;
  updatedAt: number;
}

// ---------------------------------------------------------------------------
// Store shape
// ---------------------------------------------------------------------------

interface WorksheetStore {
  worksheet: WorksheetDocument;

  // Cell CRUD
  /**
   * Adds a cell of `kind` and returns its id: after the cell `afterId`, at
   * the beginning for `null`, at the end for `undefined` or an unknown id.
   * Returns `null` and changes nothing when the worksheet already holds
   * `MAX_WORKSHEET_CELLS` cells.
   */
  addCell: (kind: CellKind, afterId?: string | null) => string | null;
  deleteCell: (id: string) => void;
  moveCellUp: (id: string) => void;
  moveCellDown: (id: string) => void;

  // Cell content mutations
  updateMathInput: (id: string, input: string) => void;
  updateTextContent: (id: string, content: string) => void;
  updatePlotExpressions: (id: string, expressions: string) => void;
  /** Ignores a viewport with a bound the document schema rejects (a non-finite number). */
  updatePlotViewport: (
    id: string,
    viewport: { xMin: number; xMax: number; yMin: number; yMax: number },
  ) => void;
  /** Ignores a preset or params the document schema rejects (non-finite values, over-long names). */
  updateSimulation: (
    id: string,
    patch: { sim?: SimulationKind; preset?: string; params?: Record<string, number> },
  ) => void;

  // Evaluation (called by components, not by the store itself)
  /** Records a result; bindings whose name the document schema rejects are dropped. */
  setMathResult: (id: string, result: string, latex: string, variables: VariableBinding[]) => void;
  setMathError: (id: string, message: string) => void;
  setMathPending: (id: string) => void;
  setPlotStatus: (id: string, status: EvalStatus, errorMessage?: string) => void;

  // Worksheet meta
  setTitle: (title: string) => void;
  resetWorksheet: () => void;

  // DB persistence
  worksheetId: string | null;
  version: number;
  isDirty: boolean;
  /** Server-side gallery visibility of the loaded worksheet */
  visibility: WorksheetVisibility;
  setVisibility: (visibility: WorksheetVisibility) => void;
  hydrate: (data: {
    worksheetId: string;
    title: string;
    cells: WorksheetCell[];
    version: number;
    visibility?: WorksheetVisibility;
    /**
     * Fork-on-open: when true (viewer is not the owner), the worksheet is
     * hydrated as a brand-new local draft (worksheetId null, version 0) so
     * the viewer's edits autosave as their OWN new worksheet instead of
     * conflict-spamming updates against the owner's row.
     */
    fork?: boolean;
  }) => void;
  markClean: (version: number, worksheetId: string) => void;

  // Derived
  getVariablesUpTo: (cellId: string) => Record<string, number | bigint | string>;

  // Export
  exportAsJSON: () => string;
  /**
   * Imports a worksheet file as a new local draft (fork): new document id,
   * detached from any database row, marked dirty. Returns false (state
   * untouched) when the JSON is malformed or fails schema validation.
   */
  importFromJSON: (json: string) => boolean;

  // Collaboration (remote-origin writes keep the peer's timestamps)
  /**
   * Replaces the document with a peer's snapshot. The open database row is
   * kept only when the snapshot is the same document; otherwise the session
   * detaches so autosave cannot overwrite an unrelated row. Returns false when
   * the snapshot fails validation.
   */
  applyPeerSnapshot: (snapshot: unknown) => boolean;
  /**
   * Merges peer cells last-write-wins on `updatedAt`, writing them verbatim
   * (remote timestamps preserved, no re-stamping). Invalid cells are skipped,
   * and so are new cells once the worksheet holds `MAX_WORKSHEET_CELLS`.
   * Returns the ids of the cells that were applied.
   */
  applyRemoteCells: (
    cells: readonly unknown[],
    meta?: { title?: string; updatedAt?: number },
  ) => string[];
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function createMathCell(): MathCell {
  const now = Date.now();
  return {
    id: generateId(),
    kind: 'math',
    input: '',
    result: null,
    latex: null,
    variables: [],
    status: 'idle',
    errorMessage: null,
    createdAt: now,
    updatedAt: now,
  };
}

function createTextCell(): TextCell {
  const now = Date.now();
  return {
    id: generateId(),
    kind: 'text',
    content: '',
    createdAt: now,
    updatedAt: now,
  };
}

function createPlotCell(): PlotCell {
  const now = Date.now();
  return {
    id: generateId(),
    kind: 'plot',
    expressions: 'sin(x)',
    xMin: -10,
    xMax: 10,
    yMin: -5,
    yMax: 5,
    status: 'idle',
    errorMessage: null,
    createdAt: now,
    updatedAt: now,
  };
}

function createSimulationCell(): SimulationCell {
  const now = Date.now();
  const sim: SimulationKind = 'pde-heat';
  return {
    id: generateId(),
    kind: 'simulation',
    sim,
    preset: DEFAULT_PRESET(sim),
    params: DEFAULT_PARAMS(sim),
    createdAt: now,
    updatedAt: now,
  };
}

function makeCell(kind: CellKind): WorksheetCell {
  if (kind === 'text') return createTextCell();
  if (kind === 'plot') return createPlotCell();
  if (kind === 'simulation') return createSimulationCell();
  return createMathCell();
}

function createWorksheet(): WorksheetDocument {
  const now = Date.now();
  const firstCell = createMathCell();
  return {
    id: generateId(),
    title: 'Untitled Worksheet',
    cells: [firstCell],
    createdAt: now,
    updatedAt: now,
  };
}

function touchWorksheet(ws: WorksheetDocument): void {
  ws.updatedAt = Date.now();
}

// ---------------------------------------------------------------------------
// Persistence
// ---------------------------------------------------------------------------

/** Version of the `worksheet-storage` envelope; bump it with a `migrate` step. */
const WORKSHEET_STORAGE_VERSION = 1;

/** Longest title `worksheetDocumentSchema` accepts; titles are clamped to it. */
const MAX_WORKSHEET_TITLE =
  worksheetDocumentSchema.shape.title.maxLength ?? Number.POSITIVE_INFINITY;

/** The four viewport bounds of a plot cell, as the document schema checks them. */
const plotViewportSchema = plotCellSchema.pick({ xMin: true, xMax: true, yMin: true, yMax: true });

/**
 * Longest binding name `variableBindingSchema` accepts. `setMathResult` drops longer
 * bindings; check a name against it before evaluating to tell the user why.
 */
export const MAX_BINDING_NAME =
  variableBindingSchema.shape.name.maxLength ?? Number.POSITIVE_INFINITY;

const WORKSHEET_VISIBILITIES = ['PRIVATE', 'UNLISTED', 'PUBLIC'] as const;

/** The part of the store kept in localStorage. */
interface PersistedWorksheet {
  worksheet: WorksheetDocument;
  worksheetId: string | null;
  version: number;
  visibility: WorksheetVisibility;
}

function isWorksheetVisibility(value: unknown): value is WorksheetVisibility {
  return WORKSHEET_VISIBILITIES.some((visibility) => visibility === value);
}

/**
 * Validates a stored payload (bigint bindings already revived by the
 * storage's `worksheetJsonReviver`): the document against
 * `worksheetDocumentSchema`, the metadata by type. `null` when any part is
 * malformed.
 */
function readPersistedWorksheet(persisted: unknown): PersistedWorksheet | null {
  if (typeof persisted !== 'object' || persisted === null) return null;
  const fields: Partial<Record<keyof PersistedWorksheet, unknown>> = persisted;
  const { worksheet, worksheetId, version, visibility } = fields;
  const document = worksheetDocumentSchema.safeParse(worksheet);
  if (
    !document.success ||
    !(worksheetId === null || typeof worksheetId === 'string') ||
    !(typeof version === 'number' && Number.isInteger(version) && version >= 0) ||
    !isWorksheetVisibility(visibility)
  ) {
    return null;
  }
  return { worksheet: document.data, worksheetId, version, visibility };
}

function freshPersistedWorksheet(): PersistedWorksheet {
  return { worksheet: createWorksheet(), worksheetId: null, version: 0, visibility: 'PRIVATE' };
}

/**
 * Upgrades an envelope written at an older version. Version 0 (written
 * before versioning) has today's shape and is validated like any other
 * payload; a malformed payload or an unknown version yields a fresh worksheet.
 */
function migratePersistedWorksheet(persisted: unknown, fromVersion: number): PersistedWorksheet {
  return (fromVersion === 0 && readPersistedWorksheet(persisted)) || freshPersistedWorksheet();
}

/**
 * Puts a stored payload back into the store after validating it. A missing
 * payload keeps the current state; a malformed one is discarded, so the
 * store keeps its current state (at start-up the fresh worksheet with
 * `worksheetId` null and `version` 0).
 */
function mergePersistedWorksheet(persisted: unknown, current: WorksheetStore): WorksheetStore {
  if (persisted === undefined) return current;
  const saved = readPersistedWorksheet(persisted);
  if (saved === null) {
    if (process.env.NODE_ENV === 'development') {
      console.warn('worksheet-storage: discarded a malformed stored worksheet');
    }
    return current;
  }
  return { ...current, ...saved };
}

// ---------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------

export const useWorksheetStore = create<WorksheetStore>()(
  devtools(
    persist(
      immer((set, get) => ({
        worksheet: createWorksheet(),
        worksheetId: null,
        version: 0,
        isDirty: false,
        visibility: 'PRIVATE',

        // ---------------------------------------------------------------
        // Cell CRUD
        // ---------------------------------------------------------------
        addCell: (kind, afterId) => {
          if (get().worksheet.cells.length >= MAX_WORKSHEET_CELLS) return null;
          const cell = makeCell(kind);
          set((draft) => {
            const cells = draft.worksheet.cells;
            if (afterId === null) {
              cells.unshift(cell);
            } else if (afterId === undefined) {
              cells.push(cell);
            } else {
              const idx = cells.findIndex((c) => c.id === afterId);
              if (idx === -1) {
                cells.push(cell);
              } else {
                cells.splice(idx + 1, 0, cell);
              }
            }
            touchWorksheet(draft.worksheet);
            draft.isDirty = true;
          });
          return cell.id;
        },

        deleteCell: (id) => {
          set((draft) => {
            const cells = draft.worksheet.cells;
            // Always keep at least one cell
            if (cells.length <= 1) return;
            const idx = cells.findIndex((c) => c.id === id);
            if (idx !== -1) {
              cells.splice(idx, 1);
            }
            touchWorksheet(draft.worksheet);
            draft.isDirty = true;
          });
        },

        moveCellUp: (id) => {
          set((draft) => {
            const cells = draft.worksheet.cells;
            const idx = cells.findIndex((c) => c.id === id);
            if (idx <= 0) return;
            const [cell] = cells.splice(idx, 1);
            if (!cell) return;
            cells.splice(idx - 1, 0, cell);
            touchWorksheet(draft.worksheet);
            draft.isDirty = true;
          });
        },

        moveCellDown: (id) => {
          set((draft) => {
            const cells = draft.worksheet.cells;
            const idx = cells.findIndex((c) => c.id === id);
            if (idx === -1 || idx >= cells.length - 1) return;
            const [cell] = cells.splice(idx, 1);
            if (!cell) return;
            cells.splice(idx + 1, 0, cell);
            touchWorksheet(draft.worksheet);
            draft.isDirty = true;
          });
        },

        // ---------------------------------------------------------------
        // Content mutations
        // ---------------------------------------------------------------
        updateMathInput: (id, input) => {
          set((draft) => {
            const cell = draft.worksheet.cells.find((c) => c.id === id);
            if (cell?.kind !== 'math') return;
            cell.input = input;
            // Reset result when input changes
            cell.status = 'idle';
            cell.result = null;
            cell.latex = null;
            cell.variables = [];
            cell.errorMessage = null;
            cell.updatedAt = Date.now();
            touchWorksheet(draft.worksheet);
            draft.isDirty = true;
          });
        },

        updateTextContent: (id, content) => {
          set((draft) => {
            const cell = draft.worksheet.cells.find((c) => c.id === id);
            if (cell?.kind !== 'text') return;
            cell.content = content;
            cell.updatedAt = Date.now();
            touchWorksheet(draft.worksheet);
            draft.isDirty = true;
          });
        },

        updatePlotExpressions: (id, expressions) => {
          set((draft) => {
            const cell = draft.worksheet.cells.find((c) => c.id === id);
            if (cell?.kind !== 'plot') return;
            cell.expressions = expressions;
            cell.status = 'idle';
            cell.errorMessage = null;
            cell.updatedAt = Date.now();
            touchWorksheet(draft.worksheet);
            draft.isDirty = true;
          });
        },

        updatePlotViewport: (id, viewport) => {
          if (!plotViewportSchema.safeParse(viewport).success) return;
          set((draft) => {
            const cell = draft.worksheet.cells.find((c) => c.id === id);
            if (cell?.kind !== 'plot') return;
            cell.xMin = viewport.xMin;
            cell.xMax = viewport.xMax;
            cell.yMin = viewport.yMin;
            cell.yMax = viewport.yMax;
            cell.updatedAt = Date.now();
            touchWorksheet(draft.worksheet);
            draft.isDirty = true;
          });
        },

        updateSimulation: (id, patch) => {
          set((draft) => {
            const cell = draft.worksheet.cells.find((c) => c.id === id);
            if (cell?.kind !== 'simulation') return;
            if (patch.sim !== undefined && patch.sim !== cell.sim) {
              // Switching sim kind resets preset + params to the new kind's
              // registry defaults (old params are meaningless for the new sim).
              cell.sim = patch.sim;
              cell.preset = DEFAULT_PRESET(patch.sim);
              cell.params = DEFAULT_PARAMS(patch.sim);
            }
            if (
              patch.preset !== undefined &&
              simulationCellSchema.shape.preset.safeParse(patch.preset).success
            ) {
              cell.preset = patch.preset;
            }
            if (
              patch.params !== undefined &&
              simulationCellSchema.shape.params.safeParse(patch.params).success
            ) {
              cell.params = patch.params;
            }
            cell.updatedAt = Date.now();
            touchWorksheet(draft.worksheet);
            draft.isDirty = true;
          });
        },

        // ---------------------------------------------------------------
        // Evaluation state (set by components after async evaluation)
        // ---------------------------------------------------------------
        setMathPending: (id) => {
          set((draft) => {
            const cell = draft.worksheet.cells.find((c) => c.id === id);
            if (cell?.kind !== 'math') return;
            cell.status = 'pending';
            cell.errorMessage = null;
          });
        },

        setMathResult: (id, result, latex, variables) => {
          set((draft) => {
            const cell = draft.worksheet.cells.find((c) => c.id === id);
            if (cell?.kind !== 'math') return;
            cell.result = result;
            cell.latex = latex;
            cell.variables = variables.filter((b) => b.name.length <= MAX_BINDING_NAME);
            cell.status = 'success';
            cell.errorMessage = null;
            cell.updatedAt = Date.now();
            touchWorksheet(draft.worksheet);
          });
        },

        setMathError: (id, message) => {
          set((draft) => {
            const cell = draft.worksheet.cells.find((c) => c.id === id);
            if (cell?.kind !== 'math') return;
            cell.status = 'error';
            cell.errorMessage = message;
            cell.result = null;
            cell.latex = null;
            cell.variables = [];
            cell.updatedAt = Date.now();
            touchWorksheet(draft.worksheet);
          });
        },

        setPlotStatus: (id, status, errorMessage) => {
          set((draft) => {
            const cell = draft.worksheet.cells.find((c) => c.id === id);
            if (cell?.kind !== 'plot') return;
            cell.status = status;
            cell.errorMessage = errorMessage ?? null;
          });
        },

        // ---------------------------------------------------------------
        // Worksheet meta
        // ---------------------------------------------------------------
        setTitle: (title) => {
          set((draft) => {
            draft.worksheet.title = title.slice(0, MAX_WORKSHEET_TITLE);
            touchWorksheet(draft.worksheet);
            draft.isDirty = true;
          });
        },

        resetWorksheet: () => {
          set((draft) => {
            draft.worksheet = createWorksheet();
            draft.worksheetId = null;
            draft.version = 0;
            draft.isDirty = false;
            draft.visibility = 'PRIVATE';
          });
        },

        // ---------------------------------------------------------------
        // Variable scope: collect variables from all math cells before `cellId`
        // ---------------------------------------------------------------
        getVariablesUpTo: (cellId) => {
          const cells = get().worksheet.cells;
          const scope: Record<string, number | bigint | string> = {};
          for (const cell of cells) {
            if (cell.id === cellId) break;
            if (cell.kind === 'math' && cell.status === 'success') {
              for (const binding of cell.variables) {
                scope[binding.name] = binding.value;
              }
            }
          }
          return scope;
        },

        // ---------------------------------------------------------------
        // Export / Import
        // ---------------------------------------------------------------
        exportAsJSON: () => {
          return JSON.stringify(get().worksheet, worksheetJsonReplacer, 2);
        },

        importFromJSON: (json) => {
          let parsed: unknown;
          try {
            parsed = JSON.parse(json, worksheetJsonReviver);
          } catch {
            return false;
          }
          const result = worksheetDocumentSchema.safeParse(parsed);
          if (!result.success) return false;
          const imported = result.data;
          const now = Date.now();
          set((draft) => {
            // An import is a new local draft: it never reuses the open
            // worksheet's database row, so autosave creates its own row.
            draft.worksheet = { ...imported, id: generateId(), updatedAt: now };
            draft.worksheetId = null;
            draft.version = 0;
            draft.visibility = 'PRIVATE';
            draft.isDirty = true;
          });
          return true;
        },

        applyPeerSnapshot: (snapshot) => {
          const result = worksheetDocumentSchema.safeParse(snapshot);
          if (!result.success) return false;
          const incoming = result.data;
          set((draft) => {
            const sameDocument =
              incoming.id === draft.worksheet.id ||
              (draft.worksheetId !== null && incoming.id === draft.worksheetId);
            draft.worksheet = incoming;
            if (!sameDocument) {
              draft.worksheetId = null;
              draft.version = 0;
              draft.visibility = 'PRIVATE';
              draft.isDirty = true;
            }
          });
          return true;
        },

        applyRemoteCells: (cells, meta) => {
          const applied: string[] = [];
          set((draft) => {
            const target = draft.worksheet.cells;
            for (const raw of cells) {
              const parsed = worksheetCellSchema.safeParse(raw);
              if (!parsed.success) continue;
              const incoming = parsed.data;
              const idx = target.findIndex((c) => c.id === incoming.id);
              if (idx === -1) {
                if (target.length >= MAX_WORKSHEET_CELLS) continue;
                target.push(incoming);
              } else if (incoming.updatedAt >= (target[idx]?.updatedAt ?? 0)) {
                target[idx] = incoming;
              } else {
                continue;
              }
              applied.push(incoming.id);
            }
            const remoteUpdatedAt = meta?.updatedAt ?? 0;
            if (typeof meta?.title === 'string' && remoteUpdatedAt >= draft.worksheet.updatedAt) {
              draft.worksheet.title = meta.title.slice(0, MAX_WORKSHEET_TITLE);
            }
            if (applied.length > 0 || remoteUpdatedAt > draft.worksheet.updatedAt) {
              draft.worksheet.updatedAt = Math.max(draft.worksheet.updatedAt, remoteUpdatedAt);
              draft.isDirty = true;
            }
          });
          return applied;
        },

        // ---------------------------------------------------------------
        // DB persistence
        // ---------------------------------------------------------------
        hydrate: (data) => {
          set((draft) => {
            const fork = data.fork === true;
            const decoded = JSON.parse(
              JSON.stringify(data.cells, worksheetJsonReplacer),
              worksheetJsonReviver,
            ) as WorksheetCell[];
            draft.worksheet = {
              // A fork is a brand-new local document — give it its own id so
              // it never aliases the source worksheet.
              id: fork ? generateId() : data.worksheetId,
              title: data.title,
              // A worksheet always holds at least one cell (the API allows an
              // empty list; the document schema does not).
              cells: decoded.length > 0 ? decoded : [makeCell('math')],
              createdAt: Date.now(),
              updatedAt: Date.now(),
            };
            // Forks detach from the source row: the next dirty autosave hits
            // saveWorksheet's create branch (worksheetId null) and produces a
            // new worksheet owned by the viewer.
            draft.worksheetId = fork ? null : data.worksheetId;
            draft.version = fork ? 0 : data.version;
            // A fork is a fresh private draft; otherwise mirror the server row.
            draft.visibility = fork ? 'PRIVATE' : (data.visibility ?? 'PRIVATE');
            draft.isDirty = false;
          });
        },

        setVisibility: (visibility) => {
          set((draft) => {
            draft.visibility = visibility;
          });
        },

        markClean: (version, worksheetId) => {
          set((draft) => {
            draft.version = version;
            draft.worksheetId = worksheetId;
            draft.isDirty = false;
          });
        },
      })),
      {
        name: 'worksheet-storage',
        // bigint variable bindings are not JSON-serialisable by default
        storage: createJSONStorage(() => localStorage, {
          replacer: worksheetJsonReplacer,
          reviver: worksheetJsonReviver,
        }),
        // Persist the whole worksheet document; `merge` validates it on every
        // rehydrate, after the reviver has restored bigint bindings.
        partialize: (store): PersistedWorksheet => ({
          worksheet: store.worksheet,
          worksheetId: store.worksheetId,
          version: store.version,
          visibility: store.visibility,
        }),
        version: WORKSHEET_STORAGE_VERSION,
        migrate: migratePersistedWorksheet,
        merge: mergePersistedWorksheet,
      },
    ),
    {
      name: 'worksheet-store',
      enabled: process.env.NODE_ENV === 'development',
    },
  ),
);

// ---------------------------------------------------------------------------
// Selector hooks for performance-optimised subscriptions
// ---------------------------------------------------------------------------

export const useWorksheet = () => useWorksheetStore((s) => s.worksheet);

export const useWorksheetCells = () => useWorksheetStore((s) => s.worksheet.cells);

export const useWorksheetTitle = () => useWorksheetStore((s) => s.worksheet.title);

export const useWorksheetCell = (id: string) =>
  useWorksheetStore((s) => s.worksheet.cells.find((c) => c.id === id));

export const useWorksheetActions = () =>
  useWorksheetStore(
    useShallow((s) => ({
      addCell: s.addCell,
      deleteCell: s.deleteCell,
      moveCellUp: s.moveCellUp,
      moveCellDown: s.moveCellDown,
      updateMathInput: s.updateMathInput,
      updateTextContent: s.updateTextContent,
      updatePlotExpressions: s.updatePlotExpressions,
      updatePlotViewport: s.updatePlotViewport,
      updateSimulation: s.updateSimulation,
      setMathResult: s.setMathResult,
      setMathError: s.setMathError,
      setMathPending: s.setMathPending,
      setPlotStatus: s.setPlotStatus,
      setTitle: s.setTitle,
      resetWorksheet: s.resetWorksheet,
      getVariablesUpTo: s.getVariablesUpTo,
      exportAsJSON: s.exportAsJSON,
      importFromJSON: s.importFromJSON,
      applyPeerSnapshot: s.applyPeerSnapshot,
      applyRemoteCells: s.applyRemoteCells,
      hydrate: s.hydrate,
      markClean: s.markClean,
      setVisibility: s.setVisibility,
    })),
  );

export const useWorksheetId = () => useWorksheetStore((s) => s.worksheetId);

export const useWorksheetVisibility = () => useWorksheetStore((s) => s.visibility);

export const useWorksheetVersion = () => useWorksheetStore((s) => s.version);

export const useWorksheetDirty = () => useWorksheetStore((s) => s.isDirty);

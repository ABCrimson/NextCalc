/**
 * Worksheet cell schema: the single shape of a worksheet's stored `content`.
 *
 * A worksheet's `content` (a jsonb column) is a bare JSON array of cells,
 * discriminated on `kind`. The web editor produces it, the GraphQL API
 * validates it on create and update, and the sample seed writes it. Every one
 * of them validates against the schemas in this module.
 *
 * `bigint` variable bindings and non-finite numbers (NaN, ±Infinity) do not
 * survive plain JSON, so the stored form tags them (see
 * {@link worksheetJsonReplacer}); a stored array is decoded with
 * {@link worksheetJsonReviver} before it is validated, which
 * {@link parseStoredWorksheetCells} does in one step.
 */

import { z } from 'zod';
import './zod-config';

/** Upper bound on cells per worksheet; rejects pathological documents. */
export const MAX_WORKSHEET_CELLS = 1_000;

/** Simulation kinds a worksheet `simulation` cell can mount. */
export const SIMULATION_KINDS = [
  'pde-heat',
  'pde-wave',
  'pde-laplace',
  'lorenz',
  'direction-field',
] as const;

const idSchema = z.string().min(1).max(128);
const timestampSchema = z.number().finite();

/** Evaluation state of a math or plot cell. */
const evalStatusSchema = z.enum(['idle', 'pending', 'success', 'error']);

/** A single variable binding produced by a math cell. */
export const variableBindingSchema = z.object({
  name: z.string().max(256),
  // A binding holds any evaluation result. `z.number()` accepts only finite
  // numbers, so NaN and ±Infinity are listed on their own.
  value: z.union([
    z.number(),
    z.nan(),
    z.literal([Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]),
    z.bigint(),
    z.string(),
  ]),
});

/** Fields shared by every cell kind. */
const baseCellShape = {
  id: idSchema,
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
};

/** Math computation cell. */
export const mathCellSchema = z.object({
  ...baseCellShape,
  kind: z.literal('math'),
  /** Raw expression the user typed. */
  input: z.string(),
  /** Stringified result. */
  result: z.string().nullable(),
  /** LaTeX representation of the expression. */
  latex: z.string().nullable(),
  /** Variable assignments produced by this cell (e.g. "x = 5"). */
  variables: z.array(variableBindingSchema).max(1_000),
  status: evalStatusSchema,
  errorMessage: z.string().nullable(),
});

/** Rich text / markdown cell. */
export const textCellSchema = z.object({
  ...baseCellShape,
  kind: z.literal('text'),
  /** Raw markdown content. */
  content: z.string(),
});

/** Inline 2D plot cell. */
export const plotCellSchema = z.object({
  ...baseCellShape,
  kind: z.literal('plot'),
  /** Comma-separated function expressions, e.g. "sin(x), cos(x)". */
  expressions: z.string(),
  xMin: z.number().finite(),
  xMax: z.number().finite(),
  yMin: z.number().finite(),
  yMax: z.number().finite(),
  status: evalStatusSchema,
  errorMessage: z.string().nullable(),
});

/**
 * GPU/CPU simulation cell (PDE heatmap, Lorenz attractor, direction field).
 *
 * Only plain presets and params (strings and numbers) are stored, never GPU
 * buffers, trajectories or runtime state.
 */
export const simulationCellSchema = z.object({
  ...baseCellShape,
  kind: z.literal('simulation'),
  /** Which simulation to mount. */
  sim: z.enum(SIMULATION_KINDS),
  /** Preset name within the sim kind (initial condition / equation preset). */
  preset: z.string().max(128),
  /** Slider-bound numeric parameters (α, σ, ρ, β, μ, …). */
  params: z.record(z.string().max(128), z.number().finite()),
});

/** One worksheet cell, discriminated on `kind`. */
export const worksheetCellSchema = z.discriminatedUnion('kind', [
  mathCellSchema,
  textCellSchema,
  plotCellSchema,
  simulationCellSchema,
]);

/** A worksheet's cell list (its decoded `content`), at most {@link MAX_WORKSHEET_CELLS} cells. */
export const worksheetCellsSchema = z.array(worksheetCellSchema).max(MAX_WORKSHEET_CELLS);

export type SimulationKind = (typeof SIMULATION_KINDS)[number];
export type VariableBinding = z.infer<typeof variableBindingSchema>;
export type MathCell = z.infer<typeof mathCellSchema>;
export type TextCell = z.infer<typeof textCellSchema>;
export type PlotCell = z.infer<typeof plotCellSchema>;
export type SimulationCell = z.infer<typeof simulationCellSchema>;
export type WorksheetCell = z.infer<typeof worksheetCellSchema>;

/** Tag used to encode a `bigint` inside JSON. */
const BIGINT_TAG = '$bigint';

/** Tag used to encode a non-finite number (NaN, ±Infinity) inside JSON. */
const NUMBER_TAG = '$number';

/**
 * `JSON.stringify` replacer that encodes `bigint` as `{ "$bigint": "<digits>" }`
 * and a non-finite number as `{ "$number": "NaN" | "Infinity" | "-Infinity" }`.
 */
export function worksheetJsonReplacer(_key: string, value: unknown): unknown {
  if (typeof value === 'bigint') return { [BIGINT_TAG]: value.toString() };
  if (typeof value === 'number' && !Number.isFinite(value)) {
    return { [NUMBER_TAG]: String(value) };
  }
  return value;
}

/** `JSON.parse` reviver that decodes the shape written by {@link worksheetJsonReplacer}. */
export function worksheetJsonReviver(_key: string, value: unknown): unknown {
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    if (Object.keys(value).length !== 1) return value;
    if (BIGINT_TAG in value) {
      const tagged = value[BIGINT_TAG];
      if (typeof tagged === 'string' && /^-?\d+$/.test(tagged)) return BigInt(tagged);
    }
    if (NUMBER_TAG in value) {
      const tagged = value[NUMBER_TAG];
      if (tagged === 'NaN' || tagged === 'Infinity' || tagged === '-Infinity') {
        return Number(tagged);
      }
    }
  }
  return value;
}

/**
 * Decodes and validates a worksheet's stored `content`.
 *
 * The value is re-encoded with {@link worksheetJsonReplacer} and decoded with
 * {@link worksheetJsonReviver}, so it may be the stored JSON form or an
 * already-decoded cell array. A binding `value` of `null` is a non-finite
 * number that plain JSON wrote as `null` before the replacer tagged it, so it
 * decodes to NaN. Returns the result of {@link worksheetCellsSchema}'s
 * `safeParse` on the decoded value.
 */
export function parseStoredWorksheetCells(content: unknown) {
  const text: string | undefined = JSON.stringify(content, worksheetJsonReplacer);
  const decoded: unknown =
    text === undefined
      ? undefined
      : JSON.parse(text, (key, value: unknown) =>
          key === 'value' && value === null ? Number.NaN : worksheetJsonReviver(key, value),
        );
  return worksheetCellsSchema.safeParse(decoded);
}

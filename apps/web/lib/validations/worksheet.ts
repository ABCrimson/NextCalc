/**
 * Worksheet document schemas.
 *
 * Single source of truth for validating worksheet cells that cross a trust
 * boundary: JSON files the user imports, snapshots and patches received from
 * collaboration peers, and persisted state read back from storage.
 *
 * Also provides the JSON replacer/reviver pair that round-trips `bigint`
 * variable bindings, which `JSON.stringify` otherwise rejects, and non-finite
 * numbers (NaN, ±Infinity), which it otherwise writes as `null`.
 */

import { z } from 'zod';
import { SIMULATION_KINDS } from '@/lib/simulation/registry';

/** Upper bound on cells per worksheet; rejects pathological imports. */
export const MAX_WORKSHEET_CELLS = 1_000;

const idSchema = z.string().min(1).max(128);
const timestampSchema = z.number().finite();
const evalStatusSchema = z.enum(['idle', 'pending', 'success', 'error']);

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

const baseCellShape = {
  id: idSchema,
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
};

export const mathCellSchema = z.object({
  ...baseCellShape,
  kind: z.literal('math'),
  input: z.string(),
  result: z.string().nullable(),
  latex: z.string().nullable(),
  variables: z.array(variableBindingSchema).max(1_000),
  status: evalStatusSchema,
  errorMessage: z.string().nullable(),
});

export const textCellSchema = z.object({
  ...baseCellShape,
  kind: z.literal('text'),
  content: z.string(),
});

export const plotCellSchema = z.object({
  ...baseCellShape,
  kind: z.literal('plot'),
  expressions: z.string(),
  xMin: z.number().finite(),
  xMax: z.number().finite(),
  yMin: z.number().finite(),
  yMax: z.number().finite(),
  status: evalStatusSchema,
  errorMessage: z.string().nullable(),
});

export const simulationCellSchema = z.object({
  ...baseCellShape,
  kind: z.literal('simulation'),
  sim: z.enum(SIMULATION_KINDS),
  preset: z.string().max(128),
  params: z.record(z.string().max(128), z.number().finite()),
});

export const worksheetCellSchema = z.discriminatedUnion('kind', [
  mathCellSchema,
  textCellSchema,
  plotCellSchema,
  simulationCellSchema,
]);

export const worksheetDocumentSchema = z.object({
  id: idSchema,
  title: z.string().max(500),
  cells: z.array(worksheetCellSchema).min(1).max(MAX_WORKSHEET_CELLS),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});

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
    const keys = Object.keys(value);
    if (keys.length !== 1) return value;
    const record = value as Record<string, unknown>;
    const tagged = record[BIGINT_TAG];
    if (typeof tagged === 'string' && /^-?\d+$/.test(tagged)) {
      return BigInt(tagged);
    }
    const number = record[NUMBER_TAG];
    if (number === 'NaN' || number === 'Infinity' || number === '-Infinity') {
      return Number(number);
    }
  }
  return value;
}

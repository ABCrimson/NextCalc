/**
 * Worksheet document schema.
 *
 * Validates a whole worksheet document that crosses a trust boundary: JSON
 * files the user imports, snapshots received from collaboration peers, and
 * persisted state read back from storage. The cell schema, the cell limit and
 * the JSON replacer/reviver pair live in `@nextcalc/contracts`, shared with
 * `@nextcalc/graphql` and the database seed.
 */

import { MAX_WORKSHEET_CELLS, worksheetCellSchema } from '@nextcalc/contracts';
import '@nextcalc/contracts/zod-config';
import { z } from 'zod';

export const worksheetDocumentSchema = z.object({
  id: z.string().min(1).max(128),
  title: z.string().max(500),
  cells: z.array(worksheetCellSchema).min(1).max(MAX_WORKSHEET_CELLS),
  createdAt: z.number().finite(),
  updatedAt: z.number().finite(),
});

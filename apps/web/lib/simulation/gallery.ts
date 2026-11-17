/**
 * GPU Lab gallery filtering.
 *
 * Extracted from app/[locale]/gpu-lab/page.tsx so the "only show worksheets
 * that actually contain a simulation cell" rule is a plain, unit-testable
 * function rather than logic inlined in the RSC page body.
 *
 * @module lib/simulation/gallery
 */

import {
  type SimulationCell,
  type SimulationKind,
  simulationCellSchema,
} from '@nextcalc/contracts';

/**
 * True when an unknown cell JSON blob is a valid simulation cell under the
 * shared worksheet cell schema (a known `sim` kind, finite params, ids and
 * timestamps). A simulation cell holds only strings and finite numbers, so its
 * stored JSON form needs no decoding.
 */
export function isSimulationCellData(cell: unknown): cell is SimulationCell {
  return simulationCellSchema.safeParse(cell).success;
}

/**
 * Unique simulation kinds present in a worksheet's content JSON (its cell
 * array). Malformed cells, and content that is not an array, contribute none.
 */
export function simKindsOf(content: unknown): SimulationKind[] {
  const cells: readonly unknown[] = Array.isArray(content) ? content : [];
  const kinds = new Set<SimulationKind>();
  for (const cell of cells) {
    if (isSimulationCellData(cell)) {
      kinds.add(cell.sim);
    }
  }
  return [...kinds];
}

/** A worksheet paired with the distinct simulation kinds it contains. */
export interface GalleryItem<T> {
  worksheet: T;
  simKinds: SimulationKind[];
}

/**
 * Only worksheets that contain at least one simulation cell belong in the
 * public GPU Lab gallery — text-only or plot-only worksheets are filtered out
 * even if they happen to be PUBLIC.
 */
export function filterGalleryWorksheets<T extends { content: unknown }>(
  worksheets: readonly T[],
): GalleryItem<T>[] {
  return worksheets
    .map((worksheet) => ({ worksheet, simKinds: simKindsOf(worksheet.content) }))
    .filter((item) => item.simKinds.length > 0);
}

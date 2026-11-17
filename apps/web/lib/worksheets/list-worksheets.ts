import { prisma, type Worksheet } from '@nextcalc/database';

/** One row of the "My Worksheets" list; dates are ISO strings, content is never loaded. */
export interface WorksheetListItem {
  id: string;
  title: string;
  description: string | null;
  visibility: Worksheet['visibility'];
  views: number;
  version: number;
  cellCount: number;
  createdAt: string;
  updatedAt: string;
}

interface CellCountRow {
  id: string;
  cellCount: bigint | number;
}

/**
 * Lists a user's live worksheets, newest edit first.
 *
 * The `content` JSON (the whole notebook) is not transferred: the cell count is
 * computed in the database with `jsonb_array_length`, and a non-array content
 * value counts as zero cells.
 */
export async function listWorksheets(
  userId: string,
  { take = 100 }: { take?: number } = {},
): Promise<WorksheetListItem[]> {
  const rows = await prisma.worksheet.findMany({
    where: { userId, deletedAt: null },
    select: {
      id: true,
      title: true,
      description: true,
      visibility: true,
      views: true,
      version: true,
      createdAt: true,
      updatedAt: true,
    },
    orderBy: { updatedAt: 'desc' },
    take,
  });

  if (rows.length === 0) {
    return [];
  }

  const counts = await prisma.$queryRaw<CellCountRow[]>`
    SELECT id,
           jsonb_array_length(
             CASE WHEN jsonb_typeof(content) = 'array' THEN content ELSE '[]'::jsonb END
           ) AS "cellCount"
    FROM worksheets
    WHERE id = ANY(${rows.map((row) => row.id)}::text[])
  `;
  const cellCounts = new Map(counts.map((row) => [row.id, Number(row.cellCount)]));

  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    description: row.description,
    visibility: row.visibility,
    views: row.views,
    version: row.version,
    cellCount: cellCounts.get(row.id) ?? 0,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }));
}

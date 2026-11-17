/**
 * CSV export functionality
 * Exports raw plot data as CSV
 * @module export/csv
 */

import type { ExportCSVOptions, Point2D, Point3D } from '../types/index';

/** RFC 4180 record terminator. */
const EOL = '\r\n';

/**
 * Formats a number for a CSV cell. A non-finite value (a sampler break marker)
 * becomes an empty cell. Without `precision` the shortest round-tripping decimal
 * is written; with it, the value is rounded to that many significant digits.
 */
function formatValue(v: number, precision: number | undefined): string {
  if (!Number.isFinite(v)) return '';
  if (precision === undefined) return String(v);
  const digits = Math.min(100, Math.max(1, Math.trunc(precision)));
  return String(Number(v.toPrecision(digits)));
}

/** Quotes a field containing the delimiter, a double quote, CR or LF (RFC 4180). */
function quoteField(field: string, delimiter: string): string {
  if (field.includes(delimiter) || /["\r\n]/.test(field)) {
    return `"${field.replaceAll('"', '""')}"`;
  }
  return field;
}

function joinRow(cells: readonly string[], delimiter: string): string {
  return cells.map((c) => quoteField(c, delimiter)).join(delimiter);
}

/**
 * Exports 2D points to CSV format (RFC 4180: CRLF line endings, quoted fields where needed).
 * Points with a non-finite coordinate yield an empty cell, so gaps keep their row position.
 * @param points Array of 2D points
 * @param options Export options; `precision` is the number of significant digits
 *   (1-100). Omit it for the shortest exact representation of each value.
 * @returns CSV string
 */
export function exportToCSV2D(points: Point2D[], options: ExportCSVOptions = {}): string {
  const { delimiter = ',', includeHeader = true, precision } = options;

  const rows: string[] = [];

  if (includeHeader) {
    rows.push(joinRow(['x', 'y'], delimiter));
  }

  for (const point of points) {
    rows.push(
      joinRow([formatValue(point.x, precision), formatValue(point.y, precision)], delimiter),
    );
  }

  return rows.length > 0 ? `${rows.join(EOL)}${EOL}` : '';
}

/**
 * Exports 3D points to CSV format (RFC 4180: CRLF line endings, quoted fields where needed).
 * Points with a non-finite coordinate yield an empty cell, so gaps keep their row position.
 * @param points Array of 3D points
 * @param options Export options; `precision` is the number of significant digits
 *   (1-100). Omit it for the shortest exact representation of each value.
 * @returns CSV string
 */
export function exportToCSV3D(points: Point3D[], options: ExportCSVOptions = {}): string {
  const { delimiter = ',', includeHeader = true, precision } = options;

  const rows: string[] = [];

  if (includeHeader) {
    rows.push(joinRow(['x', 'y', 'z'], delimiter));
  }

  for (const point of points) {
    rows.push(
      joinRow(
        [
          formatValue(point.x, precision),
          formatValue(point.y, precision),
          formatValue(point.z, precision),
        ],
        delimiter,
      ),
    );
  }

  return rows.length > 0 ? `${rows.join(EOL)}${EOL}` : '';
}

/**
 * Downloads 2D points as CSV file
 * @param points Array of 2D points
 * @param filename Output filename
 * @param options Export options
 */
export function downloadAsCSV2D(
  points: Point2D[],
  filename: string,
  options: ExportCSVOptions = {},
): void {
  const csv = exportToCSV2D(points, options);

  const blob = new Blob([csv], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  link.href = url;
  document.body.appendChild(link);
  link.click();
  link.remove();

  // Defer revocation to the next tick — revoking synchronously can race the
  // browser's own read of `link.href` when it kicks off the download.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/**
 * Downloads 3D points as CSV file
 * @param points Array of 3D points
 * @param filename Output filename
 * @param options Export options
 */
export function downloadAsCSV3D(
  points: Point3D[],
  filename: string,
  options: ExportCSVOptions = {},
): void {
  const csv = exportToCSV3D(points, options);

  const blob = new Blob([csv], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  link.href = url;
  document.body.appendChild(link);
  link.click();
  link.remove();

  // Defer revocation to the next tick — revoking synchronously can race the
  // browser's own read of `link.href` when it kicks off the download.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

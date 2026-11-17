/**
 * Node labels for the PageRank explorer, spreadsheet-column style: A..Z, AA..AZ, BA.. .
 */

/** The bijective base-26 label of a zero-based index: 0 → A, 25 → Z, 26 → AA, 701 → ZZ, 702 → AAA. */
export function spreadsheetLabel(index: number): string {
  if (!Number.isSafeInteger(index) || index < 0) {
    throw new RangeError(`label index must be a non-negative integer, got ${index}`);
  }
  let label = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    label = String.fromCharCode(65 + ((n - 1) % 26)) + label;
  }
  return label;
}

/** The first spreadsheet label that no existing node uses. */
export function nextFreeLabel(used: Iterable<string>): string {
  const taken = new Set(used);
  for (let i = 0; ; i++) {
    const label = spreadsheetLabel(i);
    if (!taken.has(label)) return label;
  }
}

/**
 * Stable React keys for a list of text lines that may repeat (a DFS proof
 * says "Backtrack to A." more than once): each line keys by its text plus the
 * number of earlier identical lines, so keys are unique without using the
 * array index.
 */
export function keyRepeatedLines(lines: readonly string[]): { key: string; text: string }[] {
  const seen = new Map<string, number>();
  return lines.map((text) => {
    const count = seen.get(text) ?? 0;
    seen.set(text, count + 1);
    return { key: `${text}#${count}`, text };
  });
}

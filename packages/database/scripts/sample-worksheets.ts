/**
 * Cell contents of the sample worksheets that seed-samples.ts writes.
 *
 * Side-effect free, so tests can import it without opening a database. Every
 * worksheet is a bare array of cells in the shared shape of `@nextcalc/contracts`
 * (`worksheetCellSchema`), the same shape the web editor stores, so a seeded
 * worksheet opens in the editor and saves back through the API unchanged.
 * Sample variables are bound by assignment cells (`a = 1`), one binding per
 * cell, the way the editor records them.
 */

import type { MathCell, TextCell, WorksheetCell } from '@nextcalc/contracts';

/** Fixed timestamp (2026-11-16T00:00:00Z) so re-seeding writes identical content. */
const SEEDED_AT = Date.UTC(2026, 10, 16);

function textCell(id: string, content: string): TextCell {
  return { id, kind: 'text', content, createdAt: SEEDED_AT, updatedAt: SEEDED_AT };
}

/** A math cell that evaluated `input` to `result` and bound `variables`. */
function mathCell(
  id: string,
  input: string,
  result: string,
  variables: MathCell['variables'] = [],
): MathCell {
  return {
    id,
    kind: 'math',
    input,
    result,
    latex: null,
    variables,
    status: 'success',
    errorMessage: null,
    createdAt: SEEDED_AT,
    updatedAt: SEEDED_AT,
  };
}

/** An assignment cell `name = rhs` that bound `name` to `value`. */
function assignmentCell(id: string, name: string, rhs: string, value: number): MathCell {
  return mathCell(id, `${name} = ${rhs}`, String(value), [{ name, value }]);
}

export const SAMPLE_WORKSHEET_CONTENTS = {
  quadratic: [
    textCell('cell-1', '# Quadratic Equations\n\nSolving ax² + bx + c = 0'),
    assignmentCell('cell-2', 'a', '1', 1),
    assignmentCell('cell-3', 'b', '-5', -5),
    assignmentCell('cell-4', 'c', '6', 6),
    mathCell('cell-5', '(-b + sqrt(b^2 - 4*a*c)) / (2*a)', '3'),
    mathCell('cell-6', '(-b - sqrt(b^2 - 4*a*c)) / (2*a)', '2'),
  ],
  trigonometric: [
    textCell('cell-1', '# Trigonometric Identities\n\n## Pythagorean Identity'),
    assignmentCell('cell-2', 'x', 'pi / 4', Math.PI / 4),
    mathCell('cell-3', 'sin(x)^2 + cos(x)^2', '1'),
  ],
  kinematic: [
    textCell('cell-1', '# Kinematic Equations\n\n## Distance with acceleration'),
    assignmentCell('cell-2', 'v0', '10', 10),
    assignmentCell('cell-3', 't', '5', 5),
    assignmentCell('cell-4', 'a', '9.8', 9.8),
    mathCell('cell-5', 'v0 * t + 0.5 * a * t^2', '172.5'),
  ],
} as const satisfies Record<string, readonly WorksheetCell[]>;

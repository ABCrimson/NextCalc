/**
 * Run with: pnpm exec tsx --test scripts/sample-worksheets.test.ts (from packages/database).
 * Pure data checks: nothing here opens a database.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  parseStoredWorksheetCells,
  type WorksheetCell,
  worksheetCellsSchema,
  worksheetJsonReplacer,
} from '@nextcalc/contracts';
import { SAMPLE_WORKSHEET_CONTENTS } from './sample-worksheets';

/** The variable bindings the assignment cells of a sample record, by name. */
function bindings(cells: readonly WorksheetCell[]): Map<string, number | bigint | string> {
  const scope = new Map<string, number | bigint | string>();
  for (const cell of cells) {
    if (cell.kind === 'math') for (const v of cell.variables) scope.set(v.name, v.value);
  }
  return scope;
}

function numberBinding(scope: Map<string, number | bigint | string>, name: string): number {
  const value = scope.get(name);
  assert.equal(typeof value, 'number', `binding ${name}`);
  return Number(value);
}

/** The recorded `result` of the math cell whose input is `input`. */
function resultOf(cells: readonly WorksheetCell[], input: string): number {
  const cell = cells.find((c) => c.kind === 'math' && c.input === input);
  assert.ok(cell?.kind === 'math' && cell.result !== null, `math cell ${input}`);
  return Number(cell.result);
}

describe('SAMPLE_WORKSHEET_CONTENTS', () => {
  for (const [name, cells] of Object.entries(SAMPLE_WORKSHEET_CONTENTS)) {
    it(`${name} passes the shared worksheet cell schema`, () => {
      assert.equal(worksheetCellsSchema.safeParse(cells).success, true);
    });

    it(`${name} passes in its stored JSON form, as the API and loadWorksheet read it`, () => {
      const stored: unknown = JSON.parse(JSON.stringify(cells, worksheetJsonReplacer));
      assert.ok(Array.isArray(stored));
      assert.equal(parseStoredWorksheetCells(stored).success, true);
    });

    it(`${name} has unique cell ids`, () => {
      assert.equal(new Set(cells.map((c) => c.id)).size, cells.length);
    });
  }

  it('records the roots of x² - 5x + 6 = (x - 2)(x - 3)', () => {
    const cells = SAMPLE_WORKSHEET_CONTENTS.quadratic;
    const scope = bindings(cells);
    const [a, b, c] = ['a', 'b', 'c'].map((n) => numberBinding(scope, n));
    assert.deepEqual([a, b, c], [1, -5, 6]);
    assert.equal(resultOf(cells, '(-b + sqrt(b^2 - 4*a*c)) / (2*a)'), 3);
    assert.equal(resultOf(cells, '(-b - sqrt(b^2 - 4*a*c)) / (2*a)'), 2);
  });

  it('records sin²x + cos²x = 1 at x = π/4', () => {
    const cells = SAMPLE_WORKSHEET_CONTENTS.trigonometric;
    const x = numberBinding(bindings(cells), 'x');
    assert.equal(x, Math.PI / 4);
    assert.ok(Math.abs(Math.sin(x) ** 2 + Math.cos(x) ** 2 - 1) < 1e-15);
    assert.equal(resultOf(cells, 'sin(x)^2 + cos(x)^2'), 1);
  });

  it('records s = v0·t + ½·a·t² = 172.5 for v0 = 10, t = 5, a = 9.8', () => {
    const cells = SAMPLE_WORKSHEET_CONTENTS.kinematic;
    const scope = bindings(cells);
    const s =
      numberBinding(scope, 'v0') * numberBinding(scope, 't') +
      0.5 * numberBinding(scope, 'a') * numberBinding(scope, 't') ** 2;
    assert.equal(s, 172.5);
    assert.equal(resultOf(cells, 'v0 * t + 0.5 * a * t^2'), 172.5);
  });
});

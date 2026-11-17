import { describe, expect, it } from 'vitest';
import { s1FixtureReceipts } from './fixtures/receipts';
import { verifyRoots } from './roots';

const BACKSLASH = String.fromCharCode(92);
const FORBIDDEN = [BACKSLASH, '{', '}'];

function strings(receipt: ReturnType<typeof s1FixtureReceipts>[number]['receipt']): string[] {
  const out: string[] = [receipt.claim, receipt.readAs];
  for (const check of receipt.checks) {
    for (const value of Object.values(check.params)) out.push(String(value));
    if (check.status === 'fail') {
      for (const value of Object.values(check.witness)) {
        if (typeof value === 'string') out.push(value);
      }
    }
  }
  for (const assumption of receipt.assumptions) {
    for (const value of Object.values(assumption.params)) out.push(String(value));
  }
  for (const root of receipt.certifiedRoots ?? []) {
    if (root.decimal !== null) out.push(root.decimal);
  }
  return out;
}

describe('P9: params and witness fields are plain values', () => {
  it('no param, witness, claim or decimal string holds a backslash or a brace', () => {
    for (const { call, receipt } of s1FixtureReceipts()) {
      for (const s of strings(receipt)) {
        expect({ name: call.name, s, bad: FORBIDDEN.some((c) => s.includes(c)) }).toEqual({
          name: call.name,
          s,
          bad: false,
        });
      }
    }
  });

  it('every param value is a string or a finite number', () => {
    for (const { receipt } of s1FixtureReceipts()) {
      for (const check of receipt.checks) {
        for (const value of Object.values(check.params)) {
          expect(
            typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value)),
          ).toBe(true);
        }
      }
    }
  });
});

describe('P9: a string constant carrying a quote and a backslash (Task 3 minor)', () => {
  // The equation text is: x + "a\"b\c" = 0 (a string constant holding a, a quote, b, a backslash, c).
  const BS = String.fromCharCode(92);
  const equation = `x + "a${BS}"b${BS}${BS}c" = 0`;
  const receipt = verifyRoots(
    equation,
    'x',
    { kind: 'set', roots: [{ value: 1 }], complete: false },
    { now: () => 0 },
  );

  it('keeps every check param and witness plain, and the verdict unverified', () => {
    expect(receipt.verdict).toBe('unverified');
    for (const check of receipt.checks) {
      for (const value of Object.values(check.params)) {
        expect(typeof value === 'number' || !String(value).includes(BS)).toBe(true);
      }
    }
  });

  it('shows the constant in readAs through JSON.stringify escapes, so readAs holds backslashes', () => {
    // Observed on 2026-11-17: format.ts prints a string constant with JSON.stringify, which adds a
    // backslash before the quote and before the backslash. readAs is the one receipt string that is
    // not plain for such an input; this pins that behaviour as a known gap, it does not bless it.
    expect(receipt.readAs).toBe(equation);
    expect(receipt.readAs.includes(BS)).toBe(true);
  });
});

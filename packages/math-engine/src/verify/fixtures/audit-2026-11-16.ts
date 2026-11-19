/**
 * Wrong outputs the 2026-11-16 audit reproduced, kept as data so they stay meaningful after the fix
 * wave repairs the producers (spec 6.1). S3 and S4 append rows.
 */
import type { CheckId, Operation } from '../types';

export interface MustRefute {
  readonly id: string; // the audit finding id
  readonly operation: Operation;
  readonly args: Readonly<Record<string, string | number>>;
  readonly claim: unknown; // the wrong output the audit reproduced, in the verifier's claim shape
  readonly decidingCheck: CheckId;
}

export const MUST_REFUTE: readonly MustRefute[] = [
  {
    id: 'me-core-01',
    operation: 'solve',
    args: { equation: 'x^3 - 3x^2 + 2x = 0', variable: 'x' },
    claim: { kind: 'allReals' },
    decidingCheck: 'roots.identicallyZero',
  },
  {
    id: 'me-core-01',
    operation: 'solve',
    args: { equation: 'sin(pi*x) = 0', variable: 'x' },
    claim: { kind: 'allReals' },
    decidingCheck: 'roots.allRealsProbe',
  },
  {
    id: 'me-core-02',
    operation: 'solve',
    args: { equation: 'ln(x) = 0', variable: 'x' },
    claim: { kind: 'set', roots: [{ value: Number.NaN }], complete: false },
    decidingCheck: 'roots.finite',
  },
  {
    id: 'workers-08',
    operation: 'solve',
    args: { equation: 'tan(x) = 0', variable: 'x' },
    claim: {
      kind: 'set',
      roots: [{ value: -Math.PI / 2 }, { value: Math.PI / 2 }],
      complete: false,
    },
    decidingCheck: 'roots.substitute',
  },
  {
    id: 'web-components-calculator-01',
    operation: 'evaluate',
    args: { expression: 'sin(30)', angleUnit: 'deg' },
    claim: -0.9880316240928618,
    decidingCheck: 'value.specialAngle',
  },
  {
    id: 'web-components-calculator-02',
    operation: 'evaluate',
    args: { expression: 'log(100)', angleUnit: 'rad' },
    claim: 2,
    decidingCheck: 'value.dualEvaluation',
  },
];

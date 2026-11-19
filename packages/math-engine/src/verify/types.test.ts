import { describe, expect, expectTypeOf, it } from 'vitest';
import {
  ASSUMPTION_IDS,
  CHECK_IDS,
  type CheckOutcome,
  DEFAULT_BUDGET_MS,
  DEFAULT_SAMPLES,
  MIN_CLEAN_SAMPLES,
  OBLIGATION_IDS,
  OPERATIONS,
  SKIP_REASONS,
  VERDICTS,
  WITNESS_KINDS,
  type Witness,
} from './types';

describe('verify/types (spec 3.4, S1 and S3 ids)', () => {
  it('lists exactly the S1 and S3 ids', () => {
    expect(VERDICTS).toEqual(['proved', 'checked', 'unverified', 'refuted']);
    expect(OPERATIONS).toEqual([
      'solve',
      'evaluate',
      'graph',
      'differentiate',
      'integrate',
      'integrateDefinite',
      'limit',
      'factor',
      'identity',
    ]);
    expect(OBLIGATION_IDS).toEqual([
      'roots.wellFormed',
      'roots.members',
      'roots.complete',
      'roots.identity',
      'value.equals',
      'graph.samples',
      'derivative.equals',
    ]);
    expect(CHECK_IDS).toEqual([
      'roots.finite',
      'roots.substitute',
      'roots.exactIsolation',
      'roots.signScan',
      'roots.sturmCount',
      'roots.allRealsProbe',
      'roots.identicallyZero',
      'value.exactRational',
      'value.specialAngle',
      'value.dualEvaluation',
      'graph.samples',
      'graph.relationSigns',
      'derivative.polynomialIdentity',
      'derivative.dualNumber',
    ]);
    expect(SKIP_REASONS).toEqual([
      'insufficient-samples',
      'domain-mismatch',
      'budget',
      'unsupported',
      'too-large',
      'inconclusive',
      'unstable',
    ]);
    expect(ASSUMPTION_IDS).toEqual([
      'angle.radians',
      'angle.degrees',
      'log.natural',
      'domain.real',
      'domain.window',
      'domain.common',
      'precision.float64',
      'constant.integration',
      'claim.some',
    ]);
    expect(WITNESS_KINDS).toEqual(['point', 'bracket', 'value', 'bound']);
  });

  it('pins the numeric defaults', () => {
    expect(MIN_CLEAN_SAMPLES).toBe(8);
    expect(DEFAULT_SAMPLES).toBe(24);
    expect(DEFAULT_BUDGET_MS).toBe(40);
  });

  it('keeps Witness kinds and WITNESS_KINDS in step, and makes a fail carry a witness (P1)', () => {
    expectTypeOf<Witness['kind']>().toEqualTypeOf<(typeof WITNESS_KINDS)[number]>();
    expectTypeOf<Extract<CheckOutcome, { status: 'fail' }>['witness']>().toEqualTypeOf<Witness>();
    expectTypeOf<Extract<CheckOutcome, { status: 'pass' }>>().not.toHaveProperty('witness');
  });
});

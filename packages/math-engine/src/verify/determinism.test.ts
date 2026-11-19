import { describe, expect, it } from 'vitest';
import { S1_FIXTURE_CALLS, S3_FIXTURE_CALLS } from './fixtures/receipts';
import { verifyRoots } from './roots';
import type { Receipt } from './types';

const stable = (r: Receipt): string => JSON.stringify({ ...r, elapsedMs: 0 });

describe('P6: two calls with the same arguments give the same receipt', () => {
  it.each(S1_FIXTURE_CALLS)('$name', (call) => {
    const a = verifyRoots(call.equation, call.variable, call.claim, { now: () => 0 });
    const b = verifyRoots(call.equation, call.variable, call.claim, { now: () => 0 });
    expect(stable(a)).toBe(stable(b));
    expect(a.seed).toBe(b.seed);
  });

  it('a caller seed changes only the seed and the probe points', () => {
    const a = verifyRoots('2x - 2x = 0', 'x', { kind: 'allReals' }, { now: () => 0, seed: 's1' });
    expect(a.seed).toBe('s1');
    expect(a.verdict).toBe('proved');
    const plain = verifyRoots('2x - 2x = 0', 'x', { kind: 'allReals' }, { now: () => 0 });
    expect(plain.seed).not.toBe('s1');
    expect(a.verdict).toBe(plain.verdict);
    const idsAndStatuses = (r: Receipt) => r.checks.map((c) => [c.checkId, c.status]);
    expect(idsAndStatuses(a)).toEqual(idsAndStatuses(plain));
  });
});

describe('P6: each S3 verifier gives the same receipt twice', () => {
  it.each(S3_FIXTURE_CALLS)('%s', (_name, run) => {
    expect(stable(run())).toBe(stable(run()));
  });
});

import { describe, expect, it } from 'vitest';
import { parse } from '../parser/parser';
import { createSeededRandom } from '../problems/templates/seeded-rng';
import { approxEqual, deriveSeed, isClean, probePoints, startBudget } from './probe';

describe('isClean (P3)', () => {
  it('accepts finite values up to 1e12 in magnitude', () => {
    expect(isClean(1e12)).toBe(true);
    expect(isClean(-5)).toBe(true);
    expect(isClean(1e12 + 1)).toBe(false);
    expect(isClean(Number.POSITIVE_INFINITY)).toBe(false);
    expect(isClean(Number.NaN)).toBe(false);
  });
});

describe('approxEqual (3.7)', () => {
  it('has no absolute floor of 1 (2.1 row 9)', () => {
    expect(approxEqual(Math.sin(1e-10), 0, 1e-9, 1e-10)).toBe(false);
    expect(approxEqual(1e-300, 0, 1e-9, 0)).toBe(false);
  });

  it('tolerates cancellation at the term scale', () => {
    expect(approxEqual(2.220446049250313e-16, 0, 1e-9, 2)).toBe(true);
    expect(approxEqual(1, 1 + 1e-10, 1e-9, 0)).toBe(true);
    expect(approxEqual(0, 0, 1e-9, 0)).toBe(true);
  });

  it('never matches NaN', () => {
    expect(approxEqual(Number.NaN, 0, 1e-9, 1)).toBe(false);
    expect(approxEqual(Number.NaN, Number.NaN, 1e-9, 1)).toBe(false);
  });
});

describe('probePoints (3.7 layout)', () => {
  const plan = { variables: ['y', 'x'], count: 24, window: [-5, 5] } as const;

  it('draws u once per variable in code-point order, window points first', () => {
    const rng = createSeededRandom('s#roots.allRealsProbe');
    const points = probePoints(plan, 's', 'roots.allRealsProbe');
    expect(points).toHaveLength(24);
    const x0 = -5 + rng() * 10;
    const y0 = -5 + rng() * 10;
    expect(points[0]).toEqual({ x: x0, y: y0 });
  });

  it('puts the last min(6, max(1, floor(n/4))) points on [0.1, 3]', () => {
    const points = probePoints(plan, 's', 'roots.allRealsProbe');
    for (const p of points.slice(18)) {
      for (const v of Object.values(p)) {
        expect(v).toBeGreaterThanOrEqual(0.1);
        expect(v).toBeLessThanOrEqual(3);
      }
    }
    const tails = (count: number) =>
      probePoints({ variables: ['x'], count, window: [100, 200] }, 's', 'roots.substitute').filter(
        (p) => (p['x'] ?? 0) < 100,
      ).length;
    expect(tails(1)).toBe(1);
    expect(tails(4)).toBe(1);
    expect(tails(24)).toBe(6);
    expect(tails(40)).toBe(6);
  });

  it('is deterministic per seed and independent per check id', () => {
    const a = probePoints(plan, 's', 'roots.allRealsProbe');
    expect(probePoints(plan, 's', 'roots.allRealsProbe')).toEqual(a);
    expect(probePoints(plan, 's', 'roots.signScan')).not.toEqual(a);
    expect(probePoints(plan, 't', 'roots.allRealsProbe')).not.toEqual(a);
  });
});

describe('deriveSeed and the budget clock', () => {
  it('joins operation, formatAst and claim with |', () => {
    expect(deriveSeed('solve', parse('x^2 - 2'), 'x = 1')).toBe('solve|x^2 - 2|x = 1');
  });

  it('is exhausted once now() - start >= budgetMs', () => {
    let t = 0;
    const clock = startBudget(25, () => {
      const v = t;
      t += 10;
      return v;
    });
    expect(clock.exhausted()).toBe(false); // reads 10
    expect(clock.exhausted()).toBe(false); // reads 20
    expect(clock.exhausted()).toBe(true); // reads 30
    expect(startBudget(0, () => 0).exhausted()).toBe(true);
  });
});

describe('hardening (fix round 1)', () => {
  it('never matches non-finite inputs', () => {
    expect(approxEqual(Number.POSITIVE_INFINITY, 1, 1e-9, 0)).toBe(false);
    expect(approxEqual(Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 1e-9, 0)).toBe(false);
    expect(approxEqual(0, 5, 1e-9, Number.POSITIVE_INFINITY)).toBe(false);
  });

  it('keeps a variable named __proto__ as an own data property', () => {
    const points = probePoints(
      { variables: ['__proto__'], count: 2, window: [0, 1] },
      's',
      'roots.substitute',
    );
    expect(points).toHaveLength(2);
    for (const p of points) {
      expect(Object.hasOwn(p, '__proto__')).toBe(true);
      expect(typeof Object.getOwnPropertyDescriptor(p, '__proto__')?.value).toBe('number');
    }
  });

  it('latches the budget once exhausted', () => {
    const reads = [100, 110, 101];
    let i = 0;
    const clock = startBudget(5, () => reads[i++] ?? 0);
    expect(clock.exhausted()).toBe(true); // reads 110
    expect(clock.exhausted()).toBe(true); // reads 101, still latched
  });

  it('clamps the point count to 4000 (spec 3.7)', () => {
    const points = probePoints(
      { variables: ['x'], count: 5000, window: [0, 1] },
      's',
      'roots.substitute',
    );
    expect(points).toHaveLength(4000);
  });
});

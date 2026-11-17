import { describe, expect, it } from 'vitest';
import { analyzePolarCurve, computeArea } from './PolarAnalysisPanel';

const SAMPLES = 1000;

describe('computeArea', () => {
  it('r = cos(3 theta) sweeps pi/4 (traced twice over [0, 2pi])', () => {
    expect(computeArea((t) => Math.cos(3 * t), SAMPLES)).toBeCloseTo(Math.PI / 4, 6);
  });

  it('r = cos(2 theta) sweeps pi/2', () => {
    expect(computeArea((t) => Math.cos(2 * t), SAMPLES)).toBeCloseTo(Math.PI / 2, 6);
  });

  it('cardioid r = 1 + cos(theta) encloses 3pi/2', () => {
    expect(computeArea((t) => 1 + Math.cos(t), SAMPLES)).toBeCloseTo((3 * Math.PI) / 2, 6);
  });

  it('circle r = 2 encloses 4pi', () => {
    expect(computeArea(() => 2, SAMPLES)).toBeCloseTo(4 * Math.PI, 6);
  });

  it('r = 0 encloses nothing', () => {
    expect(computeArea(() => 0, SAMPLES)).toBe(0);
  });
});

describe('analyzePolarCurve classification of canonical curves', () => {
  const cases: [string, (t: number) => number, string][] = [
    ['circle', () => 2, 'circle'],
    ['cardioid 1 + cos', (t) => 1 + Math.cos(t), 'cardioid'],
    ['cardioid 2 + 2cos', (t) => 2 + 2 * Math.cos(t), 'cardioid'],
    ['cardioid 1 + sin', (t) => 1 + Math.sin(t), 'cardioid'],
    ['3-petal rose', (t) => Math.cos(3 * t), 'rose'],
    ['sin 3t rose', (t) => Math.sin(3 * t), 'rose'],
    ['4-petal rose cos 2t', (t) => Math.cos(2 * t), 'rose'],
    ['4-petal rose sin 2t', (t) => Math.sin(2 * t), 'rose'],
    ['5-petal rose', (t) => Math.cos(5 * t), 'rose'],
    ['limacon with inner loop', (t) => 1 + 2 * Math.cos(t), 'limaconInnerLoop'],
    ['dimpled limacon', (t) => 1.5 + Math.cos(t), 'limaconDimpled'],
    ['convex limacon', (t) => 3 + 0.5 * Math.cos(t), 'limaconConvex'],
    ['spiral', (t) => t, 'spiral'],
  ];

  it.each(cases)('%s', (_name, fn, expected) => {
    expect(analyzePolarCurve(fn, '', SAMPLES).curveType).toBe(expected);
  });

  it.each([
    ['cos 3t', (t: number) => Math.cos(3 * t), 3],
    ['cos 2t', (t: number) => Math.cos(2 * t), 4],
    ['cos 5t', (t: number) => Math.cos(5 * t), 5],
  ])('rose %s reports its petal count beside the type code', (_name, fn, petals) => {
    const result = analyzePolarCurve(fn, '', SAMPLES);
    expect(result.curveType).toBe('rose');
    expect(result.petalCount).toBe(petals);
  });

  it.each([100, 500, 1000, 2000])('cardioid 1 + cos is a cardioid at %i samples', (samples) => {
    expect(analyzePolarCurve((t) => 1 + Math.cos(t), '', samples).curveType).toBe('cardioid');
  });
});

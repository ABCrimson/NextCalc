/**
 * FedAvg server aggregation: sample-count weighting and input validation.
 */

import { describe, expect, it } from 'vitest';
import { federatedAverage } from './federated';

describe('federatedAverage', () => {
  it('weights clients by sample count: [1,2]·1/4 + [3,4]·3/4 = [2.5, 3.5]', () => {
    const result = federatedAverage([
      { parameters: [1, 2], sampleCount: 1 },
      { parameters: [3, 4], sampleCount: 3 },
    ]);
    expect(result.parameters[0]).toBeCloseTo(2.5, 14);
    expect(result.parameters[1]).toBeCloseTo(3.5, 14);
    expect(result.totalSamples).toBe(4);
  });

  it('returns the single client model unchanged', () => {
    expect(federatedAverage([{ parameters: [0.5, -7], sampleCount: 10 }]).parameters).toEqual([
      0.5, -7,
    ]);
  });

  it('reduces to the plain mean for equal sample counts', () => {
    const result = federatedAverage([
      { parameters: [0, 6], sampleCount: 5 },
      { parameters: [3, 0], sampleCount: 5 },
      { parameters: [6, 3], sampleCount: 5 },
    ]);
    expect(result.parameters[0]).toBeCloseTo(3, 14);
    expect(result.parameters[1]).toBeCloseTo(3, 14);
  });

  it('rejects no clients, unequal parameter lengths and non-positive counts', () => {
    expect(() => federatedAverage([])).toThrow(RangeError);
    expect(() =>
      federatedAverage([
        { parameters: [1, 2], sampleCount: 1 },
        { parameters: [1], sampleCount: 1 },
      ]),
    ).toThrow(RangeError);
    expect(() => federatedAverage([{ parameters: [1], sampleCount: 0 }])).toThrow(RangeError);
    expect(() => federatedAverage([{ parameters: [1], sampleCount: -2 }])).toThrow(RangeError);
    expect(() => federatedAverage([{ parameters: [1], sampleCount: 1.5 }])).toThrow(RangeError);
  });
});

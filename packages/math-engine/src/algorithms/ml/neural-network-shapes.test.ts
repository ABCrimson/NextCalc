/**
 * Shape checks for the feedforward network's flat weight buffers: export/import
 * round-trips, and mismatched inputs or imported layers are rejected.
 */

import { describe, expect, it } from 'vitest';
import { NeuralNetwork } from './neural-network';

function net(): NeuralNetwork {
  return new NeuralNetwork([
    { size: 3, activation: 'relu' },
    { size: 2, activation: 'tanh' },
    { size: 1, activation: 'sigmoid' },
  ]);
}

describe('NeuralNetwork weight shapes', () => {
  it('exports weights[l][j][i] in layer-size shape and round-trips them', () => {
    const weights = {
      weights: [
        [
          [0.1, -0.2, 0.3],
          [0.4, 0.5, -0.6],
        ],
        [[0.7, -0.8]],
      ],
      biases: [[0.05, -0.05], [0.2]],
    };
    const a = net();
    a.importWeights(weights);
    expect(a.exportWeights()).toEqual(weights);

    // Closed form: h = tanh(W₁x + b₁), o = σ(W₂h + b₂)
    const x = [1, 2, -1];
    const h = [
      Math.tanh(0.1 * 1 - 0.2 * 2 + 0.3 * -1 + 0.05),
      Math.tanh(0.4 * 1 + 0.5 * 2 - 0.6 * -1 - 0.05),
    ];
    const z = 0.7 * (h[0] ?? Number.NaN) - 0.8 * (h[1] ?? Number.NaN) + 0.2;
    expect(a.predict(x)[0]).toBeCloseTo(1 / (1 + Math.exp(-z)), 14);
  });

  it('rejects an input whose length differs from the input layer', () => {
    expect(() => net().predict([1, 2])).toThrow(RangeError);
    expect(() => net().predict([1, 2, 3, 4])).toThrow(RangeError);
  });

  it('rejects imported weights whose shape differs from the layer sizes', () => {
    expect(() =>
      net().importWeights({
        weights: [[[0.1, 0.2]], [[0.3]]],
        biases: [[0], [0]],
      }),
    ).toThrow(RangeError);
    expect(() => net().importWeights({ weights: [], biases: [] })).toThrow(RangeError);
  });
});

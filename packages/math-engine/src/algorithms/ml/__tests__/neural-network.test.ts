/**
 * Tests for the feedforward neural network.
 *
 * The gradient check compares one plain gradient-descent step (learning rate 1, batch of one,
 * no shuffling, no regularization, so the weight change equals the gradient) against central
 * finite differences of the per-sample MSE loss L = ½ Σ (o − t)².
 */

import { describe, expect, it } from 'vitest';
import { type ActivationType, NeuralNetwork } from '../neural-network';

const INPUT = [0.7, -1.3] as const;
const TARGET = [0.2, 0.9] as const;

function sampleLoss(net: NeuralNetwork): number {
  const out = net.predict(INPUT);
  return out.reduce((acc, o, i) => acc + 0.5 * (o - (TARGET[i] ?? 0)) ** 2, 0);
}

/** Deterministic weights large enough to push sigmoid/tanh into their curved regions. */
function fixedWeights(): { weights: number[][][]; biases: number[][] } {
  return {
    weights: [
      [
        [1.4, -0.8],
        [-2.1, 0.5],
        [0.9, 1.7],
      ],
      [
        [1.2, -1.5, 0.6],
        [-0.7, 2.2, -1.1],
      ],
    ],
    biases: [
      [0.3, -0.4, 0.1],
      [-0.2, 0.5],
    ],
  };
}

function analyticGradient(hidden: ActivationType, output: ActivationType) {
  const net = new NeuralNetwork([
    { size: 2, activation: 'relu' },
    { size: 3, activation: hidden },
    { size: 2, activation: output },
  ]);
  const start = fixedWeights();
  net.importWeights(start);
  net.train([{ input: INPUT, target: TARGET }], {
    learningRate: 1,
    epochs: 1,
    batchSize: 1,
    lambda: 0,
    shuffle: false,
  });
  const after = net.exportWeights();
  return {
    weights: start.weights.map((layer, l) =>
      layer.map((neuron, j) => neuron.map((w, i) => w - (after.weights[l]?.[j]?.[i] ?? 0))),
    ),
    biases: start.biases.map((layer, l) => layer.map((b, j) => b - (after.biases[l]?.[j] ?? 0))),
  };
}

function numericGradient(hidden: ActivationType, output: ActivationType) {
  const net = new NeuralNetwork([
    { size: 2, activation: 'relu' },
    { size: 3, activation: hidden },
    { size: 2, activation: output },
  ]);
  const h = 1e-6;
  const base = fixedWeights();
  const lossAt = (mutate: (w: ReturnType<typeof fixedWeights>) => void): number => {
    const w = fixedWeights();
    mutate(w);
    net.importWeights(w);
    return sampleLoss(net);
  };
  return {
    weights: base.weights.map((layer, l) =>
      layer.map((neuron, j) =>
        neuron.map(
          (_, i) =>
            (lossAt((w) => {
              w.weights[l]![j]![i]! += h;
            }) -
              lossAt((w) => {
                w.weights[l]![j]![i]! -= h;
              })) /
            (2 * h),
        ),
      ),
    ),
    biases: base.biases.map((layer, l) =>
      layer.map(
        (_, j) =>
          (lossAt((w) => {
            w.biases[l]![j]! += h;
          }) -
            lossAt((w) => {
              w.biases[l]![j]! -= h;
            })) /
          (2 * h),
      ),
    ),
  };
}

describe('NeuralNetwork backpropagation', () => {
  const cases: ReadonlyArray<readonly [ActivationType, ActivationType]> = [
    ['sigmoid', 'sigmoid'],
    ['tanh', 'tanh'],
    ['tanh', 'sigmoid'],
    ['sigmoid', 'tanh'],
    ['leaky-relu', 'sigmoid'],
  ];

  it.each(cases)('matches finite differences with %s hidden and %s output', (hidden, output) => {
    const analytic = analyticGradient(hidden, output);
    const numeric = numericGradient(hidden, output);
    for (const [l, layer] of numeric.weights.entries()) {
      for (const [j, neuron] of layer.entries()) {
        for (const [i, g] of neuron.entries()) {
          expect(analytic.weights[l]?.[j]?.[i]).toBeCloseTo(g, 6);
        }
      }
    }
    for (const [l, layer] of numeric.biases.entries()) {
      for (const [j, g] of layer.entries()) {
        expect(analytic.biases[l]?.[j]).toBeCloseTo(g, 6);
      }
    }
  });

  it('uses σ′ = o(1 − o) at the output: a saturated sigmoid output has a tiny gradient', () => {
    // One sigmoid output neuron with z = −4: o = σ(−4) ≈ 0.01799, σ′(z) = o(1 − o) ≈ 0.017663.
    const net = new NeuralNetwork([
      { size: 1, activation: 'relu' },
      { size: 1, activation: 'sigmoid' },
    ]);
    net.importWeights({ weights: [[[0]]], biases: [[-4]] });
    net.train([{ input: [1], target: [1] }], {
      learningRate: 1,
      epochs: 1,
      batchSize: 1,
      shuffle: false,
    });
    const o = 1 / (1 + Math.exp(4));
    const expectedGrad = (o - 1) * o * (1 - o);
    expect(-4 - (net.exportWeights().biases[0]?.[0] ?? 0)).toBeCloseTo(expectedGrad, 10);
  });
});

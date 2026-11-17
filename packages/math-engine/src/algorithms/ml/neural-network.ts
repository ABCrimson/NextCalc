/**
 * Neural Network Implementation
 *
 * Feedforward neural network with backpropagation:
 * - Fully connected (dense) layers
 * - Multiple activation functions
 * - Mini-batch gradient descent
 * - L2 regularization
 *
 * @module algorithms/ml/neural-network
 */

/**
 * Matrix type (2D array)
 */
export type Matrix = ReadonlyArray<ReadonlyArray<number>>;

/**
 * Vector type (1D array)
 */
export type Vector = ReadonlyArray<number>;

/**
 * Activation function type
 */
export type ActivationType = 'sigmoid' | 'tanh' | 'relu' | 'leaky-relu' | 'softmax';

/**
 * Layer configuration
 */
export interface LayerConfig {
  /** Number of neurons in this layer */
  readonly size: number;
  /** Activation function */
  readonly activation: ActivationType;
}

/**
 * Training configuration
 */
export interface TrainingConfig {
  /** Learning rate */
  readonly learningRate: number;
  /** Number of training epochs */
  readonly epochs: number;
  /** Batch size for mini-batch gradient descent */
  readonly batchSize: number;
  /** L2 regularization parameter */
  readonly lambda?: number;
  /** Whether to shuffle training data */
  readonly shuffle?: boolean;
  /** Progress callback fired every `logInterval` epochs */
  readonly onProgress?: (epoch: number, loss: number) => void;
  /** How often to fire onProgress (default: 100 epochs) */
  readonly logInterval?: number;
}

/**
 * Training data point
 */
export interface TrainingData {
  /** Input features */
  readonly input: Vector;
  /** Target output */
  readonly target: Vector;
}

// ============================================================================
// ACTIVATION FUNCTIONS
// ============================================================================

/**
 * Sigmoid activation: σ(x) = 1 / (1 + e^(-x))
 */
function sigmoid(x: number): number {
  return 1 / (1 + Math.exp(-x));
}

/**
 * Sigmoid derivative written in terms of the output o = σ(z): σ'(z) = o(1 - o)
 */
function sigmoidDerivativeFromOutput(o: number): number {
  return o * (1 - o);
}

/**
 * Hyperbolic tangent: tanh(x)
 */
function tanh(x: number): number {
  return Math.tanh(x);
}

/**
 * Tanh derivative written in terms of the output o = tanh(z): tanh'(z) = 1 - o²
 */
function tanhDerivativeFromOutput(o: number): number {
  return 1 - o * o;
}

/**
 * ReLU activation: max(0, x)
 */
function relu(x: number): number {
  return Math.max(0, x);
}

/**
 * ReLU derivative written in terms of the output o = max(0, z): 1 if o > 0, else 0
 */
function reluDerivativeFromOutput(o: number): number {
  return o > 0 ? 1 : 0;
}

/**
 * Leaky ReLU: max(0.01x, x)
 */
function leakyRelu(x: number): number {
  return x > 0 ? x : 0.01 * x;
}

/**
 * Leaky ReLU derivative written in terms of the output (the output keeps the sign of z)
 */
function leakyReluDerivativeFromOutput(o: number): number {
  return o > 0 ? 1 : 0.01;
}

/**
 * Softmax activation (for output layer)
 */
function softmax(vec: Vector): Vector {
  const max = Math.max(...vec);
  const exps = vec.map((x) => Math.exp(x - max)); // Numerical stability
  const sum = exps.reduce((a, b) => a + b, 0);
  return exps.map((x) => x / sum);
}

/**
 * Gets activation function
 */
function getActivation(type: ActivationType): (x: number) => number {
  switch (type) {
    case 'sigmoid':
      return sigmoid;
    case 'tanh':
      return tanh;
    case 'relu':
      return relu;
    case 'leaky-relu':
      return leakyRelu;
    case 'softmax':
      throw new Error('Softmax is vector-based, use applyActivation');
  }
}

/**
 * Gets the activation derivative f'(z) as a function of the activation output o = f(z).
 * Backpropagation keeps only the post-activation values, so every derivative takes o.
 */
function getActivationDerivative(type: ActivationType): (output: number) => number {
  switch (type) {
    case 'sigmoid':
      return sigmoidDerivativeFromOutput;
    case 'tanh':
      return tanhDerivativeFromOutput;
    case 'relu':
      return reluDerivativeFromOutput;
    case 'leaky-relu':
      return leakyReluDerivativeFromOutput;
    case 'softmax':
      throw new Error('Softmax derivative computed differently');
  }
}

/**
 * Applies activation function to vector
 */
function applyActivation(vec: Vector, type: ActivationType): Vector {
  if (type === 'softmax') {
    return softmax(vec);
  }
  const activation = getActivation(type);
  return vec.map(activation);
}

// ============================================================================
// NEURAL NETWORK CLASS
// ============================================================================

/**
 * Feedforward Neural Network
 *
 * @example
 * const network = new NeuralNetwork([
 *   { size: 2, activation: 'relu' },    // Input layer
 *   { size: 4, activation: 'relu' },    // Hidden layer
 *   { size: 1, activation: 'sigmoid' }  // Output layer
 * ]);
 *
 * const data = [
 *   { input: [0, 0], target: [0] },
 *   { input: [0, 1], target: [1] },
 *   { input: [1, 0], target: [1] },
 *   { input: [1, 1], target: [0] }, // XOR
 * ];
 *
 * network.train(data, {
 *   learningRate: 0.1,
 *   epochs: 10000,
 *   batchSize: 4,
 * });
 *
 * console.log(network.predict([1, 1])); // Should be close to 0
 */
export class NeuralNetwork {
  /**
   * One entry per weight layer l (from layer l to layer l + 1). `weights` is row-major:
   * `weights[j * fanIn + i]` is the weight from neuron i of layer l to neuron j of layer l + 1,
   * and `biases[j]` is the bias of neuron j of layer l + 1. Loop indices stay below
   * `fanOut × fanIn` by construction, which is why typed-array reads carry `!`.
   */
  private readonly params: ReadonlyArray<DenseLayer>;

  constructor(layers: ReadonlyArray<LayerConfig>) {
    if (layers.length < 2) {
      throw new Error('NeuralNetwork: At least 2 layers required (input + output)');
    }

    this.params = layers.slice(1).map((next, l) => {
      const fanIn = layers[l]?.size ?? 0;
      const fanOut = next.size;
      return {
        fanIn,
        fanOut,
        activation: next.activation,
        hiddenActivation: layers[l]?.activation ?? next.activation,
        weights: initialWeights(fanIn, fanOut),
        biases: new Float64Array(fanOut),
      };
    });
  }

  /**
   * Forward propagation
   *
   * @param input - Input vector; its length must equal the input layer size
   * @returns Activations of every layer, the input first
   * @throws RangeError if the input length does not match the input layer
   */
  private forward(input: Vector): ReadonlyArray<Vector> {
    const inputSize = this.params[0]?.fanIn ?? 0;
    if (input.length !== inputSize) {
      throw new RangeError(
        `NeuralNetwork: input has length ${input.length}, expected ${inputSize}`,
      );
    }

    const activations: Vector[] = [input];
    let prev = input;

    for (const { fanIn, fanOut, activation, weights, biases } of this.params) {
      // Weighted sum: z = Wx + b
      const z = new Array<number>(fanOut);
      for (let j = 0; j < fanOut; j++) {
        const row = j * fanIn;
        let sum = biases[j]!;
        for (let i = 0; i < fanIn; i++) {
          sum += weights[row + i]! * prev[i]!;
        }
        z[j] = sum;
      }

      prev = applyActivation(z, activation);
      activations.push(prev);
    }

    return activations;
  }

  /**
   * Backward propagation for one sample. Adds this sample's gradients to the
   * accumulators, which have the shapes of the weight and bias buffers.
   *
   * @param activations - Forward pass activations
   * @param target - Target output
   * @param lambda - L2 regularization parameter
   * @param weightGradients - Per-layer weight gradient accumulators
   * @param biasGradients - Per-layer bias gradient accumulators
   */
  private backward(
    activations: ReadonlyArray<Vector>,
    target: Vector,
    lambda: number,
    weightGradients: ReadonlyArray<Float64Array>,
    biasGradients: ReadonlyArray<Float64Array>,
  ): void {
    const output = activations.at(-1) ?? [];
    const outputLayer = this.params.at(-1);

    if (!outputLayer) {
      throw new Error('backward: Output layer not found');
    }

    // For softmax + cross-entropy, delta is simply (output - target)
    // For other activations with MSE, delta is (output - target) * activation'
    let delta: number[];

    if (outputLayer.activation === 'softmax') {
      delta = output.map((o, i) => o - (target[i] ?? 0));
    } else {
      const activationDeriv = getActivationDerivative(outputLayer.activation);
      delta = output.map((o, i) => (o - (target[i] ?? 0)) * activationDeriv(o));
    }

    // Backpropagate through layers
    for (let l = this.params.length - 1; l >= 0; l--) {
      const layer = this.params[l];
      const prevActivation = activations[l];
      const weightGrad = weightGradients[l];
      const biasGrad = biasGradients[l];
      if (!layer || !prevActivation || !weightGrad || !biasGrad) continue;

      const { fanIn, fanOut, weights } = layer;

      // Gradients for this layer, with the L2 regularization term on the weights
      for (let j = 0; j < fanOut; j++) {
        const d = delta[j]!;
        const row = j * fanIn;
        for (let i = 0; i < fanIn; i++) {
          const grad = d * prevActivation[i]! + lambda * weights[row + i]!;
          weightGrad[row + i] = weightGrad[row + i]! + grad;
        }
        biasGrad[j] = biasGrad[j]! + d;
      }

      // Propagate error to the previous layer
      if (l > 0) {
        const activationDeriv = getActivationDerivative(layer.hiddenActivation);
        const nextDelta = new Array<number>(fanIn);

        for (let i = 0; i < fanIn; i++) {
          let error = 0;
          for (let j = 0; j < fanOut; j++) {
            error += delta[j]! * weights[j * fanIn + i]!;
          }
          nextDelta[i] = error * activationDeriv(prevActivation[i]!);
        }

        delta = nextDelta;
      }
    }
  }

  /**
   * Trains the network using mini-batch gradient descent
   *
   * @param data - Training data
   * @param config - Training configuration
   */
  train(data: ReadonlyArray<TrainingData>, config: TrainingConfig): void {
    const { learningRate, epochs, batchSize, lambda = 0, shuffle = true } = config;

    for (let epoch = 0; epoch < epochs; epoch++) {
      // Shuffle data
      let shuffledData: ReadonlyArray<TrainingData> = data;
      if (shuffle) {
        const arr = [...data];
        for (let j = arr.length - 1; j > 0; j--) {
          const k = Math.floor(Math.random() * (j + 1));
          [arr[j], arr[k]] = [arr[k]!, arr[j]!];
        }
        shuffledData = arr;
      }

      // Mini-batch training
      for (let i = 0; i < shuffledData.length; i += batchSize) {
        const batch = shuffledData.slice(i, i + batchSize);

        // Accumulate gradients over the batch
        const accWeightGrad = this.params.map(({ weights }) => new Float64Array(weights.length));
        const accBiasGrad = this.params.map(({ biases }) => new Float64Array(biases.length));

        for (const sample of batch) {
          const activations = this.forward(sample.input);
          this.backward(activations, sample.target, lambda, accWeightGrad, accBiasGrad);
        }

        // Update weights and biases
        const batchSizeActual = batch.length;
        for (const [l, { weights, biases }] of this.params.entries()) {
          const weightGrad = accWeightGrad[l]!;
          const biasGrad = accBiasGrad[l]!;

          for (let k = 0; k < weights.length; k++) {
            weights[k] = weights[k]! - (learningRate * weightGrad[k]!) / batchSizeActual;
          }
          for (let j = 0; j < biases.length; j++) {
            biases[j] = biases[j]! - (learningRate * biasGrad[j]!) / batchSizeActual;
          }
        }
      }

      // Optional: log progress via callback
      if (config.onProgress && epoch % (config.logInterval ?? 100) === 0) {
        const loss = this.computeLoss(data);
        config.onProgress(epoch, loss);
      }
    }
  }

  /**
   * Makes prediction on input
   *
   * @param input - Input vector; its length must equal the input layer size
   * @returns Output vector
   * @throws RangeError if the input length does not match the input layer
   */
  predict(input: Vector): Vector {
    return this.forward(input).at(-1) ?? [];
  }

  /**
   * Computes mean squared error loss
   *
   * @param data - Training data
   * @returns Average loss
   */
  private computeLoss(data: ReadonlyArray<TrainingData>): number {
    let totalLoss = 0;

    for (const sample of data) {
      const output = this.predict(sample.input);
      for (let i = 0; i < output.length; i++) {
        const error = (output[i] ?? 0) - (sample.target[i] ?? 0);
        totalLoss += error * error;
      }
    }

    return totalLoss / (2 * data.length);
  }

  /**
   * Exports network weights for serialization: `weights[l][j][i]` is the weight from
   * neuron i of layer l to neuron j of layer l + 1, `biases[l][j]` the bias of neuron j
   * of layer l + 1
   */
  exportWeights(): {
    readonly weights: number[][][];
    readonly biases: number[][];
  } {
    return {
      weights: this.params.map(({ fanIn, fanOut, weights }) =>
        Array.from({ length: fanOut }, (_, j) =>
          Array.from(weights.subarray(j * fanIn, (j + 1) * fanIn)),
        ),
      ),
      biases: this.params.map(({ biases }) => Array.from(biases)),
    };
  }

  /**
   * Imports network weights in the shape `exportWeights` produces
   *
   * @throws RangeError if a layer's shape does not match the network's layer sizes
   */
  importWeights(data: { readonly weights: number[][][]; readonly biases: number[][] }): void {
    if (data.weights.length !== this.params.length || data.biases.length !== this.params.length) {
      throw new RangeError(
        `NeuralNetwork.importWeights: expected ${this.params.length} weight and bias layers`,
      );
    }

    const weights: Float64Array[] = [];
    const biases: Float64Array[] = [];
    for (const [l, { fanIn, fanOut }] of this.params.entries()) {
      const layerWeights = data.weights[l] ?? [];
      const layerBiases = data.biases[l] ?? [];
      if (
        layerWeights.length !== fanOut ||
        layerBiases.length !== fanOut ||
        layerWeights.some((neuron) => neuron.length !== fanIn)
      ) {
        throw new RangeError(
          `NeuralNetwork.importWeights: layer ${l} must be ${fanOut} × ${fanIn} weights and ${fanOut} biases`,
        );
      }
      const flat = new Float64Array(fanOut * fanIn);
      for (const [j, neuron] of layerWeights.entries()) flat.set(neuron, j * fanIn);
      weights.push(flat);
      biases.push(Float64Array.from(layerBiases));
    }

    for (const [l, layer] of this.params.entries()) {
      layer.weights.set(weights[l]!);
      layer.biases.set(biases[l]!);
    }
  }
}

/**
 * Parameters of one dense layer (see `NeuralNetwork.params`)
 */
interface DenseLayer {
  readonly fanIn: number;
  readonly fanOut: number;
  /** Activation of this layer's output neurons */
  readonly activation: ActivationType;
  /** Activation of this layer's input neurons, used when backpropagating into them */
  readonly hiddenActivation: ActivationType;
  readonly weights: Float64Array;
  readonly biases: Float64Array;
}

/**
 * Initial weights for a fanIn → fanOut layer, row-major (neuron j's weights start at
 * j × fanIn), each drawn uniformly from [−s, s) with s = √(2 / (fanIn + fanOut))
 */
function initialWeights(fanIn: number, fanOut: number): Float64Array {
  const scale = Math.sqrt(2 / (fanIn + fanOut));
  const weights = new Float64Array(fanOut * fanIn);
  for (let k = 0; k < weights.length; k++) {
    weights[k] = (Math.random() * 2 - 1) * scale;
  }
  return weights;
}

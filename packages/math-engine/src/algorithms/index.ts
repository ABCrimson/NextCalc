/**
 * Algorithms Module
 *
 * Modern and classic algorithms:
 * - Machine Learning: transformers, meta-learning, gradient descent, neural networks,
 *   contrastive and distillation losses, federated averaging
 * - Optimization: Adam, AdamW, RAdam, Lion
 * - Cryptography: RSA, zero-knowledge proofs, differential privacy
 * - Quantum Computing: Grover's, Shor's algorithm
 * - Graph Algorithms: PageRank, Dijkstra
 * - Classic Algorithms: sorting
 */

// ============================================================================
// MACHINE LEARNING
// ============================================================================

// Contrastive and distillation losses
export { distillationLoss, ntXentLoss } from './ml/contrastive';
// Federated learning
export {
  type FederatedAverageResult,
  type FederatedClientUpdate,
  federatedAverage,
} from './ml/federated';
// Gradient Descent
export {
  batchGradientDescent,
  type GradientDescentOptions,
  type GradientDescentResult,
  linearRegressionGD,
  logisticRegressionGD,
  nesterovAcceleratedGradient,
  stochasticGradientDescent,
} from './ml/gradient-descent';
// Meta-Learning
export {
  cosineSimilarity,
  type LossFunction as MetaLossFunction,
  type MAMLConfig,
  type ModelFunction,
  maml,
  matchingNetworks,
  type Parameters,
  prototypicalNetworks,
  reptile,
  type Task,
} from './ml/meta-learning';
// Neural Networks
export {
  type ActivationType,
  type LayerConfig,
  type Matrix,
  NeuralNetwork,
  type TrainingConfig,
  type TrainingData,
  type Vector,
} from './ml/neural-network';
// Transformers
export * from './ml/transformers/index';

// Optimization (LossFunction is the gradient-descent loss type, re-exported by adam.ts)
export {
  type AdamOptions,
  type AdamResult,
  adam,
  adamW,
  type LossFunction,
  radam,
} from './optimization/adam';
export { type LionOptions, type LionResult, lion } from './optimization/lion';

// ============================================================================
// CRYPTOGRAPHY
// ============================================================================

// Differential Privacy
export {
  analyticGaussianSigma,
  exponentialMechanism,
  gaussianMechanism,
  laplaceMechanism,
  PrivacyBudget,
  privateCount,
  privateHistogram,
  privateMean,
  privateSum,
  type RandomSource,
  reportNoisyMax,
} from './crypto/differential-privacy';
// RSA
export {
  extendedGCD as rsaExtendedGCD,
  gcd as rsaGCD,
  generatePrime,
  generateRSAKeyPair,
  isProbablyPrime,
  modInverse as rsaModInverse,
  modPow as rsaModPow,
  type RSAKeyPair,
  rsaDecrypt,
  rsaDecryptString,
  rsaEncrypt,
  rsaEncryptString,
  rsaSign,
  rsaVerify,
} from './crypto/rsa';
// Zero-Knowledge Proofs
export {
  PedersenCommitment,
  RangeProof,
  SchnorrProof,
  ZKSnarkSimulation,
} from './crypto/zero-knowledge-proofs';

// ============================================================================
// QUANTUM COMPUTING
// ============================================================================

// Grover's Algorithm
export {
  Complex as QuantumComplex,
  type GroverResult,
  groverSearch,
  groverSearchCustom,
  type OracleFunction,
  QuantumState,
} from './quantum/grover';

// Shor's Algorithm
export {
  findPeriod,
  isPerfectPower,
  MAX_SHOR_N,
  QuantumPeriodFinding,
  type ShorResult,
  shorAlgorithm,
} from './quantum/shor';

// ============================================================================
// GRAPH ALGORITHMS
// ============================================================================

export * from './graph/index';

// PageRank
export {
  type AdjacencyList,
  type PageRankOptions,
  type PageRankResult,
  pageRank,
  personalizedPageRank,
  topicSensitivePageRank,
  topKPages,
} from './graph/pagerank';

// ============================================================================
// CLASSIC ALGORITHMS
// ============================================================================

export * from './classic/sorting';

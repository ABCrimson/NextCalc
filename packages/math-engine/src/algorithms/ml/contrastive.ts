/**
 * Contrastive and Distillation Losses
 *
 * - NT-Xent (normalized temperature-scaled cross entropy), the contrastive loss of SimCLR:
 *   Chen, Kornblith, Norouzi & Hinton, "A Simple Framework for Contrastive Learning of Visual
 *   Representations" (2020), https://arxiv.org/abs/2002.05709
 * - Knowledge distillation soft-target loss: Hinton, Vinyals & Dean, "Distilling the Knowledge in
 *   a Neural Network" (2015), https://arxiv.org/abs/1503.02531
 *
 * Both are computed in log space (log-sum-exp with the maximum subtracted), so large logits or
 * small temperatures do not overflow.
 */

/**
 * Cosine similarity of two equal-length vectors (callers check the lengths); 0 when either
 * vector has zero norm
 */
function cosineSimilarity(a: ReadonlyArray<number>, b: ReadonlyArray<number>): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (const [i, ai] of a.entries()) {
    const bi = b[i] ?? 0;
    dot += ai * bi;
    normA += ai * ai;
    normB += bi * bi;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

/**
 * log Σ exp(xᵢ), stable for large |xᵢ|; -Infinity for an empty input
 */
function logSumExp(values: ReadonlyArray<number>): number {
  let max = Number.NEGATIVE_INFINITY;
  for (const v of values) if (v > max) max = v;
  if (max === Number.NEGATIVE_INFINITY) return max;
  let sum = 0;
  for (const v of values) sum += Math.exp(v - max);
  return max + Math.log(sum);
}

/**
 * Log-softmax of logits divided by a temperature
 */
function logSoftmax(logits: ReadonlyArray<number>, temperature: number): number[] {
  const scaled = logits.map((z) => z / temperature);
  const lse = logSumExp(scaled);
  return scaled.map((z) => z - lse);
}

function assertTemperature(fn: string, temperature: number): void {
  if (!Number.isFinite(temperature) || temperature <= 0) {
    throw new RangeError(`${fn}: temperature must be a positive finite number, got ${temperature}`);
  }
}

/**
 * NT-Xent contrastive loss over a batch of N positive pairs (SimCLR)
 *
 * The 2N embeddings are `views1[0..N)` followed by `views2[0..N)`; `views1[i]` and `views2[i]`
 * are the two augmented views of example i. With s(u, v) the cosine similarity and τ the
 * temperature, the loss for anchor k with positive p(k) is
 *
 *   ℓ(k) = -log( exp(s(zₖ, z_p(k))/τ) / Σ_{j≠k} exp(s(zₖ, zⱼ)/τ) )
 *
 * and the result is the mean of ℓ over all 2N anchors.
 *
 * @param views1 - First view of each example (N × d)
 * @param views2 - Second view of each example (N × d)
 * @param temperature - Temperature τ > 0 (default: 0.5)
 * @throws RangeError if the batch is empty, the views differ in shape, or τ is not positive
 */
export function ntXentLoss(
  views1: ReadonlyArray<ReadonlyArray<number>>,
  views2: ReadonlyArray<ReadonlyArray<number>>,
  temperature = 0.5,
): number {
  assertTemperature('ntXentLoss', temperature);
  const n = views1.length;
  if (n === 0 || views2.length !== n) {
    throw new RangeError(
      `ntXentLoss: views must be non-empty batches of equal size (got ${n} and ${views2.length})`,
    );
  }
  const z = [...views1, ...views2];
  const dim = z[0]?.length ?? 0;
  if (dim === 0 || z.some((v) => v.length !== dim)) {
    throw new RangeError('ntXentLoss: every embedding must have the same non-zero dimension');
  }

  let total = 0;
  for (const [k, anchor] of z.entries()) {
    const positive = (k + n) % (2 * n);
    const logits: number[] = [];
    let positiveLogit = 0;
    for (const [j, other] of z.entries()) {
      if (j === k) continue;
      const logit = cosineSimilarity(anchor, other) / temperature;
      if (j === positive) positiveLogit = logit;
      logits.push(logit);
    }
    total += logSumExp(logits) - positiveLogit;
  }
  return total / (2 * n);
}

/**
 * Knowledge-distillation soft-target loss (Hinton et al. 2015)
 *
 *   L = T² · KL( softmax(teacher/T) ‖ softmax(student/T) )
 *     = T² · Σᵢ pᵢ (log pᵢ - log qᵢ),  p = teacher distribution, q = student distribution
 *
 * The T² factor keeps the gradient magnitude of the soft targets comparable across temperatures.
 *
 * @param teacherLogits - Teacher logits for one example
 * @param studentLogits - Student logits for the same example
 * @param temperature - Softmax temperature T > 0 (default: 1)
 * @throws RangeError if the logit vectors are empty or differ in length, or T is not positive
 */
export function distillationLoss(
  teacherLogits: ReadonlyArray<number>,
  studentLogits: ReadonlyArray<number>,
  temperature = 1,
): number {
  assertTemperature('distillationLoss', temperature);
  if (teacherLogits.length === 0 || teacherLogits.length !== studentLogits.length) {
    throw new RangeError(
      `distillationLoss: logits must be non-empty and of equal length (got ${teacherLogits.length} and ${studentLogits.length})`,
    );
  }
  const logP = logSoftmax(teacherLogits, temperature);
  const logQ = logSoftmax(studentLogits, temperature);
  let kl = 0;
  for (const [i, lp] of logP.entries()) {
    const p = Math.exp(lp);
    if (p === 0) continue; // 0 · log 0 = 0
    kl += p * (lp - (logQ[i] ?? 0));
  }
  return temperature * temperature * kl;
}

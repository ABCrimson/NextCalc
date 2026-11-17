/**
 * Federated Averaging (FedAvg)
 *
 * The server step of FedAvg: the new global model is the average of the client models weighted
 * by the number of training samples each client used,
 *
 *   θ = Σₖ (nₖ / n) · θₖ,  n = Σₖ nₖ
 *
 * Reference: McMahan et al., "Communication-Efficient Learning of Deep Networks from
 * Decentralized Data" (2017), https://arxiv.org/abs/1602.05629
 */

/**
 * One client's contribution to a federated round
 */
export interface FederatedClientUpdate {
  /** The client's locally trained parameters (flattened) */
  readonly parameters: ReadonlyArray<number>;
  /** Number of training samples the client used (positive safe integer) */
  readonly sampleCount: number;
}

/**
 * Result of a FedAvg aggregation
 */
export interface FederatedAverageResult {
  /** Sample-weighted average of the client parameters */
  readonly parameters: ReadonlyArray<number>;
  /** Total number of samples across all clients */
  readonly totalSamples: number;
}

/**
 * Aggregate client models with FedAvg
 *
 * @param clients - Client updates; all parameter vectors must have the same length
 * @throws RangeError if there are no clients, the parameter lengths differ, or a sample count is
 *   not a positive safe integer
 */
export function federatedAverage(
  clients: ReadonlyArray<FederatedClientUpdate>,
): FederatedAverageResult {
  const first = clients[0];
  if (first === undefined) {
    throw new RangeError('federatedAverage: at least one client is required');
  }
  const dim = first.parameters.length;
  let totalSamples = 0;
  for (const [k, client] of clients.entries()) {
    if (client.parameters.length !== dim) {
      throw new RangeError(
        `federatedAverage: client ${k} has ${client.parameters.length} parameters, expected ${dim}`,
      );
    }
    if (!Number.isSafeInteger(client.sampleCount) || client.sampleCount <= 0) {
      throw new RangeError(
        `federatedAverage: client ${k} sampleCount must be a positive integer, got ${client.sampleCount}`,
      );
    }
    totalSamples += client.sampleCount;
  }

  const parameters = new Array<number>(dim).fill(0);
  for (const client of clients) {
    const weight = client.sampleCount / totalSamples;
    for (const [i, value] of client.parameters.entries()) {
      parameters[i] = (parameters[i] ?? 0) + weight * value;
    }
  }

  return { parameters, totalSamples };
}

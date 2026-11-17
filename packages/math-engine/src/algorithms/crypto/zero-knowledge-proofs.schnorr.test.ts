/**
 * Schnorr proof hardening: a hashed Fiat–Shamir challenge bound to the statement,
 * CSPRNG nonces, canonical group elements and an explicit prime-order subgroup.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { PedersenCommitment, SchnorrProof } from './zero-knowledge-proofs';

/** Mersenne prime 2^127 - 1: a challenge collision by chance has probability ~2^-126. */
const P127 = 2n ** 127n - 1n;

afterEach(() => {
  vi.restoreAllMocks();
});

describe('SchnorrProof Fiat–Shamir challenge', () => {
  it('is not the commitment reduced mod p - 1', () => {
    const secret = 123456789n;
    const schnorr = new SchnorrProof(P127, 3n, SchnorrProof.computePublicKey(3n, secret, P127));
    const { commitment, response } = schnorr.nonInteractiveProof(secret);

    expect(schnorr.verifyNonInteractive(commitment, response)).toBe(true);
    // The old challenge t mod (p-1) depended on the commitment alone.
    expect(schnorr.verify(commitment, commitment % (P127 - 1n), response)).toBe(false);
  });
});

describe('SchnorrProof randomness', () => {
  it('never calls Math.random', () => {
    const spy = vi.spyOn(Math, 'random');
    const schnorr = new SchnorrProof(23n, 5n, 17n);
    schnorr.generateCommitment(7n);
    schnorr.interactiveProof(7n);
    new PedersenCommitment(23n, 5n, 11n).commit(3n);
    expect(spy).not.toHaveBeenCalled();
  });

  it('draws nonces in [1, q) for a prime-order subgroup', () => {
    // 4 = 2² generates the order-11 subgroup of Z_23^*.
    const schnorr = new SchnorrProof(23n, 4n, SchnorrProof.computePublicKey(4n, 6n, 23n), 11n);
    for (let i = 0; i < 200; i++) {
      const { randomness } = schnorr.generateCommitment(6n);
      expect(randomness >= 1n && randomness < 11n).toBe(true);
    }
  });
});

describe('SchnorrProof group checks', () => {
  it('rejects a non-canonical commitment (t + p)', () => {
    const schnorr = new SchnorrProof(23n, 5n, SchnorrProof.computePublicKey(5n, 7n, 23n));
    const { commitment, randomness } = schnorr.generateCommitment(7n);
    const response = schnorr.generateResponse(7n, randomness, 3n);
    expect(schnorr.verify(commitment, 3n, response)).toBe(true);
    expect(schnorr.verify(commitment + 23n, 3n, response)).toBe(false);
  });

  it('with an explicit subgroup order, proves and verifies with responses mod q', () => {
    const y = SchnorrProof.computePublicKey(4n, 6n, 23n);
    const schnorr = new SchnorrProof(23n, 4n, y, 11n);
    for (let i = 0; i < 20; i++) {
      const result = schnorr.interactiveProof(6n);
      expect(result.success).toBe(true);
      expect(result.transcript.response < 11n).toBe(true);
      const ni = schnorr.nonInteractiveProof(6n);
      expect(schnorr.verifyNonInteractive(ni.commitment, ni.response)).toBe(true);
    }
  });

  it('rejects a public key outside the order-q subgroup', () => {
    // 5 generates all of Z_23^* (order 22), so 5 is not in the order-11 subgroup.
    expect(() => new SchnorrProof(23n, 4n, 5n, 11n)).toThrow(RangeError);
  });

  it('rejects a generator whose order is not q', () => {
    expect(() => new SchnorrProof(23n, 5n, 4n, 11n)).toThrow(RangeError);
  });

  it('rejects a q that does not divide p - 1', () => {
    expect(() => new SchnorrProof(23n, 4n, 4n, 13n)).toThrow(RangeError);
  });
});

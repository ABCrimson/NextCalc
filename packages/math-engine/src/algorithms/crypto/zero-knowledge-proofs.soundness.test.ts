/**
 * Soundness and hiding tests for the range proof and the polynomial proof.
 *
 * A forged or mismatched proof must be rejected, and a proof must not publish
 * the secret or a value derived from it.
 */

import { describe, expect, it } from 'vitest';
import { RangeProof, sha256, ZKSnarkSimulation } from './zero-knowledge-proofs';

const toHex = (bytes: Uint8Array): string =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

describe('sha256', () => {
  it('matches the FIPS 180-4 test vectors', () => {
    const enc = new TextEncoder();
    expect(toHex(sha256(enc.encode('')))).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    );
    expect(toHex(sha256(enc.encode('abc')))).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    expect(
      toHex(sha256(enc.encode('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq'))),
    ).toBe('248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1');
  });
});

describe('RangeProof soundness', () => {
  const rangeProof = new RangeProof();

  it('verifies an honest proof', () => {
    const { commitment, proof } = rangeProof.prove(25, 8);
    expect(rangeProof.verify(commitment, proof, 8)).toBe(true);
  });

  it('does not publish the value: commitment divided by a proof element is not the value', () => {
    const { commitment, proof } = rangeProof.prove(25, 8);
    for (const element of proof) {
      expect(Number(commitment) / Number(element)).not.toBe(25);
    }
  });

  it('rejects a proof of the right length that does not match the commitment', () => {
    const { proof } = rangeProof.prove(25, 8);
    const { commitment: other } = rangeProof.prove(26, 8);
    expect(rangeProof.verify(other, proof, 8)).toBe(false);
  });

  it('rejects an all-zero forgery of the right length', () => {
    const { commitment, proof } = rangeProof.prove(25, 8);
    const forged = proof.map(() => 0) as unknown as typeof proof;
    expect(rangeProof.verify(commitment, forged, 8)).toBe(false);
  });

  it('rejects a value above the range by dropping its high bit proof', () => {
    // 300 needs 9 bits; the first 8 bit proofs do not recombine to its commitment.
    const { commitment, proof } = rangeProof.prove(300, 9);
    expect(rangeProof.verify(commitment, proof.slice(0, 8), 8)).toBe(false);
  });

  it('rejects a tampered bit proof', () => {
    const { commitment, proof } = rangeProof.prove(25, 8);
    const [first, ...rest] = proof;
    if (first === undefined) throw new Error('empty proof');
    const tampered = [{ ...first, z0: first.z0 + 1n }, ...rest];
    expect(rangeProof.verify(commitment, tampered, 8)).toBe(false);
  });

  it('hides the value: two proofs of the same value have different commitments', () => {
    const a = rangeProof.prove(25, 8);
    const b = rangeProof.prove(25, 8);
    expect(a.commitment).not.toBe(b.commitment);
  });
});

describe('ZKSnarkSimulation soundness', () => {
  const snark = new ZKSnarkSimulation();

  it('verifies the true witness x = 3 for x^3 + x + 5 = 35', () => {
    const { proof, publicOutput } = snark.provePolynomialSolution(3);
    expect(publicOutput).toBe(35);
    expect(snark.verifyPolynomialSolution(proof, 35)).toBe(true);
  });

  it('rejects a proof made with a wrong witness against the statement 35', () => {
    const { proof } = snark.provePolynomialSolution(2);
    expect(snark.verifyPolynomialSolution(proof, 35)).toBe(false);
  });

  it('does not publish x^2', () => {
    const { proof } = snark.provePolynomialSolution(3);
    expect(Number(proof.evaluation)).not.toBe(9);
  });

  it('rejects a tampered response', () => {
    const { proof } = snark.provePolynomialSolution(3);
    const tampered = { ...proof, responses: { ...proof.responses, x: proof.responses.x + 1n } };
    expect(snark.verifyPolynomialSolution(tampered, 35)).toBe(false);
  });

  it('rejects a proof whose cube commitment is swapped for another proof', () => {
    const a = snark.provePolynomialSolution(3).proof;
    const b = snark.provePolynomialSolution(3).proof;
    expect(snark.verifyPolynomialSolution({ ...a, cubeCommitment: b.cubeCommitment }, 35)).toBe(
      false,
    );
  });
});

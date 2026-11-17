/**
 * Zero-Knowledge Proofs (educational)
 *
 * Demonstrates proving knowledge without revealing the secret:
 * - Schnorr protocol (discrete-log proof of knowledge, caller-chosen group with an
 *   optional prime-order subgroup q; Fiat–Shamir challenge = SHA-256 of (p, g, y, q, t))
 * - Pedersen commitments (caller-chosen group)
 * - Bit-decomposition range proof: Pedersen bit commitments, each with a
 *   Cramer–Damgård–Schoenmakers OR-proof that the bit is 0 or 1
 * - Polynomial-relation proof: a sigma protocol over Pedersen commitments that
 *   the prover knows x with x^3 + x + 5 = y (mod q)
 *
 * The range and polynomial proofs run in a fixed 256-bit safe-prime group and
 * are made non-interactive with the Fiat–Shamir transform over SHA-256. They
 * are sound and honest-verifier zero-knowledge in the random-oracle model, but
 * the group is far too small for real security: this is an educational module,
 * not a production cryptography library.
 */

import { modPowBig } from '../../number-theory/modular';
import { randomBigIntBelow } from './bigint';

// ============================================================================
// Fixed group for the range and polynomial proofs
// ============================================================================

/** Safe prime P = 2Q + 1 (256 bits), generated with Node's `generatePrimeSync({ safe: true })`. */
const P = 0xdcb5a2841e88eecb704dabefafa0fde80cefa646415ca32ffd99c81a5fcaecb3n;
/** Prime order of the quadratic-residue subgroup. */
const Q = (P - 1n) / 2n;
/** Generator of the order-Q subgroup (4 = 2², a quadratic residue). */
const G = 4n;
/**
 * Second generator with no known discrete log to base G: the square mod P of
 * SHA-256("NextCalc Pedersen generator h") read as a big-endian integer.
 */
const H = 0x614116657daf738d9b67a8feacada421ffd397d97985073666c3527611b4761n;

/** Largest bit length a range proof accepts; 2^64 is far below Q, so bit sums never wrap. */
const MAX_RANGE_BITS = 64;

function mod(a: bigint, m: bigint): bigint {
  return ((a % m) + m) % m;
}

/** True when `x` is an element of the order-Q subgroup of Z_P^*. */
function inSubgroup(x: unknown): x is bigint {
  return typeof x === 'bigint' && x > 0n && x < P && modPowBig(x, Q, P) === 1n;
}

function isScalar(x: unknown): x is bigint {
  return typeof x === 'bigint' && x >= 0n && x < Q;
}

/** Uniform scalar in [0, Q). */
function randomScalar(): bigint {
  return randomBigIntBelow(Q);
}

/** Pedersen commitment G^v · H^r mod P in the fixed group. */
function commitFixed(value: bigint, randomness: bigint): bigint {
  return (modPowBig(G, value, P) * modPowBig(H, randomness, P)) % P;
}

// SHA-256 (FIPS 180-4) ---------------------------------------------------------

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

/**
 * SHA-256 of `message` (FIPS 180-4). Synchronous so that proofs can be built
 * and checked inside render code; WebCrypto's digest is async only.
 */
export function sha256(message: Uint8Array): Uint8Array {
  const bitLength = message.length * 8;
  const padded = new Uint8Array(Math.ceil((message.length + 9) / 64) * 64);
  padded.set(message);
  padded[message.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, Math.floor(bitLength / 0x100000000));
  view.setUint32(padded.length - 4, bitLength >>> 0);

  const state = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));

  for (let offset = 0; offset < padded.length; offset += 64) {
    for (let t = 0; t < 16; t++) w[t] = view.getUint32(offset + t * 4);
    for (let t = 16; t < 64; t++) {
      const w15 = w[t - 15]!;
      const w2 = w[t - 2]!;
      const s0 = rotr(w15, 7) ^ rotr(w15, 18) ^ (w15 >>> 3);
      const s1 = rotr(w2, 17) ^ rotr(w2, 19) ^ (w2 >>> 10);
      w[t] = (w[t - 16]! + s0 + w[t - 7]! + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = state as unknown as [
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
    ];
    for (let t = 0; t < 64; t++) {
      const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + s1 + ch + SHA256_K[t]! + w[t]!) >>> 0;
      const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (s0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + t1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) >>> 0;
    }
    state[0] = (state[0]! + a) >>> 0;
    state[1] = (state[1]! + b) >>> 0;
    state[2] = (state[2]! + c) >>> 0;
    state[3] = (state[3]! + d) >>> 0;
    state[4] = (state[4]! + e) >>> 0;
    state[5] = (state[5]! + f) >>> 0;
    state[6] = (state[6]! + g) >>> 0;
    state[7] = (state[7]! + h) >>> 0;
  }

  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  for (let i = 0; i < 8; i++) outView.setUint32(i * 4, state[i]!);
  return out;
}

/** SHA-256 over a domain tag and the transcript, read as a 256-bit big-endian integer. */
function transcriptHash(domain: string, transcript: ReadonlyArray<bigint | number>): bigint {
  const text = [domain, ...transcript.map((v) => v.toString(16))].join('|');
  let x = 0n;
  for (const byte of sha256(new TextEncoder().encode(text))) x = (x << 8n) | BigInt(byte);
  return x;
}

/** Fiat–Shamir challenge: SHA-256 over a domain tag and the transcript, reduced mod Q. */
function challenge(domain: string, ...transcript: ReadonlyArray<bigint | number>): bigint {
  return transcriptHash(domain, transcript) % Q;
}

/**
 * Schnorr Zero-Knowledge Proof
 *
 * Proves knowledge of x with y = g^x mod p without revealing x.
 *
 * Exponents live modulo `q`: the prime order of the subgroup generated by g when
 * the caller passes it (the constructor checks q | p - 1, g^q = 1 with g != 1, and
 * y^q = 1), and p - 1, the order of Z_p^*, otherwise. Special soundness (extracting
 * x from two accepting transcripts) needs a prime q; without one the class still
 * computes correctly but only demonstrates the protocol. Nonces and interactive
 * challenges come from the platform CSPRNG; the non-interactive challenge is
 * SHA-256 over (p, g, y, q, t) reduced mod q (Fiat–Shamir).
 *
 * Reference: "Efficient Identification and Signatures for Smart Cards" - Schnorr, 1989
 */
export class SchnorrProof {
  /** Prime modulus */
  private readonly p: bigint;
  /** Generator */
  private readonly g: bigint;
  /** Public value g^x mod p */
  private readonly y: bigint;
  /** Exponent modulus: the subgroup order when given, otherwise p - 1. */
  private readonly q: bigint;

  /**
   * @param p - Prime modulus
   * @param g - Generator
   * @param y - Public value g^x mod p
   * @param q - Prime order of the subgroup generated by g (optional)
   */
  constructor(p: bigint, g: bigint, y: bigint, q?: bigint) {
    this.p = p;
    this.g = g;
    this.y = y;
    if (q === undefined) {
      this.q = p - 1n;
      return;
    }
    if (q <= 1n || (p - 1n) % q !== 0n) {
      throw new RangeError(`q = ${q} must be a divisor of p - 1 greater than 1`);
    }
    if (mod(g, p) === 1n || modPowBig(g, q, p) !== 1n) {
      throw new RangeError(`g = ${g} does not generate the order-${q} subgroup of Z_${p}^*`);
    }
    if (y <= 0n || y >= p || modPowBig(y, q, p) !== 1n) {
      throw new RangeError(`y = ${y} is not in the order-${q} subgroup of Z_${p}^*`);
    }
    this.q = q;
  }

  /**
   * Compute public key from secret (helper for setting up proofs)
   */
  static computePublicKey(g: bigint, secret: bigint, p: bigint): bigint {
    return modPowBig(g, secret, p);
  }

  /**
   * Prover generates commitment t = g^r mod p with a nonce r uniform in [1, q)
   */
  generateCommitment(_secret: bigint): {
    commitment: bigint;
    randomness: bigint;
  } {
    const r = randomBigIntBelow(this.q - 1n) + 1n;
    return { commitment: modPowBig(this.g, r, this.p), randomness: r };
  }

  /**
   * Prover generates response s = r + c·x mod q
   */
  generateResponse(secret: bigint, randomness: bigint, challenge: bigint): bigint {
    return mod(randomness + challenge * secret, this.q);
  }

  /**
   * Verifier checks g^s = t · y^c mod p for a canonical commitment 0 < t < p
   * (inside the subgroup when q was given) and a reduced response 0 <= s < q
   */
  verify(commitment: bigint, challenge: bigint, response: bigint): boolean {
    if (commitment <= 0n || commitment >= this.p) return false;
    if (this.q !== this.p - 1n && modPowBig(commitment, this.q, this.p) !== 1n) return false;
    if (challenge < 0n || response < 0n || response >= this.q) return false;
    const lhs = modPowBig(this.g, response, this.p);
    const rhs = (commitment * modPowBig(this.y, challenge, this.p)) % this.p;
    return lhs === rhs;
  }

  /**
   * Complete interactive protocol with a verifier challenge uniform in [1, q)
   */
  interactiveProof(secret: bigint): {
    success: boolean;
    transcript: {
      commitment: bigint;
      challenge: bigint;
      response: bigint;
    };
  } {
    const { commitment, randomness } = this.generateCommitment(secret);
    const challenge = randomBigIntBelow(this.q - 1n) + 1n;
    const response = this.generateResponse(secret, randomness, challenge);
    const success = this.verify(commitment, challenge, response);
    return {
      success,
      transcript: { commitment, challenge, response },
    };
  }

  /**
   * Non-interactive proof (Fiat–Shamir transform)
   */
  nonInteractiveProof(secret: bigint): {
    commitment: bigint;
    response: bigint;
  } {
    const { commitment, randomness } = this.generateCommitment(secret);
    const response = this.generateResponse(secret, randomness, this.hashToChallenge(commitment));
    return { commitment, response };
  }

  /**
   * Verify non-interactive proof
   */
  verifyNonInteractive(commitment: bigint, response: bigint): boolean {
    return this.verify(commitment, this.hashToChallenge(commitment), response);
  }

  /** SHA-256 over the whole statement and the commitment, reduced mod q. */
  private hashToChallenge(commitment: bigint): bigint {
    return transcriptHash('schnorr', [this.p, this.g, this.y, this.q, commitment]) % this.q;
  }
}

/** Proof that the prover knows x with x^3 + x + 5 = y (mod Q), produced by {@link ZKSnarkSimulation}. */
export interface PolynomialProof {
  /** Pedersen commitment to x. */
  readonly commitment: bigint;
  /** Pedersen commitment to x^2 (hides x^2). */
  readonly evaluation: bigint;
  /** Pedersen commitment to x^3. */
  readonly cubeCommitment: bigint;
  /** Sigma-protocol first messages A1..A4. */
  readonly announcements: readonly [bigint, bigint, bigint, bigint];
  /** Sigma-protocol responses. */
  readonly responses: {
    readonly x: bigint;
    readonly r1: bigint;
    readonly s1: bigint;
    readonly s2: bigint;
    readonly t: bigint;
  };
}

/**
 * Polynomial-relation proof (educational stand-in for a zk-SNARK)
 *
 * Proves knowledge of x with x^3 + x + 5 = y (mod Q) without revealing x.
 * The prover commits Cx = G^x H^r1, C2 = G^(x²) H^r2 and C3 = G^(x³) H^r3, then
 * one Fiat–Shamir sigma protocol shows, with a shared response for x:
 * - Cx opens to x                      (Cx = G^x H^r1)
 * - C2 commits x·x                     (C2 = Cx^x H^s1, s1 = r2 − x·r1)
 * - C3 commits x²·x                    (C3 = C2^x H^s2, s2 = r3 − x·r2)
 * - x³ + x + 5 − y = 0                 (C3 · Cx · G^(5−y) = H^t, t = r3 + r1)
 *
 * Unlike a real zk-SNARK it is neither succinct nor pairing-based: the proof
 * grows with the circuit. Soundness rests on the binding of Pedersen
 * commitments and on SHA-256 as a random oracle.
 */
export class ZKSnarkSimulation {
  /**
   * Prove knowledge of `secretX` for the statement x^3 + x + 5 = publicOutput.
   * With `secretX = 3` the statement is x^3 + x + 5 = 35.
   */
  provePolynomialSolution(secretX: number): {
    proof: PolynomialProof;
    publicOutput: number;
  } {
    if (!Number.isSafeInteger(secretX)) {
      throw new RangeError(`secretX must be a safe integer, got ${secretX}`);
    }
    const xInt = BigInt(secretX);
    const yInt = xInt ** 3n + xInt + 5n;
    const publicOutput = Number(yInt);
    if (!Number.isSafeInteger(publicOutput)) {
      throw new RangeError(`x^3 + x + 5 = ${yInt} is not a safe integer`);
    }

    const x = mod(xInt, Q);
    const r1 = randomScalar();
    const r2 = randomScalar();
    const r3 = randomScalar();
    const cx = commitFixed(x, r1);
    const c2 = commitFixed(mod(x * x, Q), r2);
    const c3 = commitFixed(mod(x * x * x, Q), r3);
    const s1 = mod(r2 - x * r1, Q);
    const s2 = mod(r3 - x * r2, Q);
    const t = mod(r3 + r1, Q);

    const [kx, kr1, ks1, ks2, kt] = [
      randomScalar(),
      randomScalar(),
      randomScalar(),
      randomScalar(),
      randomScalar(),
    ];
    const announcements = [
      commitFixed(kx, kr1),
      (modPowBig(cx, kx, P) * modPowBig(H, ks1, P)) % P,
      (modPowBig(c2, kx, P) * modPowBig(H, ks2, P)) % P,
      modPowBig(H, kt, P),
    ] as const;
    const e = challenge('nextcalc/poly', mod(yInt, Q), cx, c2, c3, ...announcements);

    return {
      proof: {
        commitment: cx,
        evaluation: c2,
        cubeCommitment: c3,
        announcements,
        responses: {
          x: mod(kx + e * x, Q),
          r1: mod(kr1 + e * r1, Q),
          s1: mod(ks1 + e * s1, Q),
          s2: mod(ks2 + e * s2, Q),
          t: mod(kt + e * t, Q),
        },
      },
      publicOutput,
    };
  }

  /**
   * Verify that `proof` shows knowledge of x with x^3 + x + 5 = expectedOutput (mod Q).
   */
  verifyPolynomialSolution(proof: PolynomialProof, expectedOutput: number): boolean {
    if (!Number.isSafeInteger(expectedOutput)) return false;
    const { commitment: cx, evaluation: c2, cubeCommitment: c3, announcements, responses } = proof;
    if (![cx, c2, c3, ...announcements].every(inSubgroup)) return false;
    const { x, r1, s1, s2, t } = responses;
    if (![x, r1, s1, s2, t].every(isScalar)) return false;

    const y = mod(BigInt(expectedOutput), Q);
    const [a1, a2, a3, a4] = announcements;
    const e = challenge('nextcalc/poly', y, cx, c2, c3, a1, a2, a3, a4);
    const d = (((c3 * cx) % P) * modPowBig(G, 5n - y, P)) % P;

    return (
      commitFixed(x, r1) === (a1 * modPowBig(cx, e, P)) % P &&
      (modPowBig(cx, x, P) * modPowBig(H, s1, P)) % P === (a2 * modPowBig(c2, e, P)) % P &&
      (modPowBig(c2, x, P) * modPowBig(H, s2, P)) % P === (a3 * modPowBig(c3, e, P)) % P &&
      modPowBig(H, t, P) === (a4 * modPowBig(d, e, P)) % P
    );
  }
}

/**
 * One bit of a {@link RangeProof}: a Pedersen commitment C = G^b H^r and a
 * Cramer–Damgård–Schoenmakers OR-proof that b ∈ {0, 1}, i.e. that C or C/G is
 * a power of H, without saying which.
 */
export interface RangeBitProof {
  readonly commitment: bigint;
  readonly e0: bigint;
  readonly e1: bigint;
  readonly z0: bigint;
  readonly z1: bigint;
}

/**
 * Bit-decomposition range proof
 *
 * Proves that a Pedersen commitment C = G^v H^r hides a value v in
 * [0, 2^n − 1] without revealing v. The prover commits to each bit b_i with
 * C_i = G^(b_i) H^(r_i), proves each b_i ∈ {0, 1} with an OR-proof, and chooses
 * r = Σ 2^i r_i so that Π C_i^(2^i) = C. The verifier checks every OR-proof and
 * that product. The proof has n bit proofs, so it grows linearly in n
 * (Bulletproofs reach logarithmic size with an inner-product argument; this
 * class does not implement one).
 */
export class RangeProof {
  /**
   * Prove that `value` is in [0, 2^maxBits − 1].
   * @throws {RangeError} when `maxBits` is not an integer in [1, 64]
   * @throws {Error} when `value` is not an integer in the range
   */
  prove(
    value: number,
    maxBits: number,
  ): {
    commitment: bigint;
    proof: ReadonlyArray<RangeBitProof>;
  } {
    if (!Number.isInteger(maxBits) || maxBits < 1 || maxBits > MAX_RANGE_BITS) {
      throw new RangeError(`maxBits must be an integer in [1, ${MAX_RANGE_BITS}], got ${maxBits}`);
    }
    if (!Number.isSafeInteger(value) || value < 0 || value >= 2 ** maxBits) {
      throw new Error(`Value ${value} not in range [0, ${2 ** maxBits - 1}]`);
    }

    const v = BigInt(value);
    const bits = Array.from({ length: maxBits }, (_, i) => (v >> BigInt(i)) & 1n);
    const randomness = bits.map(() => randomScalar());
    const r = mod(
      randomness.reduce((sum, ri, i) => sum + (ri << BigInt(i)), 0n),
      Q,
    );
    const commitment = commitFixed(v, r);

    const proof = bits.map((bit, i) => proveBit(bit, randomness[i]!, commitment, maxBits, i));
    return { commitment, proof };
  }

  /**
   * Verify that `proof` shows `commitment` hides a value in [0, 2^maxBits − 1].
   */
  verify(commitment: bigint, proof: ReadonlyArray<RangeBitProof>, maxBits: number): boolean {
    if (!Number.isInteger(maxBits) || maxBits < 1 || maxBits > MAX_RANGE_BITS) return false;
    if (proof.length !== maxBits || !inSubgroup(commitment)) return false;

    let recombined = 1n;
    for (const [i, bitProof] of proof.entries()) {
      if (typeof bitProof !== 'object' || bitProof === null) return false;
      if (!verifyBit(bitProof, commitment, maxBits, i)) return false;
      recombined = (recombined * modPowBig(bitProof.commitment, 1n << BigInt(i), P)) % P;
    }
    return recombined === commitment;
  }
}

function proveBit(
  bit: bigint,
  r: bigint,
  aggregate: bigint,
  maxBits: number,
  index: number,
): RangeBitProof {
  const c = commitFixed(bit, r);
  // Branch j claims Y_j = C · G^(−j) is a power of H; the true branch is j = bit.
  const y = [c, (c * modPowBig(G, -1n, P)) % P] as const;
  const real = Number(bit);
  const fake = 1 - real;

  const eFake = randomScalar();
  const zFake = randomScalar();
  const w = randomScalar();
  const a: [bigint, bigint] = [0n, 0n];
  a[real] = modPowBig(H, w, P);
  a[fake] = (modPowBig(H, zFake, P) * modPowBig(y[fake]!, -eFake, P)) % P;

  const e = challenge('nextcalc/range', aggregate, maxBits, index, c, a[0], a[1]);
  const eReal = mod(e - eFake, Q);
  const zReal = mod(w + eReal * r, Q);

  const es: [bigint, bigint] = [0n, 0n];
  const zs: [bigint, bigint] = [0n, 0n];
  es[real] = eReal;
  es[fake] = eFake;
  zs[real] = zReal;
  zs[fake] = zFake;
  return { commitment: c, e0: es[0], e1: es[1], z0: zs[0], z1: zs[1] };
}

function verifyBit(
  proof: RangeBitProof,
  aggregate: bigint,
  maxBits: number,
  index: number,
): boolean {
  const { commitment: c, e0, e1, z0, z1 } = proof;
  if (!inSubgroup(c) || ![e0, e1, z0, z1].every(isScalar)) return false;
  const y1 = (c * modPowBig(G, -1n, P)) % P;
  const a0 = (modPowBig(H, z0, P) * modPowBig(c, -e0, P)) % P;
  const a1 = (modPowBig(H, z1, P) * modPowBig(y1, -e1, P)) % P;
  return mod(e0 + e1, Q) === challenge('nextcalc/range', aggregate, maxBits, index, c, a0, a1);
}

/**
 * Pedersen Commitment
 *
 * Cryptographically binding and hiding commitment scheme.
 * Used as building block in many ZK protocols.
 */
export class PedersenCommitment {
  /** Prime modulus */
  private readonly p: bigint;
  /** First generator */
  private readonly g: bigint;
  /** Second generator */
  private readonly h: bigint;

  constructor(p: bigint, g: bigint, h: bigint) {
    this.p = p;
    this.g = g;
    this.h = h;
  }

  /**
   * Commit to value
   */
  commit(value: bigint): {
    commitment: bigint;
    randomness: bigint;
  } {
    const r = randomBigIntBelow(this.p - 1n);

    // C = g^value * h^r mod p
    const commitment = (modPowBig(this.g, value, this.p) * modPowBig(this.h, r, this.p)) % this.p;

    return { commitment, randomness: r };
  }

  /**
   * Open commitment (reveal value and randomness)
   */
  open(commitment: bigint, value: bigint, randomness: bigint): boolean {
    const expectedCommitment =
      (modPowBig(this.g, value, this.p) * modPowBig(this.h, randomness, this.p)) % this.p;

    return commitment === expectedCommitment;
  }

  /**
   * Homomorphic addition of commitments
   * C(v1 + v2) = C(v1) * C(v2)
   */
  add(commitment1: bigint, commitment2: bigint): bigint {
    return (commitment1 * commitment2) % this.p;
  }
}

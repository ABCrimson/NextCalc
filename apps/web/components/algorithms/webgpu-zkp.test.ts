import { describe, expect, it } from 'vitest';
import {
  cpuBatchVerify,
  emulateWgslBatchVerify,
  emulateWgslModPow,
  emulateWgslMulMod,
  type SchnorrRound,
} from './webgpu-zkp';

const P = 32_452_843;
const G = 5;

/** Reference modpow in BigInt — exact, independent of any u32 behaviour. */
function bigModPow(base: number, exp: number, mod: number): number {
  let result = 1n;
  let b = BigInt(base) % BigInt(mod);
  let e = BigInt(exp);
  const m = BigInt(mod);
  while (e > 0n) {
    if (e & 1n) result = (result * b) % m;
    e >>= 1n;
    b = (b * b) % m;
  }
  return Number(result);
}

/** Deterministic xorshift32 so failures are reproducible. */
function rng(seed: number): () => number {
  let x = seed >>> 0;
  return () => {
    x ^= x << 13;
    x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5;
    x >>>= 0;
    return x;
  };
}

describe('WGSL modpow (u32 wrap-around emulation)', () => {
  it('mulmod matches BigInt for residues near the modulus, where a*b exceeds 2^32', () => {
    const next = rng(7);
    for (let i = 0; i < 500; i++) {
      const a = next() % P;
      const b = next() % P;
      expect(emulateWgslMulMod(a, b, P)).toBe(Number((BigInt(a) * BigInt(b)) % BigInt(P)));
    }
    // Largest modulus the kernel supports (m < 2^31): r + a stays below 2^32.
    const m = 2 ** 31 - 1;
    expect(emulateWgslMulMod(m - 1, m - 1, m)).toBe(1);
  });

  it('matches BigInt modpow for 5^e mod p over 200 random exponents', () => {
    const next = rng(0x9e3779b9);
    let matched = 0;
    for (let i = 0; i < 200; i++) {
      const e = (next() % 1_000_000) + 1;
      if (emulateWgslModPow(G, e, P) === bigModPow(G, e, P)) matched++;
    }
    expect(matched).toBe(200);
  });

  it('matches BigInt modpow at the operand extremes (base p-1, exp 2^32-1)', () => {
    expect(emulateWgslModPow(P - 1, 0xffff_ffff, P)).toBe(bigModPow(P - 1, 0xffff_ffff, P));
    expect(emulateWgslModPow(P - 2, P - 2, P)).toBe(bigModPow(P - 2, P - 2, P));
    // Fermat: a^(p-1) ≡ 1 (mod p) for prime p and a not divisible by p.
    expect(emulateWgslModPow(G, P - 1, P)).toBe(1);
    expect(emulateWgslModPow(123_456, 0, P)).toBe(1);
    expect(emulateWgslModPow(7, 3, 1)).toBe(0);
  });

  it('accepts every valid Schnorr transcript and agrees with cpuBatchVerify', () => {
    const next = rng(42);
    const rounds: SchnorrRound[] = [];
    for (let i = 0; i < 64; i++) {
      const x = (next() % 1_000_000) + 1;
      const r = (next() % 1_000_000) + 1;
      const c = (next() % 1_000_000) + 1;
      const s = Number((BigInt(r) + BigInt(c) * BigInt(x)) % BigInt(P - 1));
      const corrupt = i % 7 === 0;
      rounds.push({
        t: bigModPow(G, r, P),
        c,
        s: corrupt ? (s + 1) % P : s,
        y: bigModPow(G, x, P),
        g: G,
        p: P,
      });
    }
    const emulated = emulateWgslBatchVerify(rounds);
    expect(emulated).toEqual(cpuBatchVerify(rounds).verified);
    expect(emulated.filter((ok, i) => ok !== (i % 7 !== 0))).toHaveLength(0);
  });
});

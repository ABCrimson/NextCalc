import { afterEach, describe, expect, it, vi } from 'vitest';
import { modPow, randomBelow } from './zkp-math';

// ─── Reference oracles ───────────────────────────────────────────────────────
// Verbatim copies of the four `modPow` bodies that `zkp-math.ts` replaced. They are kept so the
// equivalence tests below document why one function can stand in for all four: on each former
// caller's input domain the canonical `modPow` returns exactly what that caller's own copy did.

/** Former `pedersen.ts` `modPow` (the pedersen, ZKPDemo and Pedersen-commitment callers). */
function pedersenOracle(base: bigint, exp: bigint, mod: bigint): bigint {
  if (exp < 0n) throw new RangeError('modPow: negative exponent');
  let result = 1n;
  let b = ((base % mod) + mod) % mod;
  for (let e = exp; e > 0n; e >>= 1n) {
    if (e & 1n) result = (result * b) % mod;
    b = (b * b) % mod;
  }
  return result;
}

/** Former `ZKPComputeVisualizer.tsx` `modPow`. */
function visualizerOracle(base: bigint, exp: bigint, mod: bigint): bigint {
  if (mod === 1n) return 0n;
  let result = 1n;
  let b = base % mod;
  let e = exp;
  while (e > 0n) {
    if (e % 2n === 1n) result = (result * b) % mod;
    e >>= 1n;
    b = (b * b) % mod;
  }
  return result;
}

/** Former `webgpu-zkp.ts` `referenceBatchVerify` closure (number arguments). */
const webgpuOracle = (base: number, exp: number, mod: number): bigint => {
  const m = BigInt(mod);
  if (m === 1n) return 0n;
  let result = 1n;
  let b = BigInt(base) % m;
  let e = BigInt(exp);
  while (e > 0n) {
    if (e % 2n === 1n) result = (result * b) % m;
    e >>= 1n;
    b = (b * b) % m;
  }
  return result;
};

/** Former `app/[locale]/problems/number-theory/page.tsx` `modPow`. */
function numberTheoryOracle(base: bigint, exp: bigint, mod: bigint): bigint {
  if (mod === 1n) return 0n;
  let result = 1n;
  let b = base % mod;
  let e = exp;
  while (e > 0n) {
    if (e % 2n === 1n) result = (result * b) % mod;
    e /= 2n;
    b = (b * b) % mod;
  }
  return result;
}

const P = 32_452_843n;
const G = 5n;
const H = 7n;
/** Exponents in the ranges the ZKP callers use: [0, p - 2] reductions and [1, 1e6] draws. */
const ZKP_EXPONENTS = [
  0n,
  1n,
  2n,
  3n,
  7n,
  8n,
  255n,
  256n,
  65_535n,
  65_536n,
  999_999n,
  1_000_000n,
  12_345_678n,
  P - 3n,
  P - 2n,
];

describe('modPow', () => {
  it('matches repeated multiplication', () => {
    let expected = 1n;
    for (let e = 0n; e < 40n; e++) {
      expect(modPow(5n, e, 97n)).toBe(expected);
      expected = (expected * 5n) % 97n;
    }
  });

  it('rejects a negative exponent instead of returning 1', () => {
    expect(() => modPow(5n, -1n, 97n)).toThrow(RangeError);
  });

  it('is 0 modulo 1, also for exponent 0', () => {
    expect(modPow(5n, 0n, 1n)).toBe(0n);
    expect(modPow(5n, 9n, 1n)).toBe(0n);
  });

  it('rejects a zero modulus', () => {
    expect(() => modPow(5n, 3n, 0n)).toThrow(RangeError);
  });
});

describe('modPow equals the four copies it replaced', () => {
  it('pedersen.ts: g, h and exponents up to p - 2 under p, and a small modulus grid', () => {
    for (const base of [G, H]) {
      for (const exp of ZKP_EXPONENTS) {
        expect(modPow(base, exp, P)).toBe(pedersenOracle(base, exp, P));
      }
    }
    for (let e = 0n; e < 40n; e++) expect(modPow(5n, e, 97n)).toBe(pedersenOracle(5n, e, 97n));
  });

  it('pedersen.ts: negative and oversized bases, and the negative-exponent error', () => {
    for (const mod of [2n, 3n, 97n, P]) {
      for (const base of [-100n, -1n, 0n, 1n, mod, mod + 1n, 10n * mod + 3n]) {
        for (const exp of [0n, 1n, 5n, 64n]) {
          expect(modPow(base, exp, mod)).toBe(pedersenOracle(base, exp, mod));
        }
      }
    }
    expect(() => pedersenOracle(5n, -1n, 97n)).toThrow(RangeError);
    expect(() => modPow(5n, -1n, 97n)).toThrow(RangeError);
  });

  it('pedersen.ts differs only at mod = 1, exp = 0, where it returned 1n and 1 mod 1 is 0', () => {
    expect(pedersenOracle(5n, 0n, 1n)).toBe(1n);
    expect(modPow(5n, 0n, 1n)).toBe(0n);
    expect(pedersenOracle(5n, 4n, 1n)).toBe(0n);
    expect(modPow(5n, 4n, 1n)).toBe(0n);
  });

  it('ZKPComputeVisualizer.tsx: g = 5 under p with exponents in [1, 1e6]', () => {
    for (const exp of ZKP_EXPONENTS.filter((e) => e >= 1n && e <= 1_000_000n)) {
      expect(modPow(G, exp, P)).toBe(visualizerOracle(G, exp, P));
    }
    for (let exp = 1n; exp <= 2_000n; exp += 37n) {
      expect(modPow(G, exp, P)).toBe(visualizerOracle(G, exp, P));
    }
  });

  it('webgpu-zkp.ts: number arguments through BigInt(), as referenceBatchVerify calls it', () => {
    const p = Number(P);
    const rounds: [number, number, number][] = [
      [5, 0, p],
      [5, 1, p],
      [5, 999_999, p],
      [7, 1_000_000, p],
      [123_456, p - 2, p],
      [p - 1, p - 2, p],
      [5, 17, 97],
      [5, 0, 1],
      [5, 9, 1],
      [0, 0, 2],
      [1, 1, 2],
    ];
    for (const [base, exp, mod] of rounds) {
      expect(modPow(BigInt(base), BigInt(exp), BigInt(mod))).toBe(webgpuOracle(base, exp, mod));
    }
    // A non-integer reaches BigInt() in both and throws the same error class.
    expect(() => webgpuOracle(1.5, 1, 7)).toThrow(RangeError);
    expect(() => modPow(BigInt(1.5), 1n, 7n)).toThrow(RangeError);
  });

  it('number-theory page: base in [0, n), exp >= 0, n >= 1, including n = 1 and exp = 0', () => {
    for (let n = 1n; n <= 40n; n++) {
      for (let base = 0n; base < n; base++) {
        for (let exp = 0n; exp <= 20n; exp++) {
          expect(modPow(base, exp, n)).toBe(numberTheoryOracle(base, exp, n));
        }
      }
    }
    expect(modPow(0n, 0n, 1n)).toBe(0n);
    const big = 10n ** 40n + 121n;
    const base = 123_456_789n * 10n ** 20n;
    for (const exp of [0n, 1n, 2n, 10n ** 20n, big - 1n]) {
      expect(modPow(base, exp, big)).toBe(numberTheoryOracle(base, exp, big));
    }
  });
});

describe('randomBelow', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([1n, 2n, 3n, 1_000_000n, 32_452_842n])('stays inside [0, %s) over many draws', (n) => {
    const seen = new Set<bigint>();
    for (let i = 0; i < 2_000; i++) {
      const value = randomBelow(n);
      expect(value >= 0n && value < n).toBe(true);
      seen.add(value);
    }
    if (n <= 3n) expect(seen.size).toBe(Number(n));
  });

  it('stays inside a range wider than 32 bits', () => {
    for (let i = 0; i < 200; i++) {
      const value = randomBelow(1n << 40n);
      expect(value >= 0n && value < 1n << 40n).toBe(true);
    }
  });

  it.each([0n, -1n, -(10n ** 20n)])('throws a RangeError for %s', (n) => {
    expect(() => randomBelow(n)).toThrow(RangeError);
  });

  it('rejects a masked draw at or above n and redraws', () => {
    // n = 3 needs 2 bits (mask 3): the word 3 is rejected, the next word 1 is accepted.
    const words = [3, 1];
    const spy = vi.spyOn(crypto, 'getRandomValues').mockImplementation((array) => {
      if (array instanceof Uint32Array) array[0] = words.shift() ?? 0;
      return array;
    });
    expect(randomBelow(3n)).toBe(1n);
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it('masks the high bits of a word before comparing, instead of reducing modulo n', () => {
    // 0xFFFFFFFE & 3 = 2 is accepted; 0xFFFFFFFF & 3 = 3 is rejected and the next word 4 & 3 = 0
    // is accepted.
    const words = [0xffff_fffe, 0xffff_ffff, 4];
    vi.spyOn(crypto, 'getRandomValues').mockImplementation((array) => {
      if (array instanceof Uint32Array) array[0] = words.shift() ?? 0;
      return array;
    });
    expect(randomBelow(3n)).toBe(2n);
    expect(randomBelow(3n)).toBe(0n);
  });

  it('assembles multi-word draws little-endian', () => {
    // n = 2^40 needs 40 bits over two words: low word 5, high word 0x1ff masks to 0xff.
    vi.spyOn(crypto, 'getRandomValues').mockImplementation((array) => {
      if (array instanceof Uint32Array) {
        array[0] = 5;
        array[1] = 0x1ff;
      }
      return array;
    });
    expect(randomBelow(1n << 40n)).toBe((0xffn << 32n) + 5n);
  });
});

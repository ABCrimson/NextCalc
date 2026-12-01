/**
 * Tests for the shared bigint helpers of the crypto algorithms: modular
 * exponentiation (number-theory `modPowBig`) and the CSPRNG samplers.
 */

import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { modPowBig } from '../../number-theory/modular';
import { randomBigIntBelow, randomBits } from './bigint';

/** b^e mod m by e repeated multiplications, the independent reference. */
function naiveModPow(base: bigint, exponent: bigint, modulus: bigint): bigint {
  let result = 1n % modulus;
  for (let i = 0n; i < exponent; i++) result = (result * base) % modulus;
  return result;
}

describe('modPowBig', () => {
  it('equals a naive multiplication loop for b, e in [0, 200], m in [1, 500]', async () => {
    await fc.assert(
      fc.property(
        fc.bigInt({ min: 0n, max: 200n }),
        fc.bigInt({ min: 0n, max: 200n }),
        fc.bigInt({ min: 1n, max: 500n }),
        (b, e, m) => modPowBig(b, e, m) === naiveModPow(b, e, m),
      ),
      { numRuns: 1000 },
    );
  });

  it('satisfies Fermat: 3^(P-1) ≡ 1 (mod P) for the Mersenne prime P = 2^127 - 1', () => {
    const P = 2n ** 127n - 1n;
    expect(modPowBig(3n, P - 1n, P)).toBe(1n);
    // Euler's criterion: 3^((P-1)/2) ≡ (3/P). 3 is a residue only for P ≡ ±1 (mod 12);
    // P ≡ 7 (mod 12), so (3/P) = -1 ≡ P - 1.
    expect(modPowBig(3n, (P - 1n) / 2n, P)).toBe(P - 1n);
  });
});

describe('randomBits', () => {
  it('returns 0n for a non-positive bit count', () => {
    expect(randomBits(0)).toBe(0n);
    expect(randomBits(-3)).toBe(0n);
  });

  it('stays below 2^bits', () => {
    for (const bits of [1, 7, 8, 9, 64, 130]) {
      for (let i = 0; i < 50; i++) {
        const x = randomBits(bits);
        expect(x >= 0n && x < 1n << BigInt(bits)).toBe(true);
      }
    }
  });
});

describe('randomBigIntBelow', () => {
  it('always lands in [0, max) and covers every value for max = 7n over 2000 draws', () => {
    const seen = new Set<bigint>();
    for (let i = 0; i < 2000; i++) {
      const x = randomBigIntBelow(7n);
      expect(x >= 0n && x < 7n).toBe(true);
      seen.add(x);
    }
    expect([...seen].sort((a, b) => (a < b ? -1 : 1))).toEqual([0n, 1n, 2n, 3n, 4n, 5n, 6n]);
  });

  it('stays in range for a large bound', () => {
    const max = 2n ** 200n + 12345n;
    for (let i = 0; i < 100; i++) {
      const x = randomBigIntBelow(max);
      expect(x >= 0n && x < max).toBe(true);
    }
  });

  it('returns 0n for max = 1n', () => {
    expect(randomBigIntBelow(1n)).toBe(0n);
  });

  it('throws RangeError for max <= 0n', () => {
    expect(() => randomBigIntBelow(0n)).toThrow(RangeError);
    expect(() => randomBigIntBelow(-5n)).toThrow(RangeError);
  });
});

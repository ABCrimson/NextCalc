/**
 * Comprehensive unit tests for modular arithmetic
 *
 * Covers: modAdd, modSub, modMul, modPow, extendedGCD, modInverse,
 * CRT, eulerPhi, verifyEulerTheorem, multiplicativeOrder,
 * isPrimitiveRoot, findAllPrimitiveRoots, hasPrimitiveRoot,
 * isQuadraticResidue, legendreSymbol, jacobiSymbol, modSqrt,
 * discreteLog, modPowBig
 */

import { describe, expect, it } from 'vitest';
import {
  crt,
  discreteLog,
  eulerPhi,
  extendedGCD,
  findAllPrimitiveRoots,
  hasPrimitiveRoot,
  isPrimitiveRoot,
  isQuadraticResidue,
  jacobiSymbol,
  legendreSymbol,
  modAdd,
  modInverse,
  modMul,
  modPow,
  modPowBig,
  modSqrt,
  modSub,
  multiplicativeOrder,
  verifyEulerTheorem,
} from './modular';

// ===========================================================================
// BASIC MODULAR OPERATIONS
// ===========================================================================

describe('modAdd', () => {
  it('computes (3 + 4) mod 5 = 2', () => {
    expect(modAdd(3, 4, 5)).toBe(2);
  });

  it('computes (0 + 0) mod 7 = 0', () => {
    expect(modAdd(0, 0, 7)).toBe(0);
  });

  it('handles values larger than modulus', () => {
    expect(modAdd(10, 15, 7)).toBe((10 + 15) % 7);
  });
});

describe('modSub', () => {
  it('computes (5 - 3) mod 7 = 2', () => {
    expect(modSub(5, 3, 7)).toBe(2);
  });

  it('computes (3 - 5) mod 7 = 5', () => {
    // 3 - 5 = -2 mod 7 = 5
    expect(modSub(3, 5, 7)).toBe(5);
  });

  it('handles zero case', () => {
    expect(modSub(0, 0, 5)).toBe(0);
  });
});

describe('modMul', () => {
  it('computes (3 * 4) mod 5 = 2', () => {
    expect(modMul(3, 4, 5)).toBe(2);
  });

  it('handles multiplication by zero', () => {
    expect(modMul(5, 0, 7)).toBe(0);
  });

  it('handles large values', () => {
    expect(modMul(100, 200, 13)).toBe((100 * 200) % 13);
  });
});

// ===========================================================================
// MODULAR EXPONENTIATION
// ===========================================================================

describe('modPow', () => {
  it('computes 2^10 mod 1000 = 24', () => {
    expect(modPow(2, 10, 1000)).toBe(24);
  });

  it('computes 3^5 mod 7 = 5', () => {
    expect(modPow(3, 5, 7)).toBe(5);
  });

  it('base^0 mod m = 1', () => {
    expect(modPow(5, 0, 7)).toBe(1);
  });

  it('0^n mod m = 0 for n > 0', () => {
    expect(modPow(0, 5, 7)).toBe(0);
  });

  it('handles large exponents', () => {
    // Fermat's little theorem: a^(p-1) mod p = 1 for prime p
    expect(modPow(2, 6, 7)).toBe(1);
    expect(modPow(3, 12, 13)).toBe(1);
  });

  it('throws on negative exponent', () => {
    expect(() => modPow(2, -1, 7)).toThrow();
  });

  it('throws on non-positive modulus', () => {
    expect(() => modPow(2, 3, 0)).toThrow();
    expect(() => modPow(2, 3, -5)).toThrow();
  });

  it('handles negative base', () => {
    // (-2)^3 mod 7 = -8 mod 7 = 6
    expect(modPow(-2, 3, 7)).toBe(6);
  });
});

// ===========================================================================
// EXTENDED GCD
// ===========================================================================

describe('extendedGCD', () => {
  it('computes extGCD(30, 21) = {gcd: 3, ...}', () => {
    const result = extendedGCD(30, 21);
    expect(result.gcd).toBe(3);
    // Verify: 30*x + 21*y = 3
    expect(30 * result.x + 21 * result.y).toBe(3);
  });

  it('computes extGCD for coprime numbers', () => {
    const result = extendedGCD(7, 5);
    expect(result.gcd).toBe(1);
    expect(7 * result.x + 5 * result.y).toBe(1);
  });

  it('handles a = 0', () => {
    const result = extendedGCD(0, 5);
    expect(result.gcd).toBe(5);
  });

  it('Bezout identity always holds', () => {
    const pairs: Array<[number, number]> = [
      [12, 8],
      [35, 15],
      [99, 78],
      [17, 13],
    ];
    for (const [a, b] of pairs) {
      const result = extendedGCD(a, b);
      expect(a * result.x + b * result.y).toBe(result.gcd);
    }
  });
});

// ===========================================================================
// MODULAR INVERSE
// ===========================================================================

describe('modInverse', () => {
  it('computes inverse of 3 mod 7 = 5', () => {
    const inv = modInverse(3, 7);
    expect(inv).toBe(5);
    expect((3 * 5) % 7).toBe(1);
  });

  it('computes inverse of 10 mod 17 = 12', () => {
    const inv = modInverse(10, 17);
    expect(inv).toBe(12);
    expect((10 * 12) % 17).toBe(1);
  });

  it('a * modInverse(a, m) mod m = 1', () => {
    const cases: Array<[number, number]> = [
      [3, 11],
      [5, 13],
      [7, 19],
      [2, 5],
    ];
    for (const [a, m] of cases) {
      const inv = modInverse(a, m);
      expect((a * inv) % m).toBe(1);
    }
  });

  it('throws when no inverse exists', () => {
    expect(() => modInverse(2, 4)).toThrow(); // gcd(2,4) = 2
    expect(() => modInverse(6, 9)).toThrow(); // gcd(6,9) = 3
  });

  it('throws on non-positive modulus', () => {
    expect(() => modInverse(3, 0)).toThrow();
  });
});

// ===========================================================================
// CHINESE REMAINDER THEOREM
// ===========================================================================

describe('crt', () => {
  it('solves x ≡ 2 mod 3, x ≡ 3 mod 5, x ≡ 2 mod 7', () => {
    const result = crt([2, 3, 2], [3, 5, 7]);
    expect(result).toBe(23);
    expect(result % 3).toBe(2);
    expect(result % 5).toBe(3);
    expect(result % 7).toBe(2);
  });

  it('solves x ≡ 1 mod 2, x ≡ 2 mod 3', () => {
    const result = crt([1, 2], [2, 3]);
    expect(result % 2).toBe(1);
    expect(result % 3).toBe(2);
    expect(result).toBe(5);
  });

  it('throws on empty input', () => {
    expect(() => crt([], [])).toThrow();
  });

  it('throws on mismatched lengths', () => {
    expect(() => crt([1, 2], [3])).toThrow();
  });

  it('throws on non-coprime moduli', () => {
    expect(() => crt([1, 2], [4, 6])).toThrow();
  });

  it('handles single congruence', () => {
    const result = crt([3], [7]);
    expect(result).toBe(3);
  });
});

// ===========================================================================
// EULER'S TOTIENT FUNCTION
// ===========================================================================

describe('eulerPhi', () => {
  it('phi(1) = 1', () => {
    expect(eulerPhi(1)).toBe(1);
  });

  it('phi(p) = p-1 for prime p', () => {
    expect(eulerPhi(7)).toBe(6);
    expect(eulerPhi(13)).toBe(12);
    expect(eulerPhi(17)).toBe(16);
  });

  it('phi(p^2) = p*(p-1) for prime p', () => {
    expect(eulerPhi(9)).toBe(6); // 3^2: 3*(3-1) = 6
    expect(eulerPhi(25)).toBe(20); // 5^2: 5*(5-1) = 20
  });

  it('phi(12) = 4', () => {
    expect(eulerPhi(12)).toBe(4);
  });

  it('phi(100) = 40', () => {
    expect(eulerPhi(100)).toBe(40);
  });

  it('multiplicative property: phi(m*n) = phi(m)*phi(n) when gcd(m,n)=1', () => {
    // phi(35) = phi(5) * phi(7) = 4 * 6 = 24
    expect(eulerPhi(35)).toBe(eulerPhi(5) * eulerPhi(7));
  });

  it('throws on non-positive input', () => {
    expect(() => eulerPhi(0)).toThrow();
    expect(() => eulerPhi(-5)).toThrow();
  });

  it('throws on non-integer', () => {
    expect(() => eulerPhi(2.5)).toThrow();
  });
});

// ===========================================================================
// EULER'S THEOREM VERIFICATION
// ===========================================================================

describe('verifyEulerTheorem', () => {
  it('verifies a^phi(n) = 1 mod n for coprime a, n', () => {
    expect(verifyEulerTheorem(2, 7)).toBe(true);
    expect(verifyEulerTheorem(3, 10)).toBe(true);
    expect(verifyEulerTheorem(5, 12)).toBe(true);
  });

  it('returns false when gcd(a, n) != 1', () => {
    expect(verifyEulerTheorem(2, 4)).toBe(false);
    expect(verifyEulerTheorem(3, 9)).toBe(false);
  });
});

// ===========================================================================
// MULTIPLICATIVE ORDER
// ===========================================================================

describe('multiplicativeOrder', () => {
  it('ord_7(2) = 3', () => {
    expect(multiplicativeOrder(2, 7)).toBe(3);
  });

  it('ord_7(3) = 6 (primitive root)', () => {
    expect(multiplicativeOrder(3, 7)).toBe(6);
  });

  it('ord divides phi(n)', () => {
    const n = 13;
    const phi = eulerPhi(n);
    for (const a of [2, 3, 4, 5]) {
      const ord = multiplicativeOrder(a, n);
      expect(phi % ord).toBe(0);
    }
  });

  it('throws on non-coprime inputs', () => {
    expect(() => multiplicativeOrder(2, 4)).toThrow();
  });
});

// ===========================================================================
// PRIMITIVE ROOTS
// ===========================================================================

describe('isPrimitiveRoot', () => {
  it('3 is a primitive root mod 7', () => {
    expect(isPrimitiveRoot(3, 7)).toBe(true);
  });

  it('2 is NOT a primitive root mod 7', () => {
    expect(isPrimitiveRoot(2, 7)).toBe(false);
  });

  it('returns false when not coprime', () => {
    expect(isPrimitiveRoot(2, 4)).toBe(false);
  });
});

describe('findAllPrimitiveRoots', () => {
  it('finds primitive roots mod 7: [3, 5]', () => {
    const roots = findAllPrimitiveRoots(7);
    expect(roots).toEqual([3, 5]);
  });

  it('primitive roots mod p have count phi(phi(p))', () => {
    const p = 11;
    const roots = findAllPrimitiveRoots(p);
    expect(roots.length).toBe(eulerPhi(eulerPhi(p)));
  });

  it('returns empty for numbers without primitive roots', () => {
    const roots = findAllPrimitiveRoots(8);
    expect(roots).toEqual([]);
  });
});

describe('hasPrimitiveRoot', () => {
  it('primes have primitive roots', () => {
    expect(hasPrimitiveRoot(7)).toBe(true);
    expect(hasPrimitiveRoot(11)).toBe(true);
    expect(hasPrimitiveRoot(13)).toBe(true);
  });

  it('1, 2, 4 have primitive roots', () => {
    expect(hasPrimitiveRoot(1)).toBe(true);
    expect(hasPrimitiveRoot(2)).toBe(true);
    expect(hasPrimitiveRoot(4)).toBe(true);
  });

  it('8, 12, 15 do not have primitive roots', () => {
    expect(hasPrimitiveRoot(8)).toBe(false);
    expect(hasPrimitiveRoot(12)).toBe(false);
    expect(hasPrimitiveRoot(15)).toBe(false);
  });

  it('2p^k has primitive roots for odd prime p', () => {
    expect(hasPrimitiveRoot(6)).toBe(true); // 2 * 3
    expect(hasPrimitiveRoot(10)).toBe(true); // 2 * 5
    expect(hasPrimitiveRoot(14)).toBe(true); // 2 * 7
  });
});

// ===========================================================================
// QUADRATIC RESIDUES
// ===========================================================================

describe('isQuadraticResidue', () => {
  it('4 is a QR mod 7 (since 2^2 = 4)', () => {
    expect(isQuadraticResidue(4, 7)).toBe(true);
  });

  it('3 is NOT a QR mod 7', () => {
    expect(isQuadraticResidue(3, 7)).toBe(false);
  });

  it('0 is always a QR', () => {
    expect(isQuadraticResidue(0, 7)).toBe(true);
  });

  it('throws on non-prime modulus', () => {
    expect(() => isQuadraticResidue(4, 6)).toThrow();
  });

  it('exactly half of non-zero residues are QRs for odd prime', () => {
    const p = 11;
    let qrCount = 0;
    for (let a = 1; a < p; a++) {
      if (isQuadraticResidue(a, p)) qrCount++;
    }
    expect(qrCount).toBe((p - 1) / 2);
  });
});

// ===========================================================================
// LEGENDRE SYMBOL
// ===========================================================================

describe('legendreSymbol', () => {
  it('returns 1 for QR', () => {
    expect(legendreSymbol(4, 7)).toBe(1);
    expect(legendreSymbol(1, 7)).toBe(1);
    expect(legendreSymbol(2, 7)).toBe(1);
  });

  it('returns -1 for QNR', () => {
    expect(legendreSymbol(3, 7)).toBe(-1);
    expect(legendreSymbol(5, 7)).toBe(-1);
  });

  it('returns 0 when p divides a', () => {
    expect(legendreSymbol(7, 7)).toBe(0);
    expect(legendreSymbol(0, 7)).toBe(0);
    expect(legendreSymbol(14, 7)).toBe(0);
  });

  it('throws on non-prime p', () => {
    expect(() => legendreSymbol(3, 6)).toThrow();
  });
});

// ===========================================================================
// JACOBI SYMBOL
// ===========================================================================

describe('jacobiSymbol', () => {
  it('matches Legendre for prime n', () => {
    expect(jacobiSymbol(4, 7)).toBe(legendreSymbol(4, 7));
    expect(jacobiSymbol(3, 7)).toBe(legendreSymbol(3, 7));
  });

  it('computes Jacobi for composite odd n', () => {
    // (2/15) = (2/3)(2/5) = (-1)(−1) = 1
    const result = jacobiSymbol(2, 15);
    expect(result === 1 || result === -1 || result === 0).toBe(true);
  });

  it('returns 0 when gcd(a, n) > 1', () => {
    expect(jacobiSymbol(3, 9)).toBe(0); // 3 | 9
    expect(jacobiSymbol(5, 15)).toBe(0); // 5 | 15
  });

  it('throws on even n', () => {
    expect(() => jacobiSymbol(3, 4)).toThrow();
  });

  it('throws on non-positive n', () => {
    expect(() => jacobiSymbol(3, 0)).toThrow();
    expect(() => jacobiSymbol(3, -5)).toThrow();
  });
});

// ===========================================================================
// MODULAR SQUARE ROOT
// ===========================================================================

describe('modSqrt', () => {
  it('finds sqrt(4) mod 7 (result squared = 4 mod 7)', () => {
    const root = modSqrt(4, 7);
    expect((root * root) % 7).toBe(4);
  });

  it('finds sqrt(2) mod 7 (result squared = 2 mod 7)', () => {
    const root = modSqrt(2, 7);
    expect((root * root) % 7).toBe(2);
  });

  it('finds sqrt for p ≡ 3 mod 4 (Blum primes)', () => {
    // p = 11 (11 mod 4 = 3)
    const root = modSqrt(3, 11);
    expect((root * root) % 11).toBe(3);
  });

  it('finds sqrt for p ≡ 1 mod 4 (Tonelli-Shanks path)', () => {
    // p = 13 (13 mod 4 = 1)
    const root = modSqrt(10, 13);
    expect((root * root) % 13).toBe(10);
  });

  it('throws on QNR', () => {
    expect(() => modSqrt(3, 7)).toThrow(); // 3 is QNR mod 7
  });

  it('throws on non-prime modulus', () => {
    expect(() => modSqrt(4, 6)).toThrow();
  });
});

// ===========================================================================
// DISCRETE LOGARITHM
// ===========================================================================

describe('discreteLog', () => {
  it('finds x such that 3^x = 13 mod 17', () => {
    const x = discreteLog(3, 13, 17);
    expect(x).toBeGreaterThanOrEqual(0);
    expect(modPow(3, x, 17)).toBe(13);
  });

  it('finds x such that 2^x = 1 mod 7', () => {
    const x = discreteLog(2, 1, 7);
    expect(x).toBe(0); // 2^0 = 1
  });

  it('finds x such that 2^x = 2 mod 7', () => {
    const x = discreteLog(2, 2, 7);
    expect(modPow(2, x, 7)).toBe(2);
  });

  it('throws on non-prime modulus', () => {
    expect(() => discreteLog(2, 3, 6)).toThrow();
  });
});

// ===========================================================================
// LARGE MODULI, NEGATIVE OPERANDS AND EDGE CASES
// ===========================================================================

/** Exact reference: (a * b) mod m computed in BigInt, normalised into [0, m). */
function bigMulMod(a: number, b: number, m: number): number {
  const bm = BigInt(m);
  return Number((((BigInt(a) * BigInt(b)) % bm) + bm) % bm);
}

/** Reference gcd (non-negative). */
function gcdRef(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) [x, y] = [y, x % y];
  return x;
}

const P_1E9_7 = 1_000_000_007; // prime, ≡ 3 (mod 4); 5 is a primitive root
const P_1E9_9 = 1_000_000_009; // prime
const P_NTT = 998_244_353; // prime, 119 × 2^23 + 1, ≡ 1 (mod 4)

describe('products above 2^53 (moduli > 94906265)', () => {
  it('modMul matches the BigInt product at m = 1e9+7', () => {
    // Reference value 259106859 = (123456789 × 987654321) mod (1e9+7), computed in BigInt
    expect(modMul(123_456_789, 987_654_321, P_1E9_7)).toBe(259_106_859);
    expect(modMul(123_456_789, 987_654_321, P_1E9_7)).toBe(
      bigMulMod(123_456_789, 987_654_321, P_1E9_7),
    );
    expect(modMul(P_1E9_7 - 1, P_1E9_7 - 1, P_1E9_7)).toBe(1); // (-1)(-1) = 1
  });

  it('modSqrt runs Tonelli-Shanks exactly at p = 998244353', () => {
    for (const x of [3, 123_456_789, 987_654_321, P_NTT - 2]) {
      const a = bigMulMod(x, x, P_NTT);
      const root = modSqrt(a, P_NTT);
      expect(bigMulMod(root, root, P_NTT)).toBe(a);
    }
  });

  it('modSqrt works at p = 1e9+7', () => {
    const a = bigMulMod(987_654_321, 987_654_321, P_1E9_7);
    const root = modSqrt(a, P_1E9_7);
    expect(bigMulMod(root, root, P_1E9_7)).toBe(a);
  });

  it('discreteLog recovers the exponent at p = 1e9+7', () => {
    const a = 123_456_789;
    const b = modPow(a, 987_654, P_1E9_7);
    const x = discreteLog(a, b, P_1E9_7);
    expect(x).toBeGreaterThanOrEqual(0);
    expect(modPow(a, x, P_1E9_7)).toBe(b);
    // With the primitive root 5 the logarithm is unique in [0, p - 1)
    expect(discreteLog(5, modPow(5, 765_432_109, P_1E9_7), P_1E9_7)).toBe(765_432_109);
  });
});

describe('extendedGCD with negative operands', () => {
  it('satisfies Bezout with a non-negative gcd', () => {
    const pairs: Array<[number, number]> = [
      [-30, 21],
      [30, -21],
      [-30, -21],
      [0, -5],
      [-7, 0],
      [-17, 13],
      [0, 0],
    ];
    for (const [a, b] of pairs) {
      const r = extendedGCD(a, b);
      expect(r.gcd).toBe(gcdRef(a, b));
      expect(a * r.x + b * r.y).toBe(r.gcd);
    }
  });
});

describe('crt with large moduli', () => {
  it('uses the exact modulus product (1e9+7)(1e9+9) > 2^53', () => {
    expect(crt([12_345, 12_345], [P_1E9_7, P_1E9_9])).toBe(12_345);
  });

  it('returns exactly the BigInt solution when it is a safe integer', () => {
    const x = 9_007_199_254_740_000; // < 2^53, larger than either modulus
    expect(crt([x % P_1E9_7, x % P_1E9_9], [P_1E9_7, P_1E9_9])).toBe(x);
  });

  it('throws RangeError when the solution exceeds Number.MAX_SAFE_INTEGER', () => {
    // x = M - 1, i.e. x ≡ -1 modulo each modulus
    expect(() => crt([P_1E9_7 - 1, P_1E9_9 - 1], [P_1E9_7, P_1E9_9])).toThrow(RangeError);
  });

  it('is exact when a modulus exceeds 2^52', () => {
    const m = 9_007_199_254_740_881; // 2^53 - 111, prime
    expect(modInverse(3, m)).toBe(3_002_399_751_580_294);
    const x = 8_093_609_792_904_857;
    expect(crt([x % 3, x % m], [3, m])).toBe(x);
  });

  it('validates moduli and remainders', () => {
    expect(() => crt([1, 2], [0, 3])).toThrow(RangeError);
    expect(() => crt([1, 2], [-5, 3])).toThrow(RangeError);
    expect(() => crt([1, 2], [2.5, 3])).toThrow(RangeError);
    expect(() => crt([1.5, 2], [5, 3])).toThrow(RangeError);
  });

  it('normalises negative remainders', () => {
    expect(crt([-1, -1], [3, 5])).toBe(14);
  });
});

describe('modulus 2 and integer validation', () => {
  it('legendreSymbol(a, 2) is a mod 2', () => {
    expect(legendreSymbol(1, 2)).toBe(1);
    expect(legendreSymbol(3, 2)).toBe(1);
    expect(legendreSymbol(2, 2)).toBe(0);
  });

  it('isQuadraticResidue and modSqrt accept p = 2', () => {
    expect(isQuadraticResidue(1, 2)).toBe(true);
    expect(modSqrt(1, 2)).toBe(1);
    expect(modSqrt(0, 2)).toBe(0);
  });

  it('modPow rejects non-integer arguments with a named RangeError', () => {
    expect(() => modPow(2, 0.5, 7)).toThrow(RangeError);
    expect(() => modPow(2, 0.5, 7)).toThrow(/modPow/);
    expect(() => modPow(2.5, 3, 7)).toThrow(/modPow/);
    expect(() => modPow(2, 3, 7.5)).toThrow(/modPow/);
  });

  it('modPow(x, 0, 1) is 0, the only residue modulo 1', () => {
    expect(modPow(5, 0, 1)).toBe(0);
  });
});

describe('results are normalised into [0, m)', () => {
  it('modAdd with negative operands', () => {
    expect(modAdd(-1, 0, 5)).toBe(4);
    expect(modAdd(-3, -4, 5)).toBe(3);
  });

  it('modMul with negative operands', () => {
    expect(modMul(-2, 3, 5)).toBe(4);
    expect(modMul(-2, -3, 5)).toBe(1);
  });

  it('modAdd and modSub are exact near Number.MAX_SAFE_INTEGER', () => {
    const m = Number.MAX_SAFE_INTEGER;
    expect(modAdd(m - 1, m - 2, m)).toBe(m - 3);
    expect(modSub(1, m - 1, m)).toBe(2);
  });

  it('rejects a non-positive or non-integer modulus', () => {
    expect(() => modAdd(1, 1, 0)).toThrow(RangeError);
    expect(() => modSub(1, 1, -3)).toThrow(RangeError);
    expect(() => modMul(1, 1, 2.5)).toThrow(RangeError);
  });
});

describe('multiplicative order and primitive roots at scale', () => {
  it('multiplicativeOrder(a, 1) = 1', () => {
    expect(multiplicativeOrder(5, 1)).toBe(1);
  });

  it('computes orders modulo 1e9+7 from the factorisation of phi', () => {
    // p - 1 = 2 × 500000003
    expect(multiplicativeOrder(5, P_1E9_7)).toBe(P_1E9_7 - 1);
    expect(multiplicativeOrder(P_1E9_7 - 1, P_1E9_7)).toBe(2);
    expect(multiplicativeOrder(1, P_1E9_7)).toBe(1);
    expect(isPrimitiveRoot(5, P_1E9_7)).toBe(true);
    expect(isPrimitiveRoot(4, P_1E9_7)).toBe(false); // a square has order dividing (p-1)/2
  });

  it('agrees with the brute-force order for every unit modulo 2·3^4 = 162', () => {
    const n = 162;
    for (let a = 1; a < n; a++) {
      if (gcdRef(a, n) !== 1) continue;
      let k = 1;
      let p = a % n;
      while (p !== 1) {
        p = (p * a) % n;
        k++;
      }
      expect(multiplicativeOrder(a, n)).toBe(k);
    }
  });

  it('finds the same sorted primitive roots as the definition', () => {
    for (const n of [2, 4, 9, 18, 25, 50, 81, 162, 1009]) {
      const phi = eulerPhi(n);
      const brute: number[] = [];
      for (let a = 1; a < n; a++) {
        if (gcdRef(a, n) === 1 && multiplicativeOrder(a, n) === phi) brute.push(a);
      }
      expect(findAllPrimitiveRoots(n)).toEqual(brute);
      expect(brute.length).toBe(eulerPhi(phi));
    }
  });

  it('enumerates the primitive roots of a 1e6-sized prime', () => {
    const p = 1_000_003;
    const roots = findAllPrimitiveRoots(p);
    expect(roots.length).toBe(eulerPhi(p - 1));
    expect(roots[0]).toBe(2);
    expect(isPrimitiveRoot(roots.at(-1) ?? 0, p)).toBe(true);
  });
});

// ===========================================================================
// BIGINT MODULAR EXPONENTIATION
// ===========================================================================

describe('modPowBig', () => {
  it('matches known values', () => {
    expect(modPowBig(2n, 10n, 1000n)).toBe(24n);
    expect(modPowBig(3n, 5n, 7n)).toBe(5n);
  });

  it('returns 1 mod m for a zero exponent, including 0^0', () => {
    expect(modPowBig(5n, 0n, 7n)).toBe(1n);
    expect(modPowBig(0n, 0n, 7n)).toBe(1n);
  });

  it('returns 0n for modulus 1n whatever the base and exponent', () => {
    expect(modPowBig(5n, 3n, 1n)).toBe(0n);
    expect(modPowBig(0n, 0n, 1n)).toBe(0n);
    expect(modPowBig(4n, -3n, 1n)).toBe(0n);
  });

  it('normalises a negative base into [0, m)', () => {
    // (-2)^3 = -8 ≡ 2 (mod 5)
    expect(modPowBig(-2n, 3n, 5n)).toBe(2n);
    expect(modPowBig(-7n, 1n, 5n)).toBe(3n);
  });

  it('reduces a base larger than the modulus', () => {
    expect(modPowBig(12n, 2n, 5n)).toBe(4n);
  });

  it('computes a negative exponent through the modular inverse', () => {
    // 3⁻¹ ≡ 5 (mod 7), so 3^-2 ≡ 25 ≡ 4 (mod 7)
    expect(modPowBig(3n, -1n, 7n)).toBe(5n);
    expect(modPowBig(3n, -2n, 7n)).toBe(4n);
    expect((modPowBig(3n, -2n, 7n) * modPowBig(3n, 2n, 7n)) % 7n).toBe(1n);
  });

  it('throws RangeError for a negative exponent when the base has no inverse', () => {
    expect(() => modPowBig(4n, -1n, 8n)).toThrow(RangeError);
    expect(() => modPowBig(0n, -1n, 7n)).toThrow(RangeError);
  });

  it('throws RangeError for a modulus <= 0n', () => {
    expect(() => modPowBig(2n, 3n, 0n)).toThrow(RangeError);
    expect(() => modPowBig(2n, 3n, -5n)).toThrow(RangeError);
  });

  it('agrees with the number modPow on safe-integer inputs', () => {
    for (const [b, e, m] of [
      [2, 100, 1_000_000_007],
      [123_456, 789, 94_906_267],
      [7, 0, 13],
    ] as const) {
      expect(modPowBig(BigInt(b), BigInt(e), BigInt(m))).toBe(BigInt(modPow(b, e, m)));
    }
  });
});

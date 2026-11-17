/**
 * Modular Arithmetic
 *
 * Comprehensive modular arithmetic operations:
 * - Modular exponentiation (number and bigint), inverse
 * - Chinese Remainder Theorem
 * - Euler's totient function φ(n)
 * - Primitive roots
 * - Quadratic residues and Legendre symbol
 * - Discrete logarithm
 *
 * @module number-theory/modular
 */

import { gcd } from './gcd';
import { isPrime, trialDivision } from './primes';

// ============================================================================
// INTERNAL HELPERS
// ============================================================================

/**
 * Largest modulus m for which (m - 1)² < 2^53, so a float64 product of two
 * residues is exact. Above it, products go through BigInt.
 */
const FLOAT_MUL_SAFE_MODULUS = 94_906_265;

function assertModulus(fn: string, m: number): void {
  if (!Number.isSafeInteger(m) || m <= 0) {
    throw new RangeError(`${fn}: Modulus must be a positive safe integer (got ${m})`);
  }
}

function assertSafeInteger(fn: string, name: string, value: number): void {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`${fn}: ${name} must be a safe integer (got ${value})`);
  }
}

/** Residue of a safe integer r in [0, m); `+ 0` turns a `-0` remainder into `0`. */
function normalize(r: number, m: number): number {
  const x = r % m;
  return x < 0 ? x + m : x + 0;
}

/** Exact (a × b) mod m for residues a, b in [0, m). */
function mulMod(a: number, b: number, m: number): number {
  if (m <= FLOAT_MUL_SAFE_MODULUS) return (a * b) % m;
  return Number((BigInt(a) * BigInt(b)) % BigInt(m));
}

// ============================================================================
// BASIC MODULAR OPERATIONS
// ============================================================================

/**
 * Modular addition: (a + b) mod m
 *
 * Exact for every safe-integer input; the result is always in [0, m).
 *
 * @param a - First operand (safe integer)
 * @param b - Second operand (safe integer)
 * @param m - Modulus (positive safe integer)
 * @returns (a + b) mod m in [0, m)
 * @throws RangeError if an argument is not a safe integer or m ≤ 0
 */
export function modAdd(a: number, b: number, m: number): number {
  assertModulus('modAdd', m);
  assertSafeInteger('modAdd', 'a', a);
  assertSafeInteger('modAdd', 'b', b);
  const ra = normalize(a, m);
  const rb = normalize(b, m);
  return ra >= m - rb ? ra - (m - rb) : ra + rb;
}

/**
 * Modular subtraction: (a - b) mod m
 *
 * Exact for every safe-integer input; the result is always in [0, m).
 *
 * @param a - First operand (safe integer)
 * @param b - Second operand (safe integer)
 * @param m - Modulus (positive safe integer)
 * @returns (a - b) mod m in [0, m)
 * @throws RangeError if an argument is not a safe integer or m ≤ 0
 */
export function modSub(a: number, b: number, m: number): number {
  assertModulus('modSub', m);
  assertSafeInteger('modSub', 'a', a);
  assertSafeInteger('modSub', 'b', b);
  const ra = normalize(a, m);
  const rb = normalize(b, m);
  return ra >= rb ? ra - rb : ra + (m - rb);
}

/**
 * Modular multiplication: (a × b) mod m
 *
 * Exact for every safe-integer input: products that could exceed 2^53 are
 * computed in BigInt. The result is always in [0, m).
 *
 * @param a - First operand (safe integer)
 * @param b - Second operand (safe integer)
 * @param m - Modulus (positive safe integer)
 * @returns (a × b) mod m in [0, m)
 * @throws RangeError if an argument is not a safe integer or m ≤ 0
 *
 * @example
 * modMul(123456789, 987654321, 1e9 + 7); // 259106859
 */
export function modMul(a: number, b: number, m: number): number {
  assertModulus('modMul', m);
  assertSafeInteger('modMul', 'a', a);
  assertSafeInteger('modMul', 'b', b);
  return mulMod(normalize(a, m), normalize(b, m), m);
}

/**
 * Modular exponentiation: (base^exp) mod m
 *
 * Uses binary exponentiation for efficiency
 * Time Complexity: O(log exp)
 *
 * @param base - Base (safe integer)
 * @param exp - Exponent (non-negative safe integer)
 * @param m - Modulus (positive safe integer)
 * @returns (base^exp) mod m in [0, m)
 * @throws RangeError if an argument is not a safe integer, exp < 0 or m ≤ 0
 *
 * @example
 * modPow(2, 10, 1000); // 24 (2^10 = 1024 ≡ 24 mod 1000)
 * modPow(3, 5, 7); // 5 (3^5 = 243 ≡ 5 mod 7)
 */
export function modPow(base: number, exp: number, m: number): number {
  assertSafeInteger('modPow', 'base', base);
  assertSafeInteger('modPow', 'exponent', exp);
  if (exp < 0) throw new RangeError('modPow: Exponent must be non-negative');
  assertModulus('modPow', m);

  let b = BigInt(normalize(base, m));
  let e = BigInt(exp);
  const mod = BigInt(m);
  let result = 1n % mod;

  while (e > 0n) {
    if (e & 1n) result = (result * b) % mod;
    e >>= 1n;
    b = (b * b) % mod;
  }

  return Number(result);
}

/**
 * Inverse of `a` modulo `m` (m ≥ 1) by the iterative extended Euclidean
 * algorithm, or null when gcd(a, m) ≠ 1.
 */
function modInverseBig(a: bigint, m: bigint): bigint | null {
  let [oldR, r] = [((a % m) + m) % m, m];
  let [oldS, s] = [1n, 0n];
  while (r !== 0n) {
    const q = oldR / r;
    [oldR, r] = [r, oldR - q * r];
    [oldS, s] = [s, oldS - q * s];
  }
  return oldR === 1n ? ((oldS % m) + m) % m : null;
}

/**
 * Modular exponentiation over bigint: (base^exponent) mod modulus
 *
 * Square-and-multiply, O(log |exponent|) multiplications. A negative base is
 * normalised into [0, modulus). A negative exponent raises the modular inverse
 * of the base to |exponent|. Not constant-time: it branches on exponent bits.
 *
 * @param base - Base (any bigint)
 * @param exponent - Exponent (any bigint; negative needs gcd(base, modulus) = 1)
 * @param modulus - Modulus (positive bigint); modulus 1n always gives 0n
 * @returns (base^exponent) mod modulus in [0, modulus)
 * @throws RangeError if modulus ≤ 0n, or if exponent < 0n and base has no
 * inverse modulo modulus
 *
 * @example
 * modPowBig(2n, 10n, 1000n); // 24n
 * modPowBig(3n, -1n, 7n); // 5n (3 × 5 = 15 ≡ 1 mod 7)
 */
export function modPowBig(base: bigint, exponent: bigint, modulus: bigint): bigint {
  if (modulus <= 0n) {
    throw new RangeError(`modPowBig: Modulus must be positive (got ${modulus})`);
  }
  if (modulus === 1n) return 0n;

  let b = ((base % modulus) + modulus) % modulus;
  let e = exponent;
  if (e < 0n) {
    const inverse = modInverseBig(b, modulus);
    if (inverse === null) {
      throw new RangeError(
        `modPowBig: ${base} has no inverse modulo ${modulus}, so exponent ${exponent} is undefined`,
      );
    }
    b = inverse;
    e = -e;
  }

  let result = 1n;
  while (e > 0n) {
    if (e & 1n) result = (result * b) % modulus;
    e >>= 1n;
    b = (b * b) % modulus;
  }
  return result;
}

/**
 * Extended Euclidean Algorithm
 *
 * Finds integers x, y such that ax + by = gcd(a, b), for operands of any sign.
 * The gcd is always non-negative. Iterative, so input size does not grow the
 * call stack.
 *
 * @param a - First number (safe integer)
 * @param b - Second number (safe integer)
 * @returns {gcd, x, y} where ax + by = gcd ≥ 0
 * @throws RangeError if an argument is not a safe integer
 *
 * @example
 * extendedGCD(30, 21); // {gcd: 3, x: -2, y: 3} (30×-2 + 21×3 = 3)
 * extendedGCD(-30, 21); // {gcd: 3, x: 2, y: 3} (-30×2 + 21×3 = 3)
 */
export function extendedGCD(
  a: number,
  b: number,
): { readonly gcd: number; readonly x: number; readonly y: number } {
  assertSafeInteger('extendedGCD', 'a', a);
  assertSafeInteger('extendedGCD', 'b', b);

  // Invariants: oldR = a·oldS + b·oldT and r = a·s + b·t.
  let [oldR, r] = [a, b];
  let [oldS, s] = [1, 0];
  let [oldT, t] = [0, 1];

  while (r !== 0) {
    // Math.trunc matches the truncating `%`, so oldR - q·r is the JS remainder.
    const q = Math.trunc(oldR / r);
    [oldR, r] = [r, oldR - q * r];
    [oldS, s] = [s, oldS - q * s];
    [oldT, t] = [t, oldT - q * t];
  }

  if (oldR < 0) return { gcd: -oldR, x: -oldS, y: -oldT };
  // `+ 0` keeps -0 out of the result
  return { gcd: oldR + 0, x: oldS + 0, y: oldT + 0 };
}

/**
 * Modular multiplicative inverse: finds x such that (a × x) ≡ 1 (mod m)
 *
 * Uses Extended Euclidean Algorithm
 * Time Complexity: O(log m)
 *
 * @param a - Number to invert
 * @param m - Modulus
 * @returns Inverse of a modulo m
 * @throws Error if gcd(a, m) ≠ 1
 *
 * @example
 * modInverse(3, 7); // 5 (3×5 = 15 ≡ 1 mod 7)
 * modInverse(10, 17); // 12 (10×12 = 120 ≡ 1 mod 17)
 */
export function modInverse(a: number, m: number): number {
  assertModulus('modInverse', m);
  assertSafeInteger('modInverse', 'a', a);

  a = normalize(a, m);
  const { gcd, x } = extendedGCD(a, m);

  if (gcd !== 1) {
    throw new Error(`modInverse: ${a} has no inverse modulo ${m} (gcd = ${gcd})`);
  }

  return normalize(x, m);
}

// ============================================================================
// CHINESE REMAINDER THEOREM
// ============================================================================

/**
 * Chinese Remainder Theorem (CRT)
 *
 * Solves system of congruences:
 *   x ≡ a₁ (mod m₁)
 *   x ≡ a₂ (mod m₂)
 *   ...
 *   x ≡ aₙ (mod mₙ)
 *
 * where m₁, m₂, ..., mₙ are pairwise coprime
 *
 * The product M and the solution are computed exactly in BigInt, so M may
 * exceed 2^53; the solution itself must fit in a safe integer.
 *
 * Time Complexity: O(n log M) where M = product of moduli
 *
 * @param remainders - Array of remainders [a₁, a₂, ..., aₙ] (safe integers, any sign)
 * @param moduli - Array of moduli [m₁, m₂, ..., mₙ] (positive safe integers)
 * @returns The unique solution x in [0, M) where M = m₁ × m₂ × ... × mₙ
 * @throws RangeError if a modulus or remainder is not a valid safe integer, or
 *   if x exceeds Number.MAX_SAFE_INTEGER
 *
 * @example
 * crt([2, 3, 2], [3, 5, 7]); // 23 (x ≡ 2 mod 3, x ≡ 3 mod 5, x ≡ 2 mod 7)
 */
export function crt(remainders: ReadonlyArray<number>, moduli: ReadonlyArray<number>): number {
  if (remainders.length !== moduli.length) {
    throw new Error('crt: remainders and moduli must have same length');
  }

  if (remainders.length === 0) {
    throw new Error('crt: Empty input');
  }

  for (const m of moduli) assertModulus('crt', m);
  for (const a of remainders) assertSafeInteger('crt', 'remainder', a);

  // Check pairwise coprimality
  for (let i = 0; i < moduli.length; i++) {
    for (let j = i + 1; j < moduli.length; j++) {
      const mi = moduli[i];
      const mj = moduli[j];
      if (mi !== undefined && mj !== undefined && gcd(mi, mj) !== 1) {
        throw new Error(`crt: Moduli must be pairwise coprime (gcd(${mi}, ${mj}) ≠ 1)`);
      }
    }
  }

  const bigM = moduli.reduce((prod, m) => prod * BigInt(m), 1n);
  let x = 0n;

  for (let i = 0; i < remainders.length; i++) {
    const ai = remainders[i];
    const mi = moduli[i];
    if (ai === undefined || mi === undefined) continue;

    const bigMi = BigInt(mi);
    const Mi = bigM / bigMi;
    const yi = BigInt(modInverse(Number(Mi % bigMi), mi));
    x = (x + BigInt(normalize(ai, mi)) * Mi * yi) % bigM;
  }

  if (x > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError(`crt: Solution ${x} exceeds Number.MAX_SAFE_INTEGER`);
  }
  return Number(x);
}

// ============================================================================
// EULER'S TOTIENT FUNCTION
// ============================================================================

/**
 * Euler's totient function φ(n)
 *
 * Counts integers k in 1 ≤ k ≤ n where gcd(k, n) = 1
 *
 * Uses prime factorization: φ(n) = n ∏(1 - 1/p) for prime p | n
 * Time Complexity: O(√n)
 *
 * @param n - Positive integer
 * @returns φ(n)
 *
 * @example
 * eulerPhi(9); // 6 (1,2,4,5,7,8 are coprime to 9)
 * eulerPhi(12); // 4 (1,5,7,11 are coprime to 12)
 */
export function eulerPhi(n: number): number {
  if (n <= 0 || !Number.isInteger(n)) {
    throw new Error('eulerPhi: n must be a positive integer');
  }

  if (n === 1) return 1;

  const { factors } = trialDivision(n);
  let result = n;

  for (const [prime] of factors) {
    result = (result * (prime - 1)) / prime;
  }

  return Math.floor(result);
}

/**
 * Euler's theorem: a^φ(n) ≡ 1 (mod n) for gcd(a, n) = 1
 *
 * Verifies Euler's theorem for given a and n
 *
 * @param a - Base
 * @param n - Modulus
 * @returns True if a^φ(n) ≡ 1 (mod n)
 */
export function verifyEulerTheorem(a: number, n: number): boolean {
  if (gcd(a, n) !== 1) return false;
  const phi = eulerPhi(n);
  return modPow(a, phi, n) === 1;
}

/**
 * Finds multiplicative order of a modulo n
 *
 * ord_n(a) = smallest k > 0 such that a^k ≡ 1 (mod n)
 *
 * The order divides φ(n): starting from φ(n), each prime factor q of φ(n) is
 * stripped while a^(order/q) ≡ 1. Cost: factoring φ(n) (O(√n)) plus
 * O(log² n) modular exponentiations.
 *
 * @param a - Base (safe integer, coprime to n)
 * @param n - Modulus (positive integer)
 * @returns Multiplicative order (1 for n = 1)
 *
 * @example
 * multiplicativeOrder(2, 7); // 3 (2^3 = 8 ≡ 1 mod 7)
 * multiplicativeOrder(3, 7); // 6 (3 is primitive root mod 7)
 */
export function multiplicativeOrder(a: number, n: number): number {
  assertSafeInteger('multiplicativeOrder', 'a', a);
  if (gcd(a, n) !== 1) {
    throw new Error('multiplicativeOrder: a and n must be coprime');
  }

  const phi = eulerPhi(n);
  if (n === 1) return 1;

  let order = phi;
  for (const q of primeFactorsOf(phi)) {
    while (order % q === 0 && modPow(a, order / q, n) === 1) {
      order /= q;
    }
  }
  return order;
}

/** Distinct prime factors of a positive integer (empty for 1). */
function primeFactorsOf(k: number): number[] {
  return k === 1 ? [] : [...trialDivision(k).factors.keys()];
}

/**
 * For a unit a mod n with φ(n) = phi whose distinct prime factors are
 * `phiPrimes`: a generates the unit group iff a^(phi/q) ≢ 1 for every q.
 */
function generatesUnits(
  a: number,
  n: number,
  phi: number,
  phiPrimes: ReadonlyArray<number>,
): boolean {
  return phiPrimes.every((q) => modPow(a, phi / q, n) !== 1);
}

// ============================================================================
// PRIMITIVE ROOTS
// ============================================================================

/**
 * Checks if a is a primitive root modulo n
 *
 * a is a primitive root mod n if ord_n(a) = φ(n)
 *
 * @param a - Candidate primitive root
 * @param n - Modulus
 * @returns True if a is a primitive root mod n
 *
 * @example
 * isPrimitiveRoot(3, 7); // true
 * isPrimitiveRoot(2, 7); // false
 */
export function isPrimitiveRoot(a: number, n: number): boolean {
  assertSafeInteger('isPrimitiveRoot', 'a', a);
  if (gcd(a, n) !== 1) return false;
  const phi = eulerPhi(n);
  return generatesUnits(a, n, phi, primeFactorsOf(phi));
}

/**
 * Finds all primitive roots modulo n
 *
 * Primitive roots exist for n = 1, 2, 4, p^k, 2p^k (p odd prime). Finds the
 * smallest root g, then lists g^k for every k in [1, φ(n)] with
 * gcd(k, φ(n)) = 1, which are exactly the φ(φ(n)) primitive roots. Cost:
 * O(φ(n) log n) after finding g.
 *
 * @param n - Modulus
 * @returns Primitive roots in [1, n), ascending (empty for n = 1, whose only
 *   residue is 0)
 *
 * @example
 * findAllPrimitiveRoots(7); // [3, 5]
 * findAllPrimitiveRoots(9); // [2, 5]
 */
export function findAllPrimitiveRoots(n: number): ReadonlyArray<number> {
  if (n === 1 || !hasPrimitiveRoot(n)) {
    return [];
  }

  const phi = eulerPhi(n);
  const phiPrimes = primeFactorsOf(phi);

  let g = 1;
  while (gcd(g, n) !== 1 || !generatesUnits(g, n, phi, phiPrimes)) {
    g++;
  }

  const roots: number[] = [];
  let power = g;
  for (let k = 1; k <= phi; k++) {
    if (gcd(k, phi) === 1) roots.push(power);
    power = mulMod(power, g, n);
  }

  return roots.sort((x, y) => x - y);
}

/**
 * Checks if n has primitive roots
 *
 * Primitive roots exist only for n = 1, 2, 4, p^k, 2p^k (p odd prime)
 *
 * @param n - Modulus
 * @returns True if primitive roots exist mod n
 */
export function hasPrimitiveRoot(n: number): boolean {
  if (n === 1 || n === 2 || n === 4) return true;

  // Check if n = p^k for odd prime p
  const { factors } = trialDivision(n);

  if (factors.size === 1) {
    const { value: firstEntry, done } = factors.entries().next();
    if (!done && firstEntry) {
      const [prime] = firstEntry;
      return prime !== 2;
    }
  }

  // Check if n = 2p^k for odd prime p
  if (factors.size === 2) {
    const iter = factors.entries();
    const { value: firstEntry } = iter.next();
    const { value: secondEntry } = iter.next();
    if (firstEntry && secondEntry) {
      const [p1, e1] = firstEntry;
      const [p2, e2] = secondEntry;
      if (p1 === 2 && e1 === 1 && p2 !== 2) return true;
      if (p2 === 2 && e2 === 1 && p1 !== 2) return true;
    }
  }

  return false;
}

// ============================================================================
// QUADRATIC RESIDUES
// ============================================================================

/**
 * Checks if a is a quadratic residue modulo p
 *
 * a is a QR mod p if ∃x: x² ≡ a (mod p)
 *
 * @param a - Number to test
 * @param p - Prime modulus
 * @returns True if a is a quadratic residue mod p
 *
 * @example
 * isQuadraticResidue(4, 7); // true (2² ≡ 4 mod 7)
 * isQuadraticResidue(3, 7); // false
 */
export function isQuadraticResidue(a: number, p: number): boolean {
  if (!isPrime(p)) throw new Error('isQuadraticResidue: p must be prime');

  a = ((a % p) + p) % p;
  if (a === 0) return true;

  return legendreSymbol(a, p) === 1;
}

/**
 * Legendre symbol (a/p)
 *
 * Returns:
 *   1 if a is QR mod p
 *  -1 if a is QNR mod p
 *   0 if p | a
 *
 * Uses Euler's criterion: (a/p) ≡ a^((p-1)/2) (mod p) for odd p. For p = 2
 * every unit is a square, so (a/2) = a mod 2.
 *
 * @param a - Numerator
 * @param p - Prime denominator
 * @returns Legendre symbol value
 *
 * @example
 * legendreSymbol(4, 7); // 1
 * legendreSymbol(3, 7); // -1
 */
export function legendreSymbol(a: number, p: number): -1 | 0 | 1 {
  if (!isPrime(p)) throw new Error('legendreSymbol: p must be prime');
  assertSafeInteger('legendreSymbol', 'a', a);

  a = normalize(a, p);
  if (a === 0) return 0;
  if (p === 2) return 1;

  const result = modPow(a, (p - 1) / 2, p);
  return result === 1 ? 1 : -1;
}

/**
 * Jacobi symbol (a/n) - generalization of Legendre symbol
 *
 * Computed using quadratic reciprocity
 *
 * @param a - Numerator
 * @param n - Odd denominator
 * @returns Jacobi symbol value
 */
export function jacobiSymbol(a: number, n: number): -1 | 0 | 1 {
  if (n <= 0 || n % 2 === 0) {
    throw new Error('jacobiSymbol: n must be odd and positive');
  }

  a = ((a % n) + n) % n;
  let result = 1;

  while (a !== 0) {
    while (a % 2 === 0) {
      a /= 2;
      if (n % 8 === 3 || n % 8 === 5) {
        result = -result;
      }
    }

    [a, n] = [n, a];

    if (a % 4 === 3 && n % 4 === 3) {
      result = -result;
    }

    a = a % n;
  }

  return n === 1 ? (result as -1 | 0 | 1) : 0;
}

/**
 * Tonelli-Shanks algorithm for modular square root
 *
 * Finds x such that x² ≡ a (mod p) for prime p
 *
 * Every product is exact (see modMul), so any prime p up to 2^53 works.
 *
 * @param a - Number to find square root of
 * @param p - Prime modulus
 * @returns Square root modulo p (0 for a ≡ 0)
 * @throws Error if a is not a quadratic residue
 *
 * @example
 * modSqrt(4, 7); // 2 (or 5, both valid)
 */
export function modSqrt(a: number, p: number): number {
  if (!isPrime(p)) throw new Error('modSqrt: p must be prime');
  assertSafeInteger('modSqrt', 'a', a);

  a = normalize(a, p);
  // 0 is its own root; modulo 2 every residue is its own square.
  if (a === 0 || p === 2) return a;

  if (legendreSymbol(a, p) !== 1) {
    throw new Error(`modSqrt: ${a} is not a quadratic residue mod ${p}`);
  }

  // Special case p ≡ 3 (mod 4)
  if (p % 4 === 3) {
    return modPow(a, (p + 1) / 4, p);
  }

  // Tonelli-Shanks for general case
  // Find Q, S such that p - 1 = Q × 2^S with Q odd
  let Q = p - 1;
  let S = 0;
  while (Q % 2 === 0) {
    Q /= 2;
    S++;
  }

  // Find quadratic non-residue z
  let z = 2;
  while (legendreSymbol(z, p) !== -1) {
    z++;
  }

  let M = S;
  let c = modPow(z, Q, p);
  let t = modPow(a, Q, p);
  let R = modPow(a, (Q + 1) / 2, p);

  let maxIter = 1000;
  while (maxIter-- > 0) {
    if (t === 0) return 0;
    if (t === 1) return R;

    // Find least i such that t^(2^i) = 1
    let i = 1;
    let temp = mulMod(t, t, p);
    while (temp !== 1) {
      temp = mulMod(temp, temp, p);
      i++;
    }

    const b = modPow(c, 2 ** (M - i - 1), p);
    M = i;
    c = mulMod(b, b, p);
    t = mulMod(t, c, p);
    R = mulMod(R, b, p);
  }
  throw new Error('modSqrt: Tonelli-Shanks failed to converge');
}

// ============================================================================
// DISCRETE LOGARITHM
// ============================================================================

/**
 * Baby-step giant-step algorithm for discrete logarithm
 *
 * Finds x such that a^x ≡ b (mod p) where a is a primitive root
 *
 * Time Complexity: O(√p)
 * Space Complexity: O(√p)
 *
 * @param a - Base (primitive root)
 * @param b - Target
 * @param p - Prime modulus
 * @returns x such that a^x ≡ b (mod p), or -1 if no solution
 *
 * @example
 * discreteLog(3, 13, 17); // 4 (3^4 ≡ 13 mod 17)
 */
export function discreteLog(a: number, b: number, p: number): number {
  if (!isPrime(p)) throw new Error('discreteLog: p must be prime');

  assertSafeInteger('discreteLog', 'a', a);
  assertSafeInteger('discreteLog', 'b', b);
  a = normalize(a, p);
  b = normalize(b, p);

  const m = Math.ceil(Math.sqrt(p));

  // Baby step: compute a^j for j = 0, 1, ..., m-1
  const table = new Map<number, number>();
  let power = 1;

  for (let j = 0; j < m; j++) {
    table.set(power, j);
    power = mulMod(power, a, p);
  }

  // Giant step: compute b * (a^-m)^i for i = 0, 1, ...
  const factor = modPow(modInverse(a, p), m, p);
  let gamma = b;

  for (let i = 0; i < m; i++) {
    if (table.has(gamma)) {
      const j = table.get(gamma);
      if (j !== undefined) {
        return i * m + j;
      }
    }
    gamma = mulMod(gamma, factor, p);
  }

  return -1; // No solution found
}

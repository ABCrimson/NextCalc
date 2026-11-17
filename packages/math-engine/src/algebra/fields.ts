/**
 * Field Theory Operations
 *
 * Provides comprehensive field theory functionality including:
 * - Field axiom verification
 * - Finite fields (Galois fields)
 * - Field extensions Q(√2), Q(√-1), etc.
 * - Minimal polynomials
 * - Splitting fields
 * - Galois theory foundations
 *
 * @module algebra/fields
 */

import { isPrime, modPow } from '../number-theory';
import type { Polynomial } from './rings';
import { evaluatePolynomial, verifyRingAxioms } from './rings';

/**
 * Field element type
 */
export type FieldElement = number | { readonly num: number; readonly denom: number };

/**
 * Binary operation on field elements
 */
export type FieldOperation<T extends FieldElement> = (a: T, b: T) => T;

/**
 * Abstract field interface
 *
 * A field (F, +, ·) is a commutative ring where every nonzero element has a multiplicative inverse
 */
export interface Field<T extends FieldElement> {
  /** Field elements, enumerated lazily; every iteration restarts from the first element */
  readonly elements: Iterable<T>;
  /** Number of elements in the field */
  readonly order: number;
  /** Addition operation */
  readonly add: FieldOperation<T>;
  /** Multiplication operation */
  readonly multiply: FieldOperation<T>;
  /** Additive identity (zero) */
  readonly zero: T;
  /** Multiplicative identity (one) */
  readonly one: T;
  /** Additive inverse function */
  readonly negate: (element: T) => T;
  /** Multiplicative inverse function */
  readonly invert: (element: T) => T;
  /** Field name */
  readonly name: string;
  /** Characteristic (0 for infinite fields, p for F_p) */
  readonly characteristic: number;
}

// ============================================================================
// FIELD AXIOM VERIFICATION
// ============================================================================

/**
 * Verifies if a set with operations forms a valid field
 *
 * A field must satisfy:
 * 1. All ring axioms (checked by {@link verifyRingAxioms})
 * 2. `one` is a multiplicative identity and differs from `zero`
 * 3. Multiplication is commutative
 * 4. Every nonzero element has a multiplicative inverse
 *
 * @param elements - Set of elements
 * @param add - Addition operation
 * @param multiply - Multiplication operation
 * @param zero - Additive identity
 * @param one - Multiplicative identity
 * @param negate - Additive inverse
 * @param invert - Multiplicative inverse
 * @returns Verification result
 *
 * @example
 * const result = verifyFieldAxioms(
 *   [0, 1, 2, 3, 4],
 *   (a, b) => (a + b) % 5,
 *   (a, b) => (a * b) % 5,
 *   0,
 *   1,
 *   (a) => (5 - a) % 5,
 *   (a) => modInverse(a, 5)
 * );
 * console.log(result.isField); // true (F_5)
 */
export function verifyFieldAxioms<T extends FieldElement>(
  elements: ReadonlyArray<T>,
  add: FieldOperation<T>,
  multiply: FieldOperation<T>,
  zero: T,
  one: T,
  negate: (element: T) => T,
  invert: (element: T) => T,
): {
  readonly isField: boolean;
  readonly ringAxiomsValid: boolean;
  readonly multiplicativeIdentityValid: boolean;
  readonly multiplicativeCommutative: boolean;
  readonly hasInverses: boolean;
  readonly errors: ReadonlyArray<string>;
} {
  const ring = verifyRingAxioms(elements, add, multiply, zero, negate);
  const ringAxiomsValid = ring.isRing;
  const errors: string[] = [...ring.errors];

  // Check that `one` is a multiplicative identity distinct from zero
  let multiplicativeIdentityValid = elements.includes(one) && one !== zero;
  if (!multiplicativeIdentityValid) {
    errors.push(`Multiplicative identity ${String(one)} must be a nonzero element`);
  } else {
    for (const a of elements) {
      if (multiply(a, one) !== a || multiply(one, a) !== a) {
        multiplicativeIdentityValid = false;
        errors.push(`Multiplicative identity fails: ${String(a)} * ${String(one)} ≠ ${String(a)}`);
        break;
      }
    }
  }

  // Check multiplication commutativity
  let multiplicativeCommutative = true;
  for (const a of elements) {
    for (const b of elements) {
      if (multiply(a, b) !== multiply(b, a)) {
        multiplicativeCommutative = false;
        errors.push(
          `Multiplication not commutative: ${String(a)} * ${String(b)} ≠ ${String(b)} * ${String(a)}`,
        );
        break;
      }
    }
    if (!multiplicativeCommutative) break;
  }

  // Check multiplicative inverses for nonzero elements
  let hasInverses = true;
  for (const a of elements) {
    if (a === zero) continue;

    try {
      const inv = invert(a);
      if (!elements.includes(inv)) {
        hasInverses = false;
        errors.push(`Inverse of ${String(a)} is ${String(inv)}, not in field`);
        break;
      }

      if (multiply(a, inv) !== one) {
        hasInverses = false;
        errors.push(`Inverse fails: ${String(a)} * ${String(inv)} ≠ 1`);
        break;
      }
    } catch {
      hasInverses = false;
      errors.push(`No inverse for ${String(a)}`);
      break;
    }
  }

  return {
    isField:
      ringAxiomsValid && multiplicativeIdentityValid && multiplicativeCommutative && hasInverses,
    ringAxiomsValid,
    multiplicativeIdentityValid,
    multiplicativeCommutative,
    hasInverses,
    errors,
  };
}

// ============================================================================
// FINITE FIELDS (GALOIS FIELDS)
// ============================================================================

/**
 * Computes modular multiplicative inverse using Extended Euclidean Algorithm
 *
 * Finds x such that a*x ≡ 1 (mod m)
 *
 * @param a - Number to invert
 * @param m - Modulus
 * @returns Multiplicative inverse modulo m
 * @throws Error if gcd(a, m) ≠ 1
 *
 * @example
 * modInverse(3, 7); // 5 (because 3*5 = 15 ≡ 1 mod 7)
 */
export function modInverse(a: number, m: number): number {
  if (!Number.isInteger(a) || !Number.isInteger(m)) {
    throw new Error('modInverse: Arguments must be integers');
  }

  a = ((a % m) + m) % m;

  // Extended Euclidean Algorithm
  let [old_r, r] = [a, m];
  let [old_s, s] = [1, 0];

  while (r !== 0) {
    const quotient = Math.floor(old_r / r);
    [old_r, r] = [r, old_r - quotient * r];
    [old_s, s] = [s, old_s - quotient * s];
  }

  if (old_r !== 1) {
    throw new Error(`modInverse: ${a} has no inverse modulo ${m}`);
  }

  return ((old_s % m) + m) % m;
}

/**
 * Largest modulus whose products stay exact in double arithmetic:
 * floor(sqrt(2^53)) = 94906265, so (p - 1)² < 2^53 for every p up to it.
 */
const MAX_EXACT_NUMBER_MODULUS = 94906265;

/**
 * Computes (a · b) mod p exactly for non-negative integers a, b < p.
 *
 * Plain Number arithmetic while p ≤ 94906265; BigInt beyond, because a · b can then exceed 2^53.
 */
function mulMod(a: number, b: number, p: number): number {
  if (p <= MAX_EXACT_NUMBER_MODULUS) return (a * b) % p;
  return Number((BigInt(a) * BigInt(b)) % BigInt(p));
}

/**
 * Creates a finite field F_p (integers modulo prime p)
 *
 * F_p is a field if and only if p is prime
 *
 * Properties:
 * - Order: p (`order`)
 * - Characteristic: p
 * - All nonzero elements form cyclic multiplicative group
 * - `elements` is a lazy iterable over 0..p-1, so construction is O(1) in p
 * - Multiplication is exact for every p (BigInt once p exceeds 94906265)
 *
 * @param p - Prime modulus
 * @returns Finite field F_p
 *
 * @example
 * const f5 = createFiniteField(5);
 * console.log(f5.multiply(2, 3)); // 1 (2*3 mod 5)
 * console.log(f5.invert(2)); // 3 (2*3 ≡ 1 mod 5)
 * console.log(f5.order); // 5
 * console.log([...f5.elements]); // [0, 1, 2, 3, 4]
 */
export function createFiniteField(p: number): Field<number> {
  if (p <= 1 || !Number.isInteger(p) || !isPrime(p)) {
    throw new Error('createFiniteField: p must be a prime number');
  }

  const elements: Iterable<number> = {
    *[Symbol.iterator]() {
      for (let i = 0; i < p; i++) yield i;
    },
  };

  return {
    elements,
    order: p,
    add: (a, b) => (a + b) % p,
    multiply: (a, b) => mulMod(a, b, p),
    zero: 0,
    one: 1,
    negate: (a) => (p - a) % p,
    invert: (a) => {
      if (a === 0) throw new Error('Cannot invert zero');
      return modInverse(a, p);
    },
    name: `F_${p}`,
    characteristic: p,
  };
}

/**
 * Checks if a number is a primitive root modulo p
 *
 * g is a primitive root mod p if ord(g) = p-1 in the multiplicative group
 *
 * @param g - Candidate primitive root
 * @param p - Prime modulus
 * @returns True if g is a primitive root mod p
 */
export function isPrimitiveRoot(g: number, p: number): boolean {
  if (!isPrime(p)) return false;

  g = g % p;
  if (g === 0) return false;

  // Check if g^((p-1)/q) ≢ 1 (mod p) for all prime divisors q of p-1
  const primeFactors = new Set<number>();
  let n = p - 1;

  for (let i = 2; i * i <= n; i++) {
    while (n % i === 0) {
      primeFactors.add(i);
      n /= i;
    }
  }
  if (n > 1) primeFactors.add(n);

  for (const q of primeFactors) {
    if (modPow(g, (p - 1) / q, p) === 1) {
      return false;
    }
  }

  return true;
}

/**
 * Finds a primitive root modulo p
 *
 * A primitive root generates the multiplicative group (F_p)*
 *
 * @param p - Prime modulus
 * @returns A primitive root modulo p
 *
 * @example
 * findPrimitiveRoot(7); // 3 (or 5)
 */
export function findPrimitiveRoot(p: number): number {
  if (!isPrime(p)) {
    throw new Error('findPrimitiveRoot: p must be prime');
  }

  for (let g = 2; g < p; g++) {
    if (isPrimitiveRoot(g, p)) {
      return g;
    }
  }

  throw new Error('findPrimitiveRoot: No primitive root found (should not happen for prime p)');
}

// ============================================================================
// FIELD EXTENSIONS
// ============================================================================

/**
 * Element of field extension Q(√d) = {a + b√d : a, b ∈ Q}
 */
export interface QuadraticExtensionElement {
  readonly a: number; // Rational part
  readonly b: number; // √d coefficient
  readonly d: number; // The √d being adjoined
}

/**
 * Creates element in Q(√d)
 *
 * @param a - Rational part
 * @param b - Coefficient of √d
 * @param d - The number under the square root
 * @returns Element a + b√d
 */
export function quadraticElement(a: number, b: number, d: number): QuadraticExtensionElement {
  return { a, b, d };
}

/**
 * Field operations for Q(√d)
 *
 * Provides arithmetic in quadratic extensions of Q
 */
export function createQuadraticExtensionOps(d: number): {
  readonly add: (
    x: QuadraticExtensionElement,
    y: QuadraticExtensionElement,
  ) => QuadraticExtensionElement;
  readonly multiply: (
    x: QuadraticExtensionElement,
    y: QuadraticExtensionElement,
  ) => QuadraticExtensionElement;
  readonly negate: (x: QuadraticExtensionElement) => QuadraticExtensionElement;
  readonly invert: (x: QuadraticExtensionElement) => QuadraticExtensionElement;
  readonly zero: QuadraticExtensionElement;
  readonly one: QuadraticExtensionElement;
  readonly toString: (x: QuadraticExtensionElement) => string;
} {
  return {
    add: (x, y) => {
      if (x.d !== d || y.d !== d) {
        throw new Error('Cannot add elements from different extensions');
      }
      return quadraticElement(x.a + y.a, x.b + y.b, d);
    },

    multiply: (x, y) => {
      if (x.d !== d || y.d !== d) {
        throw new Error('Cannot multiply elements from different extensions');
      }
      // (a + b√d)(c + e√d) = (ac + bde) + (ae + bc)√d
      return quadraticElement(x.a * y.a + x.b * y.b * d, x.a * y.b + x.b * y.a, d);
    },

    negate: (x) => quadraticElement(-x.a, -x.b, d),

    invert: (x) => {
      if (x.a === 0 && x.b === 0) {
        throw new Error('Cannot invert zero');
      }
      // 1/(a + b√d) = (a - b√d)/(a² - b²d)
      const norm = x.a * x.a - x.b * x.b * d;
      if (norm === 0) {
        throw new Error('Element has zero norm, not invertible');
      }
      return quadraticElement(x.a / norm, -x.b / norm, d);
    },

    zero: quadraticElement(0, 0, d),
    one: quadraticElement(1, 0, d),

    toString: (x) => {
      if (x.b === 0) return String(x.a);
      if (x.a === 0) return `${x.b}√${x.d}`;
      const sign = x.b > 0 ? '+' : '-';
      return `${x.a} ${sign} ${Math.abs(x.b)}√${x.d}`;
    },
  };
}

// ============================================================================
// MINIMAL POLYNOMIALS
// ============================================================================

/**
 * Computes minimal polynomial of √d over Q
 *
 * The minimal polynomial is the monic polynomial of smallest degree with rational
 * coefficients that has √d as a root
 *
 * For √d: x² - d (if d is not a perfect square)
 *
 * @param d - The number under square root
 * @returns Minimal polynomial coefficients [constant, x, x², ...]
 *
 * @example
 * minimalPolynomialSqrt(2); // [-2, 0, 1] (x² - 2)
 */
export function minimalPolynomialSqrt(d: number): Polynomial {
  const sqrt = Math.sqrt(d);
  if (Number.isInteger(sqrt)) {
    // d is a perfect square, √d is rational
    return [-sqrt, 1]; // x - √d
  }

  return [-d, 0, 1]; // x² - d
}

/**
 * Outcome of an irreducibility test over Q.
 * - `irreducible`: proven irreducible
 * - `reducible`: a factorisation (zero or rational root) was found
 * - `unknown`: non-integer coefficients with no rational root found, or degree ≥ 4 with no rational
 *   root and no Eisenstein prime; neither proven nor refuted
 */
export type IrreducibilityStatus = 'irreducible' | 'reducible' | 'unknown';

/**
 * Tests irreducibility over Q with a definitive three-state result.
 *
 * - Degree ≤ 1: irreducible.
 * - Zero constant term (degree ≥ 2): x divides the polynomial, so it is reducible.
 * - Rational root (rational root theorem): reducible.
 * - Integer-coefficient polynomials of degree 2 or 3 without a rational root: irreducible
 *   (a reducible polynomial of degree 2 or 3 has a linear factor).
 * - Non-integer coefficients without a rational root found: `unknown`, since the rational root
 *   theorem needs integer coefficients (x² - 1/4 has the roots ±1/2).
 * - Degree ≥ 4: irreducible when Eisenstein's criterion holds for some prime;
 *   otherwise `unknown`, since a quartic such as (x² + 1)² has no rational root yet factors.
 *
 * @param poly - Coefficients in ascending order of degree
 * @returns `irreducible`, `reducible` or `unknown`
 *
 * @example
 * irreducibilityStatus([-2, 0, 1]); // 'irreducible' (x² - 2)
 * irreducibilityStatus([0, 2, 0, 1]); // 'reducible' (x³ + 2x = x(x² + 2))
 * irreducibilityStatus([1, 0, 2, 0, 1]); // 'unknown' ((x² + 1)² has no rational root)
 */
export function irreducibilityStatus(poly: Polynomial): IrreducibilityStatus {
  if (poly.length <= 2) return 'irreducible';

  const a0 = poly[0] ?? 0;
  if (a0 === 0) return 'reducible';

  const integral = poly.every((c) => Number.isInteger(c));

  const an = poly[poly.length - 1] ?? 1;

  // Potential rational roots are ±(divisors of a0)/(divisors of an)
  const divisorsA0 = getDivisors(Math.abs(a0));
  const divisorsAn = getDivisors(Math.abs(an));

  for (const p of divisorsA0) {
    for (const q of divisorsAn) {
      for (const sign of [1, -1]) {
        const candidate = (sign * p) / q;
        if (Math.abs(evaluatePolynomial(poly, candidate)) < 1e-10) {
          return 'reducible';
        }
      }
    }
  }

  if (!integral) return 'unknown';

  if (poly.length <= 4) return 'irreducible';

  return hasEisensteinPrime(poly) ? 'irreducible' : 'unknown';
}

/**
 * Eisenstein's criterion: a prime p dividing every coefficient except the leading one,
 * not dividing the leading coefficient, with p² not dividing the constant term.
 */
function hasEisensteinPrime(poly: Polynomial): boolean {
  if (!poly.every((c) => Number.isInteger(c))) return false;
  const lead = poly[poly.length - 1] ?? 0;
  const a0 = Math.abs(poly[0] ?? 0);
  for (const p of getDivisors(a0)) {
    if (p < 2 || !isPrime(p)) continue;
    if (lead % p === 0 || a0 % (p * p) === 0) continue;
    if (poly.slice(0, -1).every((c) => c % p === 0)) return true;
  }
  return false;
}

/**
 * Checks whether a polynomial is irreducible over Q as far as it can be decided
 * here: `false` when a factorisation is found, `true` otherwise.
 *
 * The `true` answer is definitive for integer-coefficient polynomials of degree ≤ 3 and for degree ≥ 4 polynomials that
 * satisfy Eisenstein's criterion. For other polynomials of degree ≥ 4 it only means
 * "no rational root"; use `irreducibilityStatus` to tell proven from undecided.
 *
 * @param poly - Polynomial to check
 * @returns False if reducible; true if irreducible or undecided
 *
 * @example
 * isIrreducible([-2, 0, 1]); // true (x² - 2)
 * isIrreducible([-1, 0, 1]); // false (x² - 1 = (x-1)(x+1))
 * isIrreducible([0, 2, 0, 1]); // false (x³ + 2x = x(x² + 2))
 */
export function isIrreducible(poly: Polynomial): boolean {
  return irreducibilityStatus(poly) !== 'reducible';
}

/**
 * Gets all divisors of a number
 */
function getDivisors(n: number): number[] {
  if (n === 0) return [1];
  n = Math.abs(Math.floor(n));

  const divisors: number[] = [];
  for (let i = 1; i * i <= n; i++) {
    if (n % i === 0) {
      divisors.push(i);
      if (i !== n / i) {
        divisors.push(n / i);
      }
    }
  }

  return divisors.sort((a, b) => a - b);
}

// ============================================================================
// SPLITTING FIELDS
// ============================================================================

/**
 * Reduces integer coefficients into [0, p) and drops leading zero coefficients
 */
function reduceModP(poly: Polynomial, p: number): number[] {
  const reduced = poly.map((c) => ((c % p) + p) % p);
  while (reduced.length > 1 && reduced[reduced.length - 1] === 0) {
    reduced.pop();
  }
  return reduced.length > 0 ? reduced : [0];
}

/**
 * Evaluates a polynomial at x modulo p with Horner's method (exact integer arithmetic,
 * BigInt-backed products once p exceeds 94906265)
 */
function evaluateModP(poly: ReadonlyArray<number>, x: number, p: number): number {
  let acc = 0;
  for (let i = poly.length - 1; i >= 0; i--) {
    acc = (mulMod(acc, x, p) + (poly[i] ?? 0)) % p;
  }
  return acc;
}

/**
 * Divides a polynomial by (x - r) modulo p (synthetic division, exact for every p), dropping the
 * remainder
 */
function divideByLinearModP(poly: ReadonlyArray<number>, r: number, p: number): number[] {
  const quotient = new Array<number>(poly.length - 1).fill(0);
  let carry = 0;
  for (let i = poly.length - 1; i >= 1; i--) {
    carry = (mulMod(carry, r, p) + (poly[i] ?? 0)) % p;
    quotient[i - 1] = carry;
  }
  return quotient;
}

/**
 * Returns the finite field's characteristic, rejecting fields without one
 */
function finiteCharacteristic(field: Field<number>): number {
  const p = field.characteristic;
  if (!Number.isInteger(p) || p < 2) {
    throw new Error('Finite-field root finding needs a field of prime characteristic');
  }
  return p;
}

/**
 * Finds the distinct roots of a polynomial over a prime field F_p
 *
 * Integer coefficients are reduced modulo p and every element is tested
 * with Horner's method modulo p (brute force, O(p) per call).
 *
 * @param poly - Polynomial coefficients (integers)
 * @param field - Finite field F_p
 * @returns Distinct roots in the field, in element order
 *
 * @example
 * const f5 = createFiniteField(5);
 * findRootsFiniteField([-4, 0, 1], f5); // [2, 3] (x² - 4 in F_5)
 */
export function findRootsFiniteField(
  poly: Polynomial,
  field: Field<number>,
): ReadonlyArray<number> {
  const p = finiteCharacteristic(field);
  const reduced = reduceModP(poly, p);

  const roots: number[] = [];
  for (const x of field.elements) {
    if (evaluateModP(reduced, x, p) === 0) roots.push(x);
  }
  return roots;
}

/**
 * Computes degree of field extension [K:F]
 *
 * For a simple extension K = F(α) where α has minimal polynomial of degree n,
 * [K:F] = n
 *
 * @param minimalPoly - Minimal polynomial of the adjoined element
 * @returns Degree of extension
 */
export function extensionDegree(minimalPoly: Polynomial): number {
  return minimalPoly.length - 1;
}

/**
 * Checks whether a polynomial splits into linear factors over a prime field F_p
 *
 * The coefficients are reduced modulo p; the polynomial splits when its roots,
 * counted with multiplicity (by repeated synthetic division by x - r mod p),
 * number deg(poly mod p). This tests that F_p contains every root; it does not
 * test minimality of the field.
 *
 * @param poly - Polynomial coefficients (integers)
 * @param field - Finite field F_p
 * @returns True if the polynomial factors into linear factors over the field
 */
export function isSplittingField(poly: Polynomial, field: Field<number>): boolean {
  const p = finiteCharacteristic(field);
  let remaining = reduceModP(poly, p);
  const degree = remaining.length - 1;

  let rootCount = 0;
  for (const r of field.elements) {
    while (remaining.length > 1 && evaluateModP(remaining, r, p) === 0) {
      remaining = divideByLinearModP(remaining, r, p);
      rootCount++;
    }
  }

  return rootCount === degree;
}

// ============================================================================
// GALOIS THEORY FOUNDATIONS
// ============================================================================

/**
 * Field automorphism: bijective field homomorphism from field to itself
 */
export type FieldAutomorphism<T extends FieldElement> = (x: T) => T;

/**
 * Computes the Galois group of a field extension (simplified for finite fields)
 *
 * For an extension of order q^n over a base of order q, the Galois group is cyclic of order n
 * generated by Frobenius x ↦ x^q. The degree n is found by repeated integer multiplication of
 * `base.order`, never through logarithms.
 *
 * @param extension - Extended field
 * @param base - Base field
 * @returns Array of automorphisms (simplified representation)
 * @throws RangeError if the characteristics differ or `extension.order` is not a power of
 *   `base.order`
 */
export function galoisGroupFiniteField(
  extension: Field<number>,
  base: Field<number>,
): ReadonlyArray<string> {
  // Gal(F_(q^n) / F_q) is generated by the Frobenius automorphism φ(x) = x^q and has order n
  const q = base.order;

  if (
    extension.characteristic !== base.characteristic ||
    !Number.isInteger(q) ||
    q < 2 ||
    !Number.isInteger(extension.order)
  ) {
    throw new RangeError('Extension is not a valid extension of base');
  }

  let n = 0;
  for (let power = 1; power < extension.order; power *= q) n++;
  if (q ** n !== extension.order) {
    throw new RangeError('Extension is not a valid extension of base');
  }

  const automorphisms: string[] = [];
  for (let i = 0; i < n; i++) {
    automorphisms.push(`φ^${i}(x) = x^${q ** i}`);
  }

  return automorphisms;
}

/**
 * Checks if an extension is Galois
 *
 * An extension is Galois if it's normal and separable
 * For finite fields, all extensions are Galois
 *
 * @param extension - Extended field
 * @param base - Base field
 * @returns True if extension is Galois
 */
export function isGaloisExtension(extension: Field<number>, base: Field<number>): boolean {
  // All finite field extensions are Galois
  return (
    extension.characteristic === base.characteristic &&
    extension.order >= base.order &&
    extension.order % base.order === 0
  );
}

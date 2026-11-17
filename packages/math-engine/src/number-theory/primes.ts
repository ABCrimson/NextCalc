/**
 * Prime Number Theory
 *
 * Comprehensive prime number operations:
 * - Prime generation (Sieve of Eratosthenes, Sieve of Atkin)
 * - Primality testing (trial division and deterministic Miller-Rabin)
 * - Prime factorization (Trial division, Pollard's rho)
 * - Prime counting function π(x)
 * - Goldbach conjecture verification
 * - Twin primes, prime gaps
 *
 * @module number-theory/primes
 */

/**
 * Prime factorization result
 */
export interface PrimeFactorization {
  /** Prime factors and their exponents: Map<prime, exponent> */
  readonly factors: ReadonlyMap<number, number>;
  /** Original number */
  readonly n: number;
}

// ============================================================================
// PRIMALITY TESTING
// ============================================================================

/**
 * Deterministic primality test using trial division
 *
 * Time Complexity: O(√n)
 * Space Complexity: O(1)
 *
 * Suitable for small numbers (n < 10^9)
 *
 * @param n - Number to test
 * @returns True if n is prime
 *
 * @example
 * isPrime(17); // true
 * isPrime(18); // false
 * isPrime(2); // true
 */
export function isPrime(n: number): boolean {
  if (!Number.isInteger(n) || n < 2) return false;
  if (n === 2 || n === 3) return true;
  if (n % 2 === 0 || n % 3 === 0) return false;

  // Check divisibility by numbers of form 6k ± 1 up to √n
  for (let i = 5; i * i <= n; i += 6) {
    if (n % i === 0 || n % (i + 2) === 0) return false;
  }

  return true;
}

/**
 * Lucas-Lehmer primality test for Mersenne numbers
 *
 * Tests if 2^p - 1 is prime (requires p to be prime).
 * Uses BigInt for correctness with large exponents.
 *
 * Time Complexity: O(p²) with optimizations
 *
 * @param p - Exponent (must be prime)
 * @returns True if 2^p - 1 is prime
 *
 * @example
 * lucasLehmer(3); // true (2³ - 1 = 7 is prime)
 * lucasLehmer(5); // true (2⁵ - 1 = 31 is prime)
 * lucasLehmer(11); // false (2¹¹ - 1 = 2047 = 23 × 89)
 */
export function lucasLehmer(p: number): boolean {
  if (!isPrime(p)) return false;
  if (p === 2) return true;

  const m = 2n ** BigInt(p) - 1n;
  let s = 4n;

  for (let i = 0; i < p - 2; i++) {
    s = (s * s - 2n) % m;
  }

  return s === 0n;
}

// ============================================================================
// PRIME GENERATION
// ============================================================================

/**
 * Sieve of Eratosthenes - generates all primes up to n
 *
 * Time Complexity: O(n log log n)
 * Space Complexity: O(n)
 *
 * Most efficient for generating many primes
 *
 * @param n - Upper limit
 * @returns Array of all primes ≤ n
 *
 * @example
 * sieveOfEratosthenes(20); // [2, 3, 5, 7, 11, 13, 17, 19]
 */
export function sieveOfEratosthenes(n: number): ReadonlyArray<number> {
  if (n < 2) return [];

  const isPrimeArr = new Uint8Array(n + 1).fill(1);
  isPrimeArr[0] = 0;
  isPrimeArr[1] = 0;

  for (let i = 2; i * i <= n; i++) {
    if (isPrimeArr[i] === 1) {
      for (let j = i * i; j <= n; j += i) {
        isPrimeArr[j] = 0;
      }
    }
  }

  const primes: number[] = [];
  for (let i = 2; i <= n; i++) {
    if (isPrimeArr[i] === 1) {
      primes.push(i);
    }
  }

  return primes;
}

/**
 * Segmented Sieve - memory-efficient for very large ranges
 *
 * Generates primes in range [low, high] using O(√high) space
 *
 * @param low - Lower bound
 * @param high - Upper bound
 * @returns Array of primes in [low, high]
 *
 * @example
 * segmentedSieve(100, 150); // Primes between 100 and 150
 */
export function segmentedSieve(low: number, high: number): ReadonlyArray<number> {
  if (high < 2) return [];
  if (low < 2) low = 2;

  // Get primes up to √high
  const limit = Math.floor(Math.sqrt(high));
  const basePrimes = sieveOfEratosthenes(limit);

  const size = high - low + 1;
  const isPrimeArr = new Uint8Array(size).fill(1);

  for (const prime of basePrimes) {
    // Find first multiple of prime in [low, high]
    const start = Math.max(prime * prime, Math.ceil(low / prime) * prime);

    for (let j = start; j <= high; j += prime) {
      isPrimeArr[j - low] = 0;
    }
  }

  const primes: number[] = [];
  for (let i = 0; i < size; i++) {
    if (isPrimeArr[i] === 1 && low + i >= 2) {
      primes.push(low + i);
    }
  }

  return primes;
}

/**
 * Generates the first n primes
 *
 * @param n - Number of primes to generate
 * @returns Array of first n primes
 *
 * @example
 * firstNPrimes(10); // [2, 3, 5, 7, 11, 13, 17, 19, 23, 29]
 */
export function firstNPrimes(n: number): ReadonlyArray<number> {
  if (n <= 0) return [];

  const primes: number[] = [];
  let candidate = 2;

  while (primes.length < n) {
    if (isPrime(candidate)) {
      primes.push(candidate);
    }
    candidate++;
  }

  return primes;
}

/**
 * Finds next prime greater than n
 *
 * @param n - Starting number
 * @returns Next prime after n
 *
 * @example
 * nextPrime(10); // 11
 * nextPrime(14); // 17
 */
export function nextPrime(n: number): number {
  let candidate = Math.floor(n) + 1;
  while (!isPrime(candidate)) {
    candidate++;
  }
  return candidate;
}

/**
 * Finds previous prime less than n
 *
 * @param n - Starting number
 * @returns Previous prime before n
 *
 * @example
 * previousPrime(10); // 7
 * previousPrime(14); // 13
 */
export function previousPrime(n: number): number {
  let candidate = Math.floor(n) - 1;
  while (candidate >= 2 && !isPrime(candidate)) {
    candidate--;
  }
  return candidate >= 2 ? candidate : -1;
}

// ============================================================================
// PRIME FACTORIZATION
// ============================================================================

/**
 * Trial division factorization
 *
 * Time Complexity: O(√n)
 * Suitable for numbers up to ~10^12
 *
 * @param n - Number to factor
 * @returns Prime factorization
 *
 * @example
 * trialDivision(60); // Map { 2 => 2, 3 => 1, 5 => 1 } (60 = 2² × 3 × 5)
 */
export function trialDivision(n: number): PrimeFactorization {
  if (n <= 0 || !Number.isInteger(n)) {
    throw new Error('trialDivision: n must be a positive integer');
  }

  const factors = new Map<number, number>();
  let remaining = n;

  // Check for factor 2
  while (remaining % 2 === 0) {
    factors.set(2, (factors.get(2) ?? 0) + 1);
    remaining /= 2;
  }

  // Check odd factors
  for (let i = 3; i * i <= remaining; i += 2) {
    while (remaining % i === 0) {
      factors.set(i, (factors.get(i) ?? 0) + 1);
      remaining /= i;
    }
  }

  // If remaining > 1, it's a prime factor
  if (remaining > 1) {
    factors.set(remaining, 1);
  }

  return { factors, n };
}

/** Witnesses that make Miller-Rabin deterministic for n < 3.317 × 10^24 (Sorenson & Webster, 2015). */
const MILLER_RABIN_WITNESSES = [
  2n,
  3n,
  5n,
  7n,
  11n,
  13n,
  17n,
  19n,
  23n,
  29n,
  31n,
  37n,
  41n,
] as const;

function modPowBigInt(base: bigint, exp: bigint, mod: bigint): bigint {
  let result = 1n % mod;
  let b = base % mod;
  let e = exp;
  while (e > 0n) {
    if (e & 1n) result = (result * b) % mod;
    e >>= 1n;
    b = (b * b) % mod;
  }
  return result;
}

function gcdBigInt(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) [x, y] = [y, x % y];
  return x;
}

/** Uniform-enough random BigInt in [0, bound) for choosing rho parameters. */
function randomBelow(bound: bigint): bigint {
  const bits = bound.toString(2).length + 32;
  let r = 0n;
  for (let have = 0; have < bits; have += 32) {
    r = (r << 32n) | BigInt(Math.floor(Math.random() * 2 ** 32));
  }
  return r % bound;
}

/**
 * Miller-Rabin primality test on BigInt with the first thirteen prime bases
 *
 * Deterministic for n < 3.317 × 10^24; above that a `true` result means n is a
 * strong probable prime to those thirteen bases.
 *
 * Time Complexity: O(log³ n)
 *
 * @param n - Number to test
 * @returns True if n is prime
 *
 * @example
 * isPrimeBigInt(999_999_999_999_999_989n); // true (largest prime below 10^18)
 * isPrimeBigInt(3_215_031_751n); // false
 */
export function isPrimeBigInt(n: bigint): boolean {
  if (n < 2n) return false;
  for (const p of MILLER_RABIN_WITNESSES) {
    if (n === p) return true;
    if (n % p === 0n) return false;
  }

  let d = n - 1n;
  let r = 0;
  while ((d & 1n) === 0n) {
    d >>= 1n;
    r++;
  }

  witnessLoop: for (const a of MILLER_RABIN_WITNESSES) {
    let x = modPowBigInt(a, d, n);
    if (x === 1n || x === n - 1n) continue;
    for (let i = 1; i < r; i++) {
      x = (x * x) % n;
      if (x === n - 1n) continue witnessLoop;
    }
    return false;
  }
  return true;
}

/**
 * Deterministic Miller-Rabin primality test
 *
 * Tests the fixed witnesses 2, 3, 5, ..., 41 (the first thirteen primes), which is a
 * proof of primality for every n < 3.317 × 10^24 (Sorenson & Webster, 2015). That
 * covers every safe integer, so a `number` result is exact. For a `bigint` above that
 * bound a `true` result means n is a strong probable prime to those bases. The result
 * never varies between calls.
 *
 * Time Complexity: O(log³ n)
 *
 * @param n - Integer to test (negative values and 0, 1 are not prime)
 * @returns True if n is prime
 * @throws RangeError if n is a non-integer or non-finite number
 *
 * @example
 * millerRabin(561); // false (561 is a Carmichael number)
 * millerRabin(7919); // true
 * millerRabin(2305843009213693951n); // true (2^61 - 1)
 */
export function millerRabin(n: number): boolean;
export function millerRabin(n: bigint): boolean;
export function millerRabin(n: number | bigint): boolean {
  if (typeof n === 'bigint') return isPrimeBigInt(n);
  if (!Number.isInteger(n)) {
    throw new RangeError(`millerRabin requires an integer, received ${n}`);
  }
  return isPrimeBigInt(BigInt(n));
}

/**
 * Pollard's rho factorization on BigInt, with Brent's cycle detection
 *
 * Iterates f(x) = x² + c mod n with batched gcds; every attempt draws a fresh
 * random c and start point, so a degenerate cycle never repeats.
 * Expected time: O(p^(1/2)) multiplications for the smallest prime factor p,
 * i.e. O(n^(1/4)).
 *
 * @param n - Number to factor (≥ 2)
 * @returns n itself if n is prime, otherwise a non-trivial factor (not necessarily prime)
 * @throws RangeError if n < 2
 *
 * @example
 * pollardRhoBigInt(8051n); // 83n or 97n (8051 = 83 × 97)
 */
export function pollardRhoBigInt(n: bigint): bigint {
  if (n < 2n) throw new RangeError('pollardRhoBigInt: n must be ≥ 2');
  if ((n & 1n) === 0n) return 2n;
  if (isPrimeBigInt(n)) return n;

  const BATCH = 128n;
  for (;;) {
    const c = randomBelow(n - 1n) + 1n;
    const f = (v: bigint): bigint => (v * v + c) % n;

    let y = randomBelow(n);
    let x = y;
    let ys = y;
    let g = 1n;
    let q = 1n;

    for (let r = 1n; g === 1n; r <<= 1n) {
      x = y;
      for (let i = 0n; i < r; i++) y = f(y);
      for (let k = 0n; k < r && g === 1n; k += BATCH) {
        ys = y;
        const steps = r - k < BATCH ? r - k : BATCH;
        for (let i = 0n; i < steps; i++) {
          y = f(y);
          q = (q * (x > y ? x - y : y - x)) % n;
        }
        g = gcdBigInt(q, n);
      }
    }

    if (g === n) {
      // The batch overshot: replay it one step at a time.
      do {
        ys = f(ys);
        g = gcdBigInt(x - ys, n);
      } while (g === 1n);
    }

    if (g !== n) return g;
  }
}

/**
 * Complete prime factorization of a BigInt (Pollard's rho, Brent variant)
 *
 * @param n - Number to factor (≥ 1)
 * @returns Prime factors in ascending order with their exponents; empty for 1
 * @throws RangeError if n < 1
 *
 * @example
 * factorizeBigInt(360n); // [{factor: 2n, exponent: 3}, {factor: 3n, exponent: 2}, {factor: 5n, exponent: 1}]
 */
export function factorizeBigInt(
  n: bigint,
): ReadonlyArray<{ readonly factor: bigint; readonly exponent: number }> {
  if (n < 1n) throw new RangeError('factorizeBigInt: n must be ≥ 1');

  const counts = new Map<bigint, number>();
  const stack: bigint[] = [n];
  while (stack.length > 0) {
    const m = stack.pop();
    if (m === undefined || m === 1n) continue;
    const d = pollardRhoBigInt(m);
    if (d === m) {
      counts.set(m, (counts.get(m) ?? 0) + 1);
    } else {
      stack.push(d, m / d);
    }
  }

  return [...counts.entries()]
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .map(([factor, exponent]) => ({ factor, exponent }));
}

/**
 * Pollard's rho algorithm for integer factorization
 *
 * Number wrapper over {@link pollardRhoBigInt}, which runs the arithmetic in
 * BigInt so x² never overflows.
 *
 * @param n - Number to factor (safe integer ≥ 2)
 * @returns n itself if n is prime, otherwise a non-trivial factor (not necessarily prime)
 * @throws RangeError if n is not a safe integer ≥ 2
 *
 * @example
 * pollardRho(8051); // 83 or 97 (8051 = 83 × 97)
 */
export function pollardRho(n: number): number {
  if (!Number.isSafeInteger(n) || n < 2) {
    throw new RangeError('pollardRho: n must be a safe integer ≥ 2');
  }
  return Number(pollardRhoBigInt(BigInt(n)));
}

/**
 * Complete prime factorization using Pollard's rho
 *
 * @param n - Number to factor
 * @returns Prime factorization
 *
 * @example
 * primeFactorize(8051); // Map { 83 => 1, 97 => 1 }
 */
export function primeFactorize(n: number): PrimeFactorization {
  if (n <= 1) throw new Error('primeFactorize: n must be > 1');

  const factors = new Map<number, number>();

  const factorize = (num: number): void => {
    if (num === 1) return;
    if (isPrime(num)) {
      factors.set(num, (factors.get(num) ?? 0) + 1);
      return;
    }

    const factor = pollardRho(num);
    factorize(factor);
    factorize(num / factor);
  };

  factorize(n);
  return { factors, n };
}

/**
 * Converts factorization to readable string
 *
 * @param factorization - Prime factorization
 * @returns String representation
 *
 * @example
 * factorizationToString(trialDivision(60)); // "2² × 3 × 5"
 */
export function factorizationToString(factorization: PrimeFactorization): string {
  if (factorization.factors.size === 0) return '1';

  const terms: string[] = [];
  const sortedFactors = [...factorization.factors.entries()].sort((a, b) => a[0] - b[0]);

  for (const [prime, exp] of sortedFactors) {
    if (exp === 1) {
      terms.push(String(prime));
    } else {
      terms.push(`${prime}^${exp}`);
    }
  }

  return terms.join(' × ');
}

// ============================================================================
// PRIME COUNTING AND DISTRIBUTION
// ============================================================================

/**
 * Prime counting function π(x) - number of primes ≤ x
 *
 * Exact count by the Legendre-type recurrence S(v, p) = S(v, p-1) − (S(⌊v/p⌋, p-1) − S(p-1, p-1)),
 * evaluated only at the O(√x) distinct values ⌊x/k⌋ (Lucy Hedgehog's method).
 * No prime list is built.
 *
 * Time Complexity: O(x^(3/4))
 * Space Complexity: O(√x)
 *
 * @param x - Upper limit (finite, at most Number.MAX_SAFE_INTEGER; non-integers are floored)
 * @returns Number of primes ≤ x
 * @throws RangeError if x is not finite or exceeds Number.MAX_SAFE_INTEGER
 *
 * @example
 * primeCount(100); // 25
 * primeCount(1e10); // 455052511
 */
export function primeCount(x: number): number {
  if (!Number.isFinite(x) || x > Number.MAX_SAFE_INTEGER) {
    throw new RangeError('primeCount: x must be finite and at most Number.MAX_SAFE_INTEGER');
  }
  if (x < 2) return 0;

  const n = Math.floor(x);
  let r = Math.floor(Math.sqrt(n));
  while (r * r > n) r--;
  while ((r + 1) * (r + 1) <= n) r++;

  // small[v] = S(v) for v ≤ r; large[i] = S(⌊n/i⌋) for i ≤ r.
  // S starts as (count of 2..v) and ends as π(v). Values stay below 2^53, and
  // ⌊n/d⌋ via float division is exact for n < 2^53.
  const small = new Float64Array(r + 1);
  const large = new Float64Array(r + 1);
  for (let v = 1; v <= r; v++) small[v] = v - 1;
  for (let i = 1; i <= r; i++) large[i] = Math.floor(n / i) - 1;

  for (let p = 2; p <= r; p++) {
    const sp = small[p - 1] as number;
    if ((small[p] as number) === sp) continue; // p is composite
    const p2 = p * p;

    const lim = Math.min(r, Math.floor(n / p2));
    for (let i = 1; i <= lim; i++) {
      const d = i * p;
      const sub = d <= r ? (large[d] as number) : (small[Math.floor(n / d)] as number);
      large[i] = (large[i] as number) - (sub - sp);
    }
    for (let v = r; v >= p2; v--) {
      small[v] = (small[v] as number) - ((small[Math.floor(v / p)] as number) - sp);
    }
  }

  return large[1] as number;
}

/**
 * Prime counting function approximation using prime number theorem
 *
 * π(x) ≈ x / ln(x)
 *
 * @param x - Upper limit
 * @returns Approximation of π(x)
 *
 * @example
 * primeCountApprox(1000); // ~145 (actual: 168)
 */
export function primeCountApprox(x: number): number {
  if (x < 2) return 0;
  return x / Math.log(x);
}

/**
 * nth prime approximation
 *
 * p_n ≈ n ln(n) for large n
 *
 * @param n - Index (1-based)
 * @returns Approximation of nth prime
 */
export function nthPrimeApprox(n: number): number {
  if (n < 1) throw new Error('nthPrimeApprox: n must be ≥ 1');
  if (n === 1) return 2;

  // Better approximation: p_n ≈ n(ln(n) + ln(ln(n)))
  return Math.floor(n * (Math.log(n) + Math.log(Math.log(n))));
}

// ============================================================================
// SPECIAL PRIME PATTERNS
// ============================================================================

/**
 * Checks if two consecutive odd numbers are twin primes
 *
 * Twin primes: (p, p+2) both prime
 *
 * @param p - First number
 * @returns True if (p, p+2) are twin primes
 *
 * @example
 * isTwinPrime(3); // true (3, 5)
 * isTwinPrime(11); // true (11, 13)
 * isTwinPrime(7); // false (7, 9)
 */
export function isTwinPrime(p: number): boolean {
  return isPrime(p) && isPrime(p + 2);
}

/**
 * Finds all twin prime pairs up to n
 *
 * @param n - Upper limit
 * @returns Array of twin prime pairs [p, p+2]
 *
 * @example
 * findTwinPrimes(20); // [[3,5], [5,7], [11,13], [17,19]]
 */
export function findTwinPrimes(n: number): ReadonlyArray<readonly [number, number]> {
  const primes = sieveOfEratosthenes(n);
  const primeSet = new Set(primes);
  const twins: [number, number][] = [];

  for (const p of primes) {
    if (primeSet.has(p + 2)) {
      twins.push([p, p + 2]);
    }
  }

  return twins;
}

/**
 * Prime gap: difference between consecutive primes
 *
 * @param n - Starting prime
 * @returns Gap to next prime
 *
 * @example
 * primeGap(7); // 4 (next prime is 11)
 * primeGap(23); // 6 (next prime is 29)
 */
export function primeGap(n: number): number {
  if (!isPrime(n)) throw new Error('primeGap: n must be prime');
  return nextPrime(n) - n;
}

/**
 * Finds largest prime gap in range [2, n]
 *
 * @param n - Upper limit
 * @returns {gap, afterPrime} - Largest gap and prime before it
 */
export function maxPrimeGap(n: number): { readonly gap: number; readonly afterPrime: number } {
  const primes = sieveOfEratosthenes(n);
  let maxGap = 0;
  let gapPrime = 2;

  for (let i = 0; i < primes.length - 1; i++) {
    const p1 = primes[i];
    const p2 = primes[i + 1];
    if (p1 !== undefined && p2 !== undefined) {
      const gap = p2 - p1;
      if (gap > maxGap) {
        maxGap = gap;
        gapPrime = p1;
      }
    }
  }

  return { gap: maxGap, afterPrime: gapPrime };
}

// ============================================================================
// GOLDBACH CONJECTURE
// ============================================================================

/**
 * Verifies Goldbach's conjecture for a number
 *
 * Every even integer > 2 can be expressed as sum of two primes
 *
 * @param n - Even number to test
 * @returns Array of prime pairs [p, q] where p + q = n
 *
 * @example
 * goldbachPairs(10); // [[3, 7], [5, 5]]
 * goldbachPairs(100); // Multiple pairs
 */
export function goldbachPairs(n: number): ReadonlyArray<readonly [number, number]> {
  if (n <= 2 || n % 2 !== 0) {
    throw new Error('goldbachPairs: n must be an even integer > 2');
  }

  const pairs: [number, number][] = [];
  const primes = sieveOfEratosthenes(n);
  const primeSet = new Set(primes);

  for (const p of primes) {
    if (p > n / 2) break;
    const q = n - p;
    if (primeSet.has(q)) {
      pairs.push([p, q]);
    }
  }

  return pairs;
}

/**
 * Checks if number satisfies Goldbach's conjecture
 *
 * @param n - Even number
 * @returns True if at least one representation exists
 */
export function satisfiesGoldbach(n: number): boolean {
  if (n <= 2 || n % 2 !== 0) return false;

  const primes = sieveOfEratosthenes(n);
  const primeSet = new Set(primes);

  for (const p of primes) {
    if (p > n / 2) break;
    if (primeSet.has(n - p)) return true;
  }

  return false;
}

// ============================================================================
// UTILITY FUNCTIONS
// ============================================================================

/** σ(n) in exact BigInt arithmetic. */
function sumOfDivisorsBigInt(n: number): bigint {
  const { factors } = trialDivision(n);
  let sum = 1n;

  for (const [prime, exp] of factors) {
    // 1 + p + … + p^e by Horner's rule, so no intermediate p^(e+1) is rounded.
    const p = BigInt(prime);
    let series = 1n;
    for (let k = 0; k < exp; k++) series = series * p + 1n;
    sum *= series;
  }

  return sum;
}

/**
 * Sum of divisors function σ(n)
 *
 * Computed exactly in BigInt; the result is exact whenever σ(n) ≤ 2^53 and
 * correctly rounded above that.
 *
 * @param n - Positive integer
 * @returns Sum of all divisors of n
 * @throws Error if n is not a positive integer
 *
 * @example
 * sumOfDivisors(12); // 28 (1+2+3+4+6+12)
 */
export function sumOfDivisors(n: number): number {
  return Number(sumOfDivisorsBigInt(n));
}

/**
 * Number of divisors function τ(n)
 *
 * @param n - Number
 * @returns Number of divisors of n
 *
 * @example
 * numberOfDivisors(12); // 6 (1,2,3,4,6,12)
 */
export function numberOfDivisors(n: number): number {
  const { factors } = trialDivision(n);
  let count = 1;

  for (const [, exp] of factors) {
    count *= exp + 1;
  }

  return count;
}

/**
 * Checks if number is perfect (equals sum of proper divisors)
 *
 * @param n - Number to check
 * @returns True if n is perfect
 *
 * @example
 * isPerfectNumber(6); // true (6 = 1+2+3)
 * isPerfectNumber(28); // true (28 = 1+2+4+7+14)
 */
export function isPerfectNumber(n: number): boolean {
  return sumOfDivisorsBigInt(n) === 2n * BigInt(n);
}

/**
 * Greatest Common Divisor
 *
 * Canonical GCD implementation (iterative Euclidean algorithm) shared across
 * the math-engine.
 *
 * Lives in its own file (rather than modular.ts) so any number-theory module
 * can import it without depending on modular.ts; modular.ts imports it and
 * number-theory/index.ts re-exports it.
 *
 * @module number-theory/gcd
 */

/**
 * Greatest Common Divisor using the Euclidean algorithm.
 *
 * Inputs are rounded and made non-negative before the loop, so near-integer
 * floating point coefficients (e.g. polynomial term coefficients) still
 * terminate correctly instead of looping on fractional remainders. A non-finite
 * input (`NaN` or `±Infinity`) has no gcd and yields `NaN`, because the
 * Euclidean loop would never reach a zero remainder.
 *
 * @param a - First number
 * @param b - Second number
 * @returns gcd(|round(a)|, |round(b)|), or `NaN` when either input is not finite
 *
 * @example
 * gcd(12, 8); // 4
 * gcd(0, 5); // 5
 * gcd(10, 0); // 10
 */
export function gcd(a: number, b: number): number {
  if (!Number.isFinite(a) || !Number.isFinite(b)) {
    return Number.NaN;
  }
  a = Math.abs(Math.round(a));
  b = Math.abs(Math.round(b));
  while (b !== 0) {
    [a, b] = [b, a % b];
  }
  return a;
}

/**
 * Number-theory primitives shared by the ZKP demos, the compute visualiser, the WebGPU
 * reference verifier and the number-theory problem page: modular exponentiation and an
 * unbiased cryptographic random draw. One implementation each, so a fix lands everywhere.
 */

/**
 * base^exp mod mod by square-and-multiply; the exponent must be non-negative.
 *
 * The base may be negative or at least `mod`: it is reduced into [0, mod) first. For
 * `mod === 1n` every residue is 0, so the result is 0n even for exp = 0 (the empty product 1
 * is itself 0 mod 1). A zero modulus throws a RangeError (BigInt division by zero).
 */
export function modPow(base: bigint, exp: bigint, mod: bigint): bigint {
  if (exp < 0n) throw new RangeError('modPow: negative exponent');
  if (mod === 1n) return 0n;
  let result = 1n;
  let b = ((base % mod) + mod) % mod;
  for (let e = exp; e > 0n; e >>= 1n) {
    if (e & 1n) result = (result * b) % mod;
    b = (b * b) % mod;
  }
  return result;
}

/**
 * A uniformly distributed bigint in [0, n), drawn with `crypto.getRandomValues`.
 *
 * Rejection sampling: draw as many 32-bit words as the bit length of n - 1 needs, mask the
 * value to that bit length and redraw while it is at least n. Taking `% n` of a fixed-width
 * draw instead would favour the low residues whenever n does not divide the range; here each
 * attempt is accepted with probability above 1/2, so the loop ends after two draws on average.
 * Throws a RangeError unless n is positive.
 */
export function randomBelow(n: bigint): bigint {
  if (n <= 0n) throw new RangeError('randomBelow: n must be positive');
  if (n === 1n) return 0n;
  const bits = (n - 1n).toString(2).length;
  const words = new Uint32Array(Math.ceil(bits / 32));
  const mask = (1n << BigInt(bits)) - 1n;
  for (;;) {
    crypto.getRandomValues(words);
    let value = 0n;
    for (const [i, word] of words.entries()) value |= BigInt(word) << BigInt(32 * i);
    value &= mask;
    if (value < n) return value;
  }
}

/**
 * Textbook RSA (educational)
 *
 * RSA (Rivest–Shamir–Adleman) is one of the first public-key cryptosystems.
 * Its security rests on the practical difficulty of factoring the product of
 * two large prime numbers (the "factoring problem").
 *
 * Key Generation:
 * 1. Choose two large prime numbers p and q
 * 2. Compute n = p × q (modulus)
 * 3. Compute φ(n) = (p-1)(q-1) (Euler's totient)
 * 4. Choose e such that 1 < e < φ(n) and gcd(e, φ(n)) = 1 (public exponent)
 * 5. Compute d = e⁻¹ mod φ(n) (private exponent)
 * 6. Public key: (e, n), Private key: (d, n)
 *
 * Encryption: c = m^e mod n
 * Decryption: m = c^d mod n
 *
 * @remarks
 * Educational textbook RSA: never use it for real data. Encryption is raw
 * `m^e mod n` with no padding (deterministic and malleable), signatures sign
 * the raw message with no hash or padding (existentially forgeable), and the
 * arithmetic is not constant-time. Randomness comes from
 * `crypto.getRandomValues`, but that alone does not make this scheme secure.
 * For real use, call WebCrypto `crypto.subtle` with `RSA-OAEP` for encryption
 * and `RSA-PSS` for signatures.
 */

/**
 * Uniform random BigInt with at most `bits` bits, i.e. in [0, 2^bits),
 * drawn from the platform CSPRNG (`crypto.getRandomValues`).
 */
function randomBits(bits: number): bigint {
  if (bits <= 0) return 0n;
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(Math.ceil(bits / 8)));
  let result = 0n;
  for (const byte of bytes) {
    result = (result << 8n) | BigInt(byte);
  }
  return result & ((1n << BigInt(bits)) - 1n);
}

/**
 * Uniform random BigInt in [0, max) by rejection sampling over
 * `crypto.getRandomValues` output (no modulo bias). Returns 0n when max ≤ 0n.
 */
function randomBigIntBelow(max: bigint): bigint {
  if (max <= 0n) return 0n;
  const bits = max.toString(2).length;
  let result: bigint;
  do {
    result = randomBits(bits);
  } while (result >= max);
  return result;
}

/**
 * Number of whole bytes a plaintext block may hold for modulus n: the largest
 * k with 2^(8k) ≤ 2^(bitLength(n) - 1) ≤ n, so every k-byte value is below n.
 * Throws a RangeError when n is too small to hold a single byte.
 */
function blockByteLength(n: bigint): number {
  const blockBytes = Math.floor((n.toString(2).length - 1) / 8);
  if (blockBytes < 1) {
    throw new RangeError(
      `RSA modulus ${n} has ${n.toString(2).length} bits; string encryption needs at least 9 bits`,
    );
  }
  return blockBytes;
}

/** Length prefix of the string block format: the UTF-8 byte count as a 32-bit big-endian integer. */
const LENGTH_PREFIX_BYTES = 4;

/**
 * RSA key pair
 *
 * @remarks Educational; part of the textbook RSA module, see the module remarks.
 */
export interface RSAKeyPair {
  /** Public key */
  readonly publicKey: {
    readonly e: bigint; // Public exponent
    readonly n: bigint; // Modulus
  };
  /** Private key */
  readonly privateKey: {
    readonly d: bigint; // Private exponent
    readonly n: bigint; // Modulus
  };
  /** Original primes (for educational purposes only) */
  readonly primes?: {
    readonly p: bigint;
    readonly q: bigint;
  };
}

// ============================================================================
// NUMBER THEORY UTILITIES
// ============================================================================

/**
 * Compute Greatest Common Divisor using Euclidean algorithm
 * Time Complexity: O(log(min(a, b)))
 *
 * @remarks Educational; part of the textbook RSA module, see the module remarks.
 */
export function gcd(a: bigint, b: bigint): bigint {
  let [x, y] = [a, b];
  while (y !== 0n) {
    [x, y] = [y, x % y];
  }
  return x;
}

/**
 * Extended Euclidean Algorithm
 * Finds x, y such that ax + by = gcd(a, b)
 * Returns [gcd, x, y]
 *
 * @remarks Educational; part of the textbook RSA module, see the module remarks.
 */
export function extendedGCD(a: bigint, b: bigint): [bigint, bigint, bigint] {
  if (b === 0n) {
    return [a, 1n, 0n];
  }

  const [gcd, x1, y1] = extendedGCD(b, a % b);
  const x = y1;
  const y = x1 - (a / b) * y1;

  return [gcd, x, y];
}

/**
 * Compute modular multiplicative inverse
 * Find x such that (a × x) ≡ 1 (mod m)
 * Returns null if inverse doesn't exist
 *
 * @remarks Educational; part of the textbook RSA module, see the module remarks.
 */
export function modInverse(a: bigint, m: bigint): bigint | null {
  const [g, x, _] = extendedGCD(a, m);

  if (g !== 1n) {
    return null; // Inverse doesn't exist
  }

  // Ensure positive result
  return ((x % m) + m) % m;
}

/**
 * Modular exponentiation: (base^exponent) mod modulus
 * Uses binary exponentiation for efficiency
 * Time Complexity: O(log(exponent))
 *
 * @remarks Not constant-time (branches on exponent bits); educational only, see the module remarks.
 */
export function modPow(base: bigint, exponent: bigint, modulus: bigint): bigint {
  if (modulus === 1n) return 0n;

  let result = 1n;
  base = base % modulus;

  while (exponent > 0n) {
    if (exponent % 2n === 1n) {
      result = (result * base) % modulus;
    }
    exponent = exponent / 2n;
    base = (base * base) % modulus;
  }

  return result;
}

/**
 * Miller-Rabin primality test
 * Probabilistic algorithm for testing if a number is prime
 * Time Complexity: O(k × log³(n)) where k is number of rounds
 *
 * @param n - Number to test
 * @param rounds - Number of test rounds (default: 40, error probability < 2^-80)
 * @remarks Educational; see the module remarks.
 */
export function isProbablyPrime(n: bigint, rounds = 40): boolean {
  if (n < 2n) return false;
  if (n === 2n || n === 3n) return true;
  if (n % 2n === 0n) return false;

  // Write n-1 as 2^r × d
  let d = n - 1n;
  let r = 0n;
  while (d % 2n === 0n) {
    d /= 2n;
    r++;
  }

  // Miller-Rabin test
  witnessLoop: for (let i = 0; i < rounds; i++) {
    // Uniform random witness a in [2, n-3] from crypto.getRandomValues (n-2 ≡ -1 is a trivial witness)
    const a = 2n + randomBigIntBelow(n - 4n);

    let x = modPow(a, d, n);

    if (x === 1n || x === n - 1n) {
      continue;
    }

    for (let j = 0n; j < r - 1n; j++) {
      x = modPow(x, 2n, n);
      if (x === n - 1n) {
        continue witnessLoop;
      }
    }

    return false; // Composite
  }

  return true; // Probably prime
}

/**
 * Generate a random prime of exactly `bits` bits with its top two bits set,
 * so the product of two such primes has exactly the sum of their bit lengths.
 * Candidates are odd values drawn from `crypto.getRandomValues` and tested
 * with Miller-Rabin.
 *
 * @param bits - Bit length, an integer ≥ 2
 * @throws RangeError when `bits` is not an integer ≥ 2
 * @remarks Educational only; see the module remarks.
 */
export function generatePrime(bits: number): bigint {
  if (!Number.isInteger(bits) || bits < 2) {
    throw new RangeError(`Prime bit length must be an integer >= 2, got ${bits}`);
  }
  const topTwoBits = 3n << BigInt(bits - 2);

  while (true) {
    const candidate = randomBits(bits) | topTwoBits | 1n;
    if (isProbablyPrime(candidate)) {
      return candidate;
    }
  }
}

// ============================================================================
// RSA IMPLEMENTATION
// ============================================================================

/** Smallest key size from which every size admits two distinct top-two-bit primes (4, 6 and 8 do not), and the smallest modulus that holds a one-byte string block. */
const MIN_RSA_KEY_BITS = 9;

/**
 * Generate a textbook RSA key pair whose modulus n has exactly `bits` bits.
 *
 * p has ⌈bits/2⌉ bits and q has ⌊bits/2⌋ bits, each with its top two bits set.
 * The minimum is 9 bits: at 4, 6 and 8 bits the equal-length halves have only
 * one prime with the top two bits set (3, 7, 13), so p ≠ q is impossible; 9 is
 * the smallest size from which every size works, and the smallest that
 * rsaEncryptString accepts.
 *
 * @param bits - Key size in bits, an integer ≥ 9 (small values such as 16-64 suit demonstrations)
 * @param includePrivates - Include original primes (educational only)
 * @returns RSA key pair
 * @throws RangeError when `bits` is not an integer ≥ 9
 * @remarks Educational textbook RSA: never use it for real data; use WebCrypto
 * `RSA-OAEP` / `RSA-PSS` instead (see the module remarks).
 *
 * Time Complexity: O(bits⁴) expected for prime search with Miller-Rabin
 */
export function generateRSAKeyPair(bits: number, includePrivates = false): RSAKeyPair {
  if (!Number.isInteger(bits) || bits < MIN_RSA_KEY_BITS) {
    throw new RangeError(`RSA key size must be an integer >= ${MIN_RSA_KEY_BITS}, got ${bits}`);
  }
  const pBits = Math.ceil(bits / 2);
  const qBits = bits - pBits;

  // Generate two distinct prime numbers
  const p = generatePrime(pBits);
  let q = generatePrime(qBits);

  // Ensure p ≠ q
  while (q === p) {
    q = generatePrime(qBits);
  }

  // Compute modulus
  const n = p * q;

  // Compute Euler's totient function
  const phi = (p - 1n) * (q - 1n);

  // Choose public exponent e (commonly 65537)
  let e = 65537n;

  // Ensure e < phi and gcd(e, phi) = 1
  if (e >= phi) {
    e = 3n; // Fallback for small keys
  }

  while (gcd(e, phi) !== 1n) {
    e += 2n;
  }

  // Compute private exponent d
  const d = modInverse(e, phi);

  if (d === null) {
    throw new Error('Failed to compute private exponent');
  }

  const keyPair: RSAKeyPair = {
    publicKey: { e, n },
    privateKey: { d, n },
  };

  if (includePrivates) {
    return {
      ...keyPair,
      primes: { p, q },
    };
  }

  return keyPair;
}

/**
 * Encrypt a message using RSA public key
 *
 * @param message - Message as BigInt (must be < n)
 * @param publicKey - RSA public key
 * @returns Encrypted ciphertext
 * @remarks Educational textbook RSA: raw `m^e mod n` with no padding is
 * deterministic and malleable. Use WebCrypto `RSA-OAEP` for real data.
 *
 * Time Complexity: O(log³(n)) for modular exponentiation
 */
export function rsaEncrypt(message: bigint, publicKey: { e: bigint; n: bigint }): bigint {
  const { e, n } = publicKey;

  if (message >= n) {
    throw new Error('Message is too large for this key size');
  }

  if (message < 0n) {
    throw new Error('Message must be non-negative');
  }

  // c = m^e mod n
  return modPow(message, e, n);
}

/**
 * Decrypt a ciphertext using RSA private key
 *
 * @param ciphertext - Encrypted ciphertext
 * @param privateKey - RSA private key
 * @returns Decrypted message
 * @remarks Educational textbook RSA; not constant-time. Use WebCrypto `RSA-OAEP` for real data.
 *
 * Time Complexity: O(log³(n)) for modular exponentiation
 */
export function rsaDecrypt(ciphertext: bigint, privateKey: { d: bigint; n: bigint }): bigint {
  const { d, n } = privateKey;

  if (ciphertext >= n) {
    throw new Error('Ciphertext is invalid for this key');
  }

  // m = c^d mod n
  return modPow(ciphertext, d, n);
}

/**
 * Encrypt a string message block by block (for demonstration).
 *
 * The UTF-8 bytes are prefixed with their count as a 32-bit big-endian
 * integer, zero-padded to a whole number of fixed-size blocks of
 * ⌊(bitLength(n) − 1) / 8⌋ bytes, and each block is encrypted with
 * {@link rsaEncrypt}. {@link rsaDecryptString} reverses this exactly.
 *
 * @throws RangeError when n has fewer than 9 bits (no whole byte fits in a block)
 * @remarks Educational textbook RSA with no padding scheme: identical blocks
 * encrypt identically. Use WebCrypto `RSA-OAEP` for real data.
 */
export function rsaEncryptString(
  message: string,
  publicKey: { e: bigint; n: bigint },
): ReadonlyArray<bigint> {
  const blockBytes = blockByteLength(publicKey.n);
  const messageBytes = new TextEncoder().encode(message);

  const blockCount = Math.ceil((LENGTH_PREFIX_BYTES + messageBytes.length) / blockBytes);
  const framed = new Uint8Array(blockCount * blockBytes);
  new DataView(framed.buffer).setUint32(0, messageBytes.length);
  framed.set(messageBytes, LENGTH_PREFIX_BYTES);

  const blocks: bigint[] = [];
  for (let offset = 0; offset < framed.length; offset += blockBytes) {
    let blockValue = 0n;
    for (const byte of framed.subarray(offset, offset + blockBytes)) {
      blockValue = (blockValue << 8n) | BigInt(byte);
    }
    blocks.push(rsaEncrypt(blockValue, publicKey));
  }

  return blocks;
}

/**
 * Decrypt a message produced by {@link rsaEncryptString}: decrypt every block
 * to exactly its fixed byte width, read the length prefix, and decode the
 * UTF-8 payload once over the concatenated bytes.
 *
 * @throws RangeError when n has fewer than 9 bits
 * @throws Error when a block or the length prefix does not fit the block format
 * @remarks Educational textbook RSA; see {@link rsaEncryptString}.
 */
export function rsaDecryptString(
  ciphertext: ReadonlyArray<bigint>,
  privateKey: { d: bigint; n: bigint },
): string {
  const blockBytes = blockByteLength(privateKey.n);
  const framed = new Uint8Array(ciphertext.length * blockBytes);

  ciphertext.forEach((block, index) => {
    let value = rsaDecrypt(block, privateKey);
    for (let i = blockBytes - 1; i >= 0; i--) {
      framed[index * blockBytes + i] = Number(value & 0xffn);
      value >>= 8n;
    }
    if (value !== 0n) {
      throw new Error(`Ciphertext block ${index} does not decrypt to a ${blockBytes}-byte block`);
    }
  });

  if (framed.length < LENGTH_PREFIX_BYTES) {
    throw new Error('Ciphertext is too short to hold the message length');
  }
  const messageLength = new DataView(framed.buffer).getUint32(0);
  if (LENGTH_PREFIX_BYTES + messageLength > framed.length) {
    throw new Error('Ciphertext length prefix exceeds the decrypted data');
  }

  return new TextDecoder().decode(
    framed.subarray(LENGTH_PREFIX_BYTES, LENGTH_PREFIX_BYTES + messageLength),
  );
}

/**
 * Digital signature using RSA
 * Sign a message by "encrypting" with private key
 *
 * @remarks Educational textbook RSA: the raw message is signed with no hash
 * or padding, so signatures are existentially forgeable and multiplicative.
 * Use WebCrypto `RSA-PSS` for real signatures.
 */
export function rsaSign(message: bigint, privateKey: { d: bigint; n: bigint }): bigint {
  // Signature = m^d mod n
  return rsaDecrypt(message, privateKey);
}

/**
 * Verify digital signature
 * Verify by "decrypting" signature with public key
 *
 * @remarks Educational textbook RSA; see {@link rsaSign}. Use WebCrypto `RSA-PSS` for real signatures.
 */
export function rsaVerify(
  message: bigint,
  signature: bigint,
  publicKey: { e: bigint; n: bigint },
): boolean {
  // Recovered message = signature^e mod n
  const recovered = rsaEncrypt(signature, publicKey);
  return recovered === message;
}

/**
 * Example usage demonstration
 *
 * @remarks Educational textbook RSA with a toy 16-bit key; never use it for real data.
 */
export function rsaExample(): void {
  console.log('=== RSA Encryption Demo ===\n');

  // Generate keys (use small key for demonstration)
  console.log('Generating RSA key pair (16-bit)...');
  const keyPair = generateRSAKeyPair(16, true);

  console.log('Public key (e, n):', keyPair.publicKey.e, keyPair.publicKey.n);
  console.log('Private key (d, n):', keyPair.privateKey.d, keyPair.privateKey.n);

  if (keyPair.primes) {
    console.log('Primes (p, q):', keyPair.primes.p, keyPair.primes.q);
  }

  // Encrypt and decrypt a number
  const message = 42n;
  console.log('\nOriginal message:', message);

  const encrypted = rsaEncrypt(message, keyPair.publicKey);
  console.log('Encrypted:', encrypted);

  const decrypted = rsaDecrypt(encrypted, keyPair.privateKey);
  console.log('Decrypted:', decrypted);
  console.log('Match:', message === decrypted);
}

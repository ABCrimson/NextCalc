import { describe, expect, it, vi } from 'vitest';
import {
  generatePrime,
  generateRSAKeyPair,
  isProbablyPrime,
  type RSAKeyPair,
  rsaDecrypt,
  rsaDecryptString,
  rsaEncrypt,
  rsaEncryptString,
  rsaSign,
  rsaVerify,
} from './rsa';

/** Builds a key pair from known primes (independent of the random key generator). */
function keyFromPrimes(p: bigint, q: bigint, e: bigint, d: bigint): RSAKeyPair {
  const n = p * q;
  return { publicKey: { e, n }, privateKey: { d, n } };
}

describe('textbook RSA', () => {
  it('matches the textbook reference example p=61, q=53, e=17, d=2753', () => {
    // Reference values: n = 3233, φ = 3120, 17·2753 = 46801 = 15·3120 + 1; m = 65 → c = 2790.
    const key = keyFromPrimes(61n, 53n, 17n, 2753n);
    expect(rsaEncrypt(65n, key.publicKey)).toBe(2790n);
    expect(rsaDecrypt(2790n, key.privateKey)).toBe(65n);
    expect(rsaVerify(65n, rsaSign(65n, key.privateKey), key.publicKey)).toBe(true);
  });

  describe('randomness (me-algorithms-05)', () => {
    it('draws key material from crypto.getRandomValues, never Math.random', () => {
      const mathRandom = vi.spyOn(Math, 'random');
      const getRandomValues = vi.spyOn(globalThis.crypto, 'getRandomValues');
      generateRSAKeyPair(64);
      expect(mathRandom).not.toHaveBeenCalled();
      expect(getRandomValues).toHaveBeenCalled();
    });
  });

  describe('key sizes (me-algorithms-08)', () => {
    it.each([9, 10, 16, 17, 33, 64, 127])(
      'a %i-bit key has a modulus of exactly that many bits',
      (bits) => {
        for (let trial = 0; trial < 10; trial++) {
          const { publicKey, privateKey, primes } = generateRSAKeyPair(bits, true);
          expect(publicKey.n.toString(2)).toHaveLength(bits);
          expect(primes).toBeDefined();
          const { p, q } = primes as { p: bigint; q: bigint };
          expect(p).not.toBe(q);
          expect(p * q).toBe(publicKey.n);
          // e·d ≡ 1 (mod φ(n)) by construction
          expect((publicKey.e * privateKey.d) % ((p - 1n) * (q - 1n))).toBe(1n);
        }
      },
    );

    it.each([0, 3, 8, 16.5, Number.NaN])('rejects key size %s with a RangeError', (bits) => {
      expect(() => generateRSAKeyPair(bits)).toThrow(RangeError);
    });

    it('generatePrime returns a prime with exactly the requested bit length', () => {
      for (const bits of [2, 3, 5, 12, 40]) {
        const prime = generatePrime(bits);
        expect(prime.toString(2)).toHaveLength(bits);
        expect(isProbablyPrime(prime)).toBe(true);
      }
      expect(() => generatePrime(1)).toThrow(RangeError);
      expect(() => generatePrime(7.5)).toThrow(RangeError);
    });
  });

  describe('string encryption (me-algorithms-06, me-algorithms-07)', () => {
    it('throws a RangeError instead of looping forever when n has 8 bits or fewer', () => {
      // n = 11·17 = 187 (8 bits), e = 7, d = 23: 7·23 = 161 = 1·160 + 1
      const key = keyFromPrimes(11n, 17n, 7n, 23n);
      expect(() => rsaEncryptString('a', key.publicKey)).toThrow(RangeError);
      expect(() => rsaDecryptString([1n], key.privateKey)).toThrow(RangeError);
    });

    it('round-trips text whose bytes split across short final blocks (32-bit key)', () => {
      // n = 65521·65519 (32 bits) → 3-byte blocks; 'abcd' leaves a 1-byte tail.
      const p = 65521n;
      const q = 65519n;
      const phi = (p - 1n) * (q - 1n);
      const e = 65537n;
      const d = ((): bigint => {
        // Independent inverse: iterative extended Euclid, separate from the module's recursive one
        let [oldR, r] = [e, phi];
        let [oldS, s] = [1n, 0n];
        while (r !== 0n) {
          const quotient = oldR / r;
          [oldR, r] = [r, oldR - quotient * r];
          [oldS, s] = [s, oldS - quotient * s];
        }
        return ((oldS % phi) + phi) % phi;
      })();
      const key = keyFromPrimes(p, q, e, d);
      expect(rsaDecryptString(rsaEncryptString('abcd', key.publicKey), key.privateKey)).toBe(
        'abcd',
      );
    });

    it('round-trips multi-byte UTF-8 split across blocks (16-bit key)', () => {
      const key = generateRSAKeyPair(16);
      expect(rsaDecryptString(rsaEncryptString('é', key.publicKey), key.privateKey)).toBe('é');
    });

    it('round-trips embedded and trailing NUL bytes and the empty string', () => {
      const key = generateRSAKeyPair(24);
      for (const text of ['', '\u0000', 'a\u0000\u0000b\u0000', '\u0000\u0000x']) {
        expect(rsaDecryptString(rsaEncryptString(text, key.publicKey), key.privateKey)).toBe(text);
      }
    });

    it('round-trips random Unicode strings for a range of key sizes (property)', () => {
      const alphabet = ['a', 'Z', '0', ' ', '\u0000', 'é', 'ß', 'Ж', '中', '日本', '😀', '𝔸', '\n'];
      for (const bits of [9, 16, 17, 31, 48, 64]) {
        const key = generateRSAKeyPair(bits);
        for (let trial = 0; trial < 25; trial++) {
          const length = Math.floor(Math.random() * 12);
          let text = '';
          for (let i = 0; i < length; i++) {
            text += alphabet[Math.floor(Math.random() * alphabet.length)];
          }
          const ciphertext = rsaEncryptString(text, key.publicKey);
          expect(rsaDecryptString(ciphertext, key.privateKey)).toBe(text);
        }
      }
    });
  });
});

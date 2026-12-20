/**
 * Ruleset Kernel RNG — Deterministic seeded RNG for tests + CSPRNG for Host & Browser (#1354).
 * Location: src/domains/rules/kernel/rng.ts
 *
 * Uses Web Crypto API (globalThis.crypto.getRandomValues), which is natively available
 * in both Node 22+ Host and modern browsers/Vite with zero Node-only imports.
 */
import type { RngFunction } from './types.ts';

const UINT32_RANGE = 4294967296; // 2^32

/**
 * Deterministic PRNG (Mulberry32) returning numbers in [0, 1).
 * Ideal for reproducible unit tests and replay fixtures.
 */
export function createSeededRng(seed: number): RngFunction {
  if (!Number.isFinite(seed)) {
    throw new RangeError('Seeded RNG requires a finite numeric seed.');
  }
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / UINT32_RANGE;
  };
}

/**
 * Cryptographically strong RNG returning numbers in [0, 1).
 * Works identically on Node 22+ Host and in browsers via globalThis.crypto.getRandomValues.
 */
export function createCryptoRng(): RngFunction {
  const cryptoApi = globalThis.crypto;
  if (!cryptoApi || typeof cryptoApi.getRandomValues !== 'function') {
    throw new Error('Cryptographic RNG unavailable: globalThis.crypto.getRandomValues is required.');
  }
  const buffer = new Uint32Array(1);
  return () => {
    cryptoApi.getRandomValues(buffer);
    return buffer[0] / UINT32_RANGE;
  };
}

/**
 * Seeded deterministic PRNG & locale helpers for world-agnostic live tools (TOOL-01).
 * Pure domain module — zero React, HTTP, DB, or unseeded randomness.
 * Location: src/domains/world/live-tools/rng.ts
 */

export type LiveToolsLocale = 'de' | 'en';

export function normalizeLiveToolsLocale(input?: string | null): LiveToolsLocale {
  if (typeof input !== 'string') return 'de';
  const normalized = input.trim().toLowerCase();
  if (normalized === 'en' || normalized.startsWith('en-') || normalized.startsWith('en_')) {
    return 'en';
  }
  return 'de';
}

/** FNV-1a 32-bit hash for deterministic string seeding across FE/BE/tests. */
function hashSeed(seed: string | number): number {
  const raw = typeof seed === 'number' && Number.isFinite(seed) ? String(seed) : String(seed ?? '0');
  let h = 0x811c9dc5;
  for (let i = 0; i < raw.length; i += 1) {
    h ^= raw.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Mulberry32 deterministic PRNG returning floats in [0, 1). */
export function createLiveToolsRng(seed: string | number = 'sagatree-live-tools'): () => number {
  let state = hashSeed(seed) || 0x6d2b79f5;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pickOne<T>(items: readonly T[], rng: () => number): T {
  if (items.length === 0) {
    throw new Error('Cannot pick from an empty array.');
  }
  const idx = Math.floor(rng() * items.length);
  return items[Math.min(items.length - 1, Math.max(0, idx))]!;
}

export function pickManyUnique<T>(items: readonly T[], count: number, rng: () => number): T[] {
  if (!Number.isFinite(count) || count <= 0) return [];
  const target = Math.max(0, Math.min(items.length, Math.floor(count)));
  const pool = [...items];
  const out: T[] = [];
  for (let i = 0; i < target; i += 1) {
    const idx = Math.floor(rng() * pool.length);
    const chosen = pool.splice(Math.min(pool.length - 1, Math.max(0, idx)), 1)[0]!;
    out.push(chosen);
  }
  return out;
}

export function rollInt(min: number, max: number, rng: () => number): number {
  const lo = Math.ceil(Math.min(min, max));
  const hi = Math.floor(Math.max(min, max));
  return lo + Math.floor(rng() * (hi - lo + 1));
}

export function normalizeNameKey(name: string): string {
  return name.normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();
}

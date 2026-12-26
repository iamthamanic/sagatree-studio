/**
 * Pure Chronicle sort-key codec & numeric comparator (handles negative years & preserves sub-parts).
 * Location: src/app/lorekeeper/workspace/lore-chronicle-sort.ts
 */

const OFFSET_BASE = 500_000_000;
const SORT_KEY_RE = /^(-?\d+)-(\d+)-(\d+)$/;

export function parseChronicleSortKey(raw: string): {
  year: number;
  mid: string;
  day: string;
} {
  const match = raw.trim().match(SORT_KEY_RE);
  if (!match) return { year: 0, mid: '001', day: '001' };
  const parsed = Number.parseInt(match[1], 10);
  if (!Number.isFinite(parsed)) return { year: 0, mid: match[2], day: match[3] };
  // Offset-encoded positive 9-digit keys (e.g. 500000100 = year 100, 499999500 = year -500)
  const isOffsetEncoded = !match[1].startsWith('-') && match[1].length === 9 && parsed >= 100_000_000;
  return {
    year: isOffsetEncoded ? parsed - OFFSET_BASE : parsed,
    mid: match[2],
    day: match[3],
  };
}

export function encodeChronicleSortKey(
  year: number,
  options?: { isStory?: boolean; existingKey?: string | null },
): string {
  const safeYear = Number.isFinite(year) ? Math.trunc(year) : 0;
  const clamped = Math.max(-400_000_000, Math.min(499_999_999, safeYear));
  const offsetYear = String(clamped + OFFSET_BASE).padStart(9, '0');
  if (options?.existingKey) {
    const prev = parseChronicleSortKey(options.existingKey);
    return `${offsetYear}-${prev.mid}-${prev.day}`;
  }
  return `${offsetYear}-${options?.isStory ? '900' : '001'}-001`;
}

export function compareChronicleSortKeys(a: string, b: string): number {
  const pa = parseChronicleSortKey(a);
  const pb = parseChronicleSortKey(b);
  if (pa.year !== pb.year) return pa.year - pb.year;
  const midDiff = Number.parseInt(pa.mid, 10) - Number.parseInt(pb.mid, 10);
  if (midDiff !== 0) return midDiff;
  return Number.parseInt(pa.day, 10) - Number.parseInt(pb.day, 10);
}

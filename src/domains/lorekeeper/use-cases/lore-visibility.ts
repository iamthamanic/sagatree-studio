/**
 * Lore visibility + wikilink helpers (UI-free).
 * Location: src/domains/lorekeeper/use-cases/lore-visibility.ts
 */
import type { LoreVisibility } from '../contracts/lorekeeper.types';

export function canViewLoreVisibility(
  visibility: LoreVisibility | string,
  opts: { readonly isGm: boolean; readonly isOwner: boolean; readonly isMember: boolean },
): boolean {
  if (visibility === 'private') return opts.isOwner || opts.isGm;
  if (visibility === 'gm') return opts.isGm;
  if (visibility === 'public_candidate' || visibility === 'party') {
    return opts.isMember || opts.isGm || opts.isOwner;
  }
  return false;
}

/** Extract `[[Title]]` display titles from markdown (stable IDs resolved server-side). */
export function parseWikilinkTitles(markdown: string): readonly string[] {
  const out: string[] = [];
  const re = /\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(markdown)) !== null) {
    const title = match[1]?.trim();
    if (title && !out.includes(title)) out.push(title);
  }
  return out;
}

/** Deterministic chronological sort key: year*1e6 + month*1e3 + day. */
export function sortKeyFromParts(year: number, month = 1, day = 1): string {
  const y = Number.isFinite(year) ? Math.trunc(year) : 0;
  const m = Math.min(999, Math.max(1, Math.trunc(month)));
  const d = Math.min(999, Math.max(1, Math.trunc(day)));
  return `${String(y).padStart(8, '0')}-${String(m).padStart(3, '0')}-${String(d).padStart(3, '0')}`;
}

/**
 * Lore visibility + wikilink + @-mention helpers (UI-free).
 * Location: src/domains/lorekeeper/use-cases/lore-visibility.ts
 */
import type { LoreVisibility } from '../contracts/lorekeeper.types';

export function canViewLoreVisibility(
  visibility: LoreVisibility | string,
  opts: {
    readonly isGm: boolean;
    readonly isOwner: boolean;
    readonly isMember: boolean;
    readonly visibleToUserIds?: readonly string[];
    readonly actorIds?: readonly string[];
    readonly gmOnly?: boolean;
  },
): boolean {
  if (opts.gmOnly) return opts.isGm;
  if (visibility === 'private') return opts.isOwner || opts.isGm;
  if (visibility === 'gm' || visibility === 'gm_only') return opts.isGm;
  if (visibility === 'selected_players') {
    if (opts.isGm || opts.isOwner) return true;
    const grants = opts.visibleToUserIds ?? [];
    const actors = opts.actorIds ?? [];
    return actors.some((id) => grants.includes(id));
  }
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

/**
 * Extract `@[Multi Word Name]` and `@SingleWord` mentions from markdown while
 * ignoring email addresses (e.g. `foo@bar.com`) by requiring a leading boundary.
 * Normalizes input to NFC so macOS NFD umlauts resolve consistently.
 */
export function parseMentionTokens(markdown: string): readonly string[] {
  const normalized = markdown.normalize('NFC');
  const out: string[] = [];
  const seenLower = new Set<string>();
  const re =
    /(?:^|[\s([>"„*_`|/—–])@(?:\[([^\]\n]{1,120})\]|([\p{L}\p{M}\p{N}_][\p{L}\p{M}\p{N}_'-]{1,79}))/gu;
  let match: RegExpExecArray | null;
  while ((match = re.exec(normalized)) !== null) {
    const isBracketed = match[1] !== undefined;
    const raw = isBracketed
      ? match[1].trim()
      : (match[2] ?? '').trim().replace(/[.,;:!?)'"]+$/, '');
    if (raw.length < 2) continue;
    const key = raw.toLowerCase();
    if (!seenLower.has(key)) {
      seenLower.add(key);
      out.push(raw);
    }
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

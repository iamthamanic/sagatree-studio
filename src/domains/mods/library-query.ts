/**
 * Pure search and kind-filter helpers for the Library Mods view (Issue #1550 Phase 1).
 * Location: src/domains/mods/library-query.ts
 */
import type { LibraryModItem } from './types.ts';

export const MOD_LIBRARY_FILTER_KINDS = ['all', 'look', 'assets', 'rules', 'bundle'] as const;
export type ModLibraryFilterKind = (typeof MOD_LIBRARY_FILTER_KINDS)[number];

export function filterModLibraryItems(
  items: readonly LibraryModItem[],
  searchQuery: string,
  kindFilter: ModLibraryFilterKind,
): LibraryModItem[] {
  const needle = searchQuery.trim().toLowerCase();
  return items.filter((item) => {
    if (kindFilter !== 'all' && item.kind !== kindFilter) return false;
    if (!needle) return true;
    return (
      item.name.toLowerCase().includes(needle) ||
      item.manifestId.toLowerCase().includes(needle) ||
      item.author.toLowerCase().includes(needle) ||
      (item.publicId ?? '').toLowerCase().includes(needle) ||
      (item.description ?? '').toLowerCase().includes(needle)
    );
  });
}

export function countModLibraryByKind(
  items: readonly LibraryModItem[],
): Record<ModLibraryFilterKind, number> {
  const counts: Record<ModLibraryFilterKind, number> = {
    all: items.length,
    look: 0,
    assets: 0,
    rules: 0,
    bundle: 0,
  };
  for (const item of items) {
    if (item.kind === 'look') counts.look += 1;
    else if (item.kind === 'assets') counts.assets += 1;
    else if (item.kind === 'rules') counts.rules += 1;
    else if (item.kind === 'bundle') counts.bundle += 1;
  }
  return counts;
}

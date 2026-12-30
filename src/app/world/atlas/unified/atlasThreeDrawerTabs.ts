/**
 * atlasThreeDrawerTabs — Pure tab taxonomy, tool-to-tab auto-sync mapping, and
 * WAI-ARIA tablist keyboard navigation for `#atlas-tools-drawer`.
 * Location: src/app/world/atlas/unified/atlasThreeDrawerTabs.ts
 */
import type { AtlasThreeToolId } from './atlasThreeWorkstationTypes';

export type AtlasThreeDrawerTabId = 'landscape' | 'city' | 'play' | 'world';

export const ATLAS_THREE_DRAWER_TABS: readonly AtlasThreeDrawerTabId[] = [
  'landscape',
  'city',
  'play',
  'world',
];

/**
 * Resolve which drawer workspace tab owns the given 3D tool.
 * Returns `null` for sticky base navigation/transform tools (`hand`, `select`,
 * `move`, `rotate`, `scale`) so activating them never jumps away from the
 * user's current workspace tab.
 */
export function drawerTabForAtlasTool(tool: AtlasThreeToolId): AtlasThreeDrawerTabId | null {
  switch (tool) {
    case 'height':
    case 'biome':
    case 'road':
      return 'landscape';
    case 'zone':
    case 'prop':
    case 'stamp':
    case 'eraser':
      return 'city';
    case 'token':
    case 'fog':
      return 'play';
    case 'hand':
    case 'select':
    case 'move':
    case 'rotate':
    case 'scale':
      return null;
  }
}

/** WAI-ARIA roving-tabindex keyboard navigation for the single-row drawer tablist. */
export function nextDrawerTabByKey(
  current: AtlasThreeDrawerTabId,
  key: string,
): AtlasThreeDrawerTabId | null {
  const idx = ATLAS_THREE_DRAWER_TABS.indexOf(current);
  if (idx < 0) return null;
  const len = ATLAS_THREE_DRAWER_TABS.length;
  if (key === 'ArrowRight') return ATLAS_THREE_DRAWER_TABS[(idx + 1) % len]!;
  if (key === 'ArrowLeft') return ATLAS_THREE_DRAWER_TABS[(idx - 1 + len) % len]!;
  if (key === 'Home') return ATLAS_THREE_DRAWER_TABS[0]!;
  if (key === 'End') return ATLAS_THREE_DRAWER_TABS[len - 1]!;
  return null;
}

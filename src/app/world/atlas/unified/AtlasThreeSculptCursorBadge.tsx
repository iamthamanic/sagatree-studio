/**
 * AtlasThreeSculptCursorBadge — Viewport-clamped live elevation & delta badge
 * rendered near the terrain sculpt cursor.
 * Location: src/app/world/atlas/unified/AtlasThreeSculptCursorBadge.tsx
 */
import type { AtlasTerrainSculptMode } from '../../../../domains/world/atlas';

export type AtlasSculptCursorBadgeState = {
  readonly px: number;
  readonly py: number;
  readonly stageW: number;
  readonly stageH: number;
  readonly heightM: number;
  readonly deltaM: number | null;
  readonly mode: AtlasTerrainSculptMode;
  readonly targetHeightM: number | null;
  readonly active: boolean;
};

function formatSignedMeters(meters: number): string {
  const rounded = Math.round(meters);
  const normalized = rounded === 0 ? 0 : rounded;
  return normalized >= 0 ? `+${normalized} m` : `${normalized} m`;
}

export function AtlasThreeSculptCursorBadge(props: {
  readonly badge: AtlasSculptCursorBadgeState | null;
  readonly flattenTargetLabel: string;
}) {
  const { badge, flattenTargetLabel } = props;
  if (!badge) return null;

  const badgeW = 196;
  const badgeH = 34;
  const stageW = badge.stageW || 640;
  const stageH = badge.stageH || 480;
  const rawLeft = badge.px + 18 + badgeW > stageW - 8 ? badge.px - badgeW - 18 : badge.px + 18;
  const rawTop = badge.py - 36 < 8 ? badge.py + 22 : badge.py - 36;
  const left = Math.max(8, Math.min(Math.max(8, stageW - badgeW - 8), rawLeft));
  const top = Math.max(8, Math.min(Math.max(8, stageH - badgeH - 8), rawTop));

  const heightStr = formatSignedMeters(badge.heightM);
  const deltaStr =
    badge.active && badge.deltaM !== null ? `Δ ${formatSignedMeters(badge.deltaM)}` : null;
  const showFlattenTarget = badge.mode === 'flatten' && badge.targetHeightM !== null;

  return (
    <div
      data-atlas-sculpt-cursor-badge
      data-atlas-sculpt-height={Math.round(badge.heightM)}
      data-atlas-sculpt-delta={badge.active && badge.deltaM !== null ? Math.round(badge.deltaM) : ''}
      className="pointer-events-none absolute z-[12] inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-border/90 bg-card/92 px-2 py-1 font-mono text-[11px] font-semibold tabular-nums text-foreground backdrop-blur-sm"
      style={{ left: `${left}px`, top: `${top}px` }}
      aria-live="off"
    >
      <span>{heightStr}</span>
      {showFlattenTarget ? (
        <span className="text-accent">
          {flattenTargetLabel}: {formatSignedMeters(badge.targetHeightM!)}
        </span>
      ) : deltaStr ? (
        <span className={Math.abs(badge.deltaM ?? 0) >= 0.5 ? 'text-accent' : 'text-muted-foreground'}>
          ({deltaStr})
        </span>
      ) : null}
    </div>
  );
}

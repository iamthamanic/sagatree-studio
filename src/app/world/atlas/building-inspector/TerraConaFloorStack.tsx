/**
 * TerraConaFloorStack — Visual clickable floor stack (`2. OG`, `1. OG`, `EG`, `Keller`,
 * `Geheim-UG`), room summaries per floor, simple +/- floor stepper, plain-language switches,
 * dungeon style select, and Advanced/Reforge block (`<details open>` so E2E sees Reforge).
 * Location: src/app/world/atlas/building-inspector/TerraConaFloorStack.tsx
 */
import { useMemo, useState } from 'react';
import {
  ArrowsClockwise,
  DoorOpen,
  EyeSlash,
  LockSimple,
  Minus,
  Plus,
  Stack,
} from '@phosphor-icons/react';
import { Button } from '../../../../shared/ui/button';
import { Label } from '../../../../shared/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../../../shared/ui/select';
import {
  TERRA_CONA_INTERIOR_DUNGEON_THEMES,
  nextTerraConaInteriorSeedOffset,
  type TerraConaInteriorDungeonTheme,
} from '../../../../domains/world/atlas';
import {
  buildTerraConaBuildingInteriorDoc,
  type previewTerraConaBuildingInteriorMeta,
} from '../../../../domains/world/terra-cona';

type TerraConaBuildingInteriorMeta = ReturnType<typeof previewTerraConaBuildingInteriorMeta>;
import type { TerraConaBuildingPickHit } from '../../../../infrastructure/world/atlas-three';
import { useLocale } from '../../../../lib/i18n';
import {
  getDungeonThemeLabel,
  summarizeBuildingFloorRooms,
  type TerraConaBuildingEditPatch,
} from './building-inspector-meta';

export type TerraConaFloorStackProps = {
  readonly idPrefix: string;
  readonly hit: TerraConaBuildingPickHit;
  readonly interiorMeta: TerraConaBuildingInteriorMeta;
  readonly effectiveSeedOffset: number | undefined;
  readonly isPersisted: boolean;
  readonly showGm: boolean;
  readonly isPlayerView: boolean;
  readonly isDungeonPoi: boolean;
  readonly blockedForPlayer: boolean;
  readonly onEnter?: (hit: TerraConaBuildingPickHit) => void;
  readonly onUpdate?: (hit: TerraConaBuildingPickHit, patch: TerraConaBuildingEditPatch) => void;
  readonly onReforgePersisted?: (hit: TerraConaBuildingPickHit) => void;
};

export function TerraConaFloorStack({
  idPrefix,
  hit,
  interiorMeta,
  effectiveSeedOffset,
  isPersisted,
  showGm,
  isPlayerView,
  isDungeonPoi,
  blockedForPlayer,
  onEnter,
  onUpdate,
  onReforgePersisted,
}: TerraConaFloorStackProps) {
  const { t, locale } = useLocale();
  const [confirmReforgeOpen, setConfirmReforgeOpen] = useState(false);
  const showConfirmReforge = confirmReforgeOpen && isPersisted && showGm;

  const previewDoc = useMemo(() => {
    try {
      return buildTerraConaBuildingInteriorDoc({
        capital: hit.capital,
        buildingId: hit.buildingId,
        assetId: hit.assetId,
        landmark: hit.landmark,
        customName: hit.customName,
        kind: hit.kind,
        siteName: hit.siteName,
        scale: hit.scale,
        interiorUpperFloors: interiorMeta.upperFloors,
        interiorHasCellar: interiorMeta.hasCellar,
        interiorHasSecretDungeon: showGm ? interiorMeta.hasSecretDungeon : false,
        interiorDungeonTheme: interiorMeta.dungeonTheme,
        interiorSeedOffset: effectiveSeedOffset,
        interiorSecretForPlayers: showGm ? interiorMeta.secretForPlayers : false,
      }).doc;
    } catch {
      return null;
    }
  }, [hit, interiorMeta, showGm, effectiveSeedOffset]);

  const stackLevels = useMemo(() => {
    const out: Array<{
      level: number;
      label: string;
      secret: boolean;
      roomsSummary: string;
    }> = [];
    for (let lvl = interiorMeta.upperFloors; lvl >= 1; lvl -= 1) {
      out.push({
        level: lvl,
        label: locale === 'en' ? `Floor ${lvl}` : `${lvl}. OG`,
        secret: false,
        roomsSummary: previewDoc ? summarizeBuildingFloorRooms(previewDoc, lvl, locale) : '',
      });
    }
    out.push({
      level: 0,
      label: locale === 'en' ? (isDungeonPoi ? 'Entrance' : 'Ground floor') : isDungeonPoi ? 'Eingang' : 'EG',
      secret: false,
      roomsSummary: previewDoc ? summarizeBuildingFloorRooms(previewDoc, 0, locale) : '',
    });
    if (interiorMeta.hasCellar) {
      out.push({
        level: -1,
        label: isDungeonPoi
          ? locale === 'en' ? 'Dungeon level' : 'Dungeon-Ebene'
          : t('editors.atlas.inspector.cellar'),
        secret: false,
        roomsSummary: previewDoc ? summarizeBuildingFloorRooms(previewDoc, -1, locale, 4) : '',
      });
    }
    if (showGm && interiorMeta.hasSecretDungeon) {
      out.push({
        level: -2,
        label: isDungeonPoi
          ? locale === 'en' ? 'Secret sanctum' : 'Geheimes Heiligtum'
          : locale === 'en' ? 'Secret basement' : 'Geheim-UG',
        secret: true,
        roomsSummary: previewDoc ? summarizeBuildingFloorRooms(previewDoc, -2, locale, 5) : '',
      });
    }
    return out;
  }, [interiorMeta, isDungeonPoi, showGm, previewDoc, locale, t]);

  const triggerReforge = () => {
    if (!showGm) return;
    if (isPersisted) {
      setConfirmReforgeOpen(true);
      return;
    }
    onUpdate?.(hit, {
      interiorSeedOffset: nextTerraConaInteriorSeedOffset(hit.interiorSeedOffset),
    });
  };

  return (
    <div className="space-y-2.5 border-t border-border/70 pt-2.5" data-terra-cona-interior-section>
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
          <Stack className="size-3.5 shrink-0" weight="regular" aria-hidden />
          {t('editors.atlas.inspector.floorStackTitle')}
        </h3>
        {isPersisted && showGm ? (
          <span
            className="inline-flex items-center gap-1 rounded border border-primary/50 bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary"
            title={t('editors.atlas.inspector.protectedHint')}
          >
            <LockSimple className="size-3" weight="regular" aria-hidden />
            {t('editors.atlas.inspector.protected')}
          </span>
        ) : null}
      </div>

      {/* Clickable Floor Stack */}
      <div className="space-y-1" role="list" aria-label={t('editors.atlas.inspector.floorStackTitle')}>
        {stackLevels.map((fl) => {
          const isClickable = Boolean(onEnter && !blockedForPlayer);
          return (
            <button
              key={fl.level}
              type="button"
              role="listitem"
              disabled={!isClickable}
              onClick={() => isClickable && onEnter?.(hit)}
              className={`flex min-h-11 w-full items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-default disabled:opacity-75 ${
                fl.secret
                  ? 'border-accent/55 bg-accent/10 text-foreground hover:border-accent'
                  : fl.level === 0
                    ? 'border-primary/45 bg-primary/10 text-foreground hover:border-accent'
                    : 'border-border/80 bg-card/60 text-foreground hover:border-accent'
              }`}
            >
              <span className="flex min-w-14 shrink-0 items-center gap-1 text-[11px] font-bold">
                {fl.secret ? (
                  <LockSimple className="size-3.5 shrink-0 text-accent" weight="regular" aria-hidden />
                ) : fl.level === 0 ? (
                  <DoorOpen className="size-3.5 shrink-0 text-primary" weight="regular" aria-hidden />
                ) : null}
                <span>{fl.label}</span>
              </span>
              <span className="min-w-0 flex-1 truncate text-[10px] text-muted-foreground">
                {fl.roomsSummary}
              </span>
              {fl.secret ? (
                <EyeSlash className="size-3.5 shrink-0 text-accent" weight="regular" aria-hidden />
              ) : null}
            </button>
          );
        })}
      </div>

      {blockedForPlayer && isPlayerView ? (
        <p className="rounded border border-border bg-muted/40 px-2.5 py-2 text-xs text-muted-foreground">
          {t('editors.atlas.inspector.blockedForPlayer')}
        </p>
      ) : null}

      {showGm && onUpdate ? (
        <div className="space-y-2">
          {isPersisted ? (
            <p className="text-[11px] leading-snug text-muted-foreground">
              {t('editors.atlas.inspector.manualSaveNote')}
            </p>
          ) : null}

          {/* Floor stepper + accessible Select + Dungeon style (full-width rows so Select never crushes) */}
          <div className="space-y-2">
            <div>
              <Label htmlFor={`${idPrefix}-og`} className="text-[11px]">
                {t('editors.atlas.inspector.floorsLabel')}
              </Label>
              <div className="mt-0.5 flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={isPersisted || interiorMeta.upperFloors <= 0}
                  aria-label={t('editors.atlas.inspector.removeFloor')}
                  onClick={() => onUpdate(hit, { interiorUpperFloors: Math.max(0, interiorMeta.upperFloors - 1) })}
                  className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-md border border-border bg-card/70 text-foreground hover:border-accent hover:text-accent disabled:opacity-40"
                >
                  <Minus className="size-3.5" weight="regular" aria-hidden />
                </button>
                <Select
                  disabled={isPersisted}
                  value={String(interiorMeta.upperFloors)}
                  onValueChange={(value) => onUpdate(hit, { interiorUpperFloors: Number(value) })}
                >
                  <SelectTrigger
                    id={`${idPrefix}-og`}
                    data-terra-cona-interior-floors
                    disabled={isPersisted}
                    className="min-h-11 min-w-0 flex-1 rounded-md border border-border bg-background px-2.5 text-xs text-foreground disabled:opacity-50"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="0" className="min-h-11 text-xs">0 OG</SelectItem>
                    <SelectItem value="1" className="min-h-11 text-xs">1 OG</SelectItem>
                    <SelectItem value="2" className="min-h-11 text-xs">2 OG</SelectItem>
                    <SelectItem value="3" className="min-h-11 text-xs">3 OG</SelectItem>
                    <SelectItem value="4" className="min-h-11 text-xs">4 OG</SelectItem>
                  </SelectContent>
                </Select>
                <button
                  type="button"
                  disabled={isPersisted || interiorMeta.upperFloors >= 4}
                  aria-label={t('editors.atlas.inspector.addFloor')}
                  onClick={() => onUpdate(hit, { interiorUpperFloors: Math.min(4, interiorMeta.upperFloors + 1) })}
                  className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-md border border-border bg-card/70 text-foreground hover:border-accent hover:text-accent disabled:opacity-40"
                >
                  <Plus className="size-3.5" weight="regular" aria-hidden />
                </button>
              </div>
            </div>
            <div>
              <Label htmlFor={`${idPrefix}-theme`} className="text-[11px]">
                {t('editors.atlas.inspector.dungeonStyle')}
              </Label>
              <Select
                disabled={isPersisted}
                value={interiorMeta.dungeonTheme}
                onValueChange={(value) =>
                  onUpdate(hit, { interiorDungeonTheme: value as TerraConaInteriorDungeonTheme })
                }
              >
                <SelectTrigger
                  id={`${idPrefix}-theme`}
                  data-terra-cona-interior-theme
                  disabled={isPersisted}
                  className="mt-0.5 min-h-11 w-full rounded-md border border-border bg-background px-2.5 text-xs text-foreground disabled:opacity-50"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TERRA_CONA_INTERIOR_DUNGEON_THEMES.map((theme) => (
                    <SelectItem key={theme} value={theme} className="min-h-11 text-xs">
                      {getDungeonThemeLabel(theme, locale)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Plain-language switches */}
          <div className="space-y-1.5">
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                role="switch"
                aria-checked={interiorMeta.hasCellar}
                disabled={isPersisted}
                data-terra-cona-interior-cellar
                onClick={() => onUpdate(hit, { interiorHasCellar: !interiorMeta.hasCellar })}
                className={`flex min-h-11 min-w-0 items-center justify-between gap-1 rounded-md border px-2.5 text-[11px] font-semibold transition-colors disabled:opacity-50 ${
                  interiorMeta.hasCellar
                    ? 'border-primary bg-primary/15 text-foreground'
                    : 'border-border bg-card/70 text-foreground hover:border-accent hover:text-accent'
                }`}
              >
                <span className="min-w-0 truncate">{t('editors.atlas.inspector.cellar')}</span>
                <span className="shrink-0">{interiorMeta.hasCellar ? t('editors.atlas.inspector.on') : t('editors.atlas.inspector.off')}</span>
              </button>
              <button
                type="button"
                role="switch"
                aria-checked={interiorMeta.hasSecretDungeon}
                disabled={isPersisted}
                data-terra-cona-interior-secret-dungeon
                title={t('editors.atlas.inspector.secretArea')}
                onClick={() => onUpdate(hit, { interiorHasSecretDungeon: !interiorMeta.hasSecretDungeon })}
                className={`flex min-h-11 min-w-0 items-center justify-between gap-1 rounded-md border px-2.5 text-[11px] font-semibold transition-colors disabled:opacity-50 ${
                  interiorMeta.hasSecretDungeon
                    ? 'border-primary bg-primary/15 text-foreground'
                    : 'border-border bg-card/70 text-foreground hover:border-accent hover:text-accent'
                }`}
              >
                <span className="min-w-0 truncate">{locale === 'en' ? 'Secret area' : 'Geheim-UG'}</span>
                <span className="shrink-0">{interiorMeta.hasSecretDungeon ? t('editors.atlas.inspector.on') : t('editors.atlas.inspector.off')}</span>
              </button>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={interiorMeta.secretForPlayers}
              disabled={isPersisted}
              data-terra-cona-interior-secret-toggle
              onClick={() => onUpdate(hit, { interiorSecretForPlayers: !interiorMeta.secretForPlayers })}
              className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-lg border px-2.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                interiorMeta.secretForPlayers
                  ? 'border-primary bg-primary/15 text-foreground'
                  : 'border-border bg-card/70 text-foreground hover:border-accent hover:text-accent'
              }`}
            >
              <span className="inline-flex items-center gap-1.5">
                <EyeSlash className="size-4 shrink-0" weight="regular" aria-hidden />
                {t('editors.atlas.inspector.hideFromPlayers')}
              </span>
              <span className="text-[11px] font-bold">
                {interiorMeta.secretForPlayers ? t('editors.atlas.inspector.on') : t('editors.atlas.inspector.off')}
              </span>
            </button>
          </div>

          {/* Technical Seed & Reforge under Advanced (open by default so E2E sees Reforge immediately) */}
          <details open className="rounded-lg border border-border/70 bg-background/40 p-2">
            <summary className="min-h-9 cursor-pointer select-none text-[11px] font-bold uppercase tracking-wider text-muted-foreground hover:text-accent">
              {t('editors.atlas.inspector.advancedTitle')}
            </summary>
            <div className="mt-2 space-y-2">
              <p className="font-mono text-[10px] text-muted-foreground tabular-nums">
                Seed #{interiorMeta.seed.toString(16).toUpperCase()}
              </p>
              {!showConfirmReforge ? (
                <Button
                  type="button"
                  variant="outline"
                  data-terra-cona-interior-reforge
                  className="min-h-11 w-full gap-1.5 text-xs font-semibold"
                  onClick={triggerReforge}
                >
                  <ArrowsClockwise className="size-4 shrink-0" weight="regular" aria-hidden />
                  <span>
                    {isPersisted
                      ? t('editors.atlas.inspector.reforgeUnlock')
                      : t('editors.atlas.inspector.reforge')}
                  </span>
                </Button>
              ) : (
                <div className="space-y-2 rounded-lg border border-destructive/60 bg-destructive/10 p-2.5" role="alert" data-terra-cona-reforge-confirm>
                  <p className="text-[11px] font-semibold text-foreground">{t('editors.atlas.inspector.reforgeWarning')}</p>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="destructive"
                      data-terra-cona-reforge-confirm-btn
                      className="min-h-11 flex-1 text-xs font-semibold"
                      onClick={() => {
                        setConfirmReforgeOpen(false);
                        onReforgePersisted?.(hit);
                      }}
                    >
                      {t('editors.atlas.inspector.reforgeConfirm')}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-11 px-3 text-xs"
                      onClick={() => setConfirmReforgeOpen(false)}
                    >
                      {t('editors.atlas.inspector.cancel')}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </details>
        </div>
      ) : null}
    </div>
  );
}

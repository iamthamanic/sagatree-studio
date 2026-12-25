/**
 * TerraConaBuildingInspector — Embedded context inspector inside the right-hand `Werkzeuge`
 * drawer (`#atlas-tools-drawer`), plus the 54-asset Meshopt prefab placement library and the
 * compact interior context bar shown while editing a building's rooms/floors/dungeons.
 * Location: src/app/world/atlas/TerraConaBuildingInspector.tsx
 *
 * Owner UX contract (no floating parallel popups!):
 * - Selecting any 3D Terra Cona building opens/focuses `#atlas-tools-drawer` with:
 *   1. Name & Typ (custom name, 54-asset selector, GM-only note)
 *   2. Transform (X/Z numeric, move-on-map + 3D gizmo axes hint, rotation, scale)
 *   3. Innenraum & Dungeon (floors/cellar/secret dungeon/theme/seed, "Geheim für Spieler",
 *      "Innenraum / Dungeon öffnen & bearbeiten" Cyan CTA, "Neu generieren (Reforge)" with
 *      manual-edit lock & confirmation when already persisted in SQLite)
 *   4. Entfernen (destructive button with Undo/Redo & persistent tombstone)
 * - Design tokens: Cyan (`primary`) = selected/primary CTA, Gold (`accent`) = hover/accent,
 *   Danger (`destructive`) = delete. Phosphor icons only. All touch targets >= 44px (`min-h-11`).
 */
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  ArrowCounterClockwise,
  ArrowLeft,
  ArrowsClockwise,
  ArrowsOutCardinal,
  Buildings,
  DoorOpen,
  EyeSlash,
  LockSimple,
  MagnifyingGlass,
  Plus,
  Trash,
  X,
} from '@phosphor-icons/react';
import { Button } from '../../../shared/ui/button';
import { Input } from '../../../shared/ui/input';
import { Label } from '../../../shared/ui/label';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '../../../shared/ui/select';
import {
  TERRA_CONA_INTERIOR_DUNGEON_THEMES,
  nextTerraConaInteriorSeedOffset,
  type TerraConaInteriorDungeonTheme,
  type TerraConaInteriorOptionsFields,
} from '../../../domains/world/atlas';
import {
  TERRA_CONA_ASSET_BY_ID,
  TERRA_CONA_ASSET_CATALOG,
  previewTerraConaBuildingInteriorMeta,
  resolveTerraConaAssetLabel,
  terraConaBuildingKey,
  terraConaBuildingShortLabel,
  type TerraConaAssetDef,
  type TerraConaAssetStyleGroup,
} from '../../../domains/world/auenwelt';
import type { TerraConaBuildingPickHit } from '../../../infrastructure/world/atlas-three';

export type TerraConaBuildingEditPatch = {
  readonly x?: number;
  readonly z?: number;
  readonly rotationRad?: number;
  readonly scale?: number;
  readonly assetId?: string;
  readonly customName?: string;
  readonly gmNote?: string;
} & TerraConaInteriorOptionsFields;

export type TerraConaBuildingCardProps = {
  readonly hit: TerraConaBuildingPickHit;
  readonly isPersisted: boolean;
  readonly persistedSeedOffset?: number;
  readonly canEdit: boolean;
  readonly isPlayerView: boolean;
  readonly isMoving: boolean;
  readonly onClose: () => void;
  readonly onEnter?: (hit: TerraConaBuildingPickHit) => void;
  readonly onUpdate?: (hit: TerraConaBuildingPickHit, patch: TerraConaBuildingEditPatch) => void;
  readonly onDelete?: (hit: TerraConaBuildingPickHit) => void;
  readonly onRestore?: (hit: TerraConaBuildingPickHit) => void;
  readonly onReforgePersisted?: (hit: TerraConaBuildingPickHit) => void;
  readonly onToggleMoveMode?: (buildingId: string | null) => void;
  readonly onBatchStart?: () => void;
  readonly onBatchEnd?: () => void;
};

function assetRoleLabelDe(role: TerraConaAssetDef['role']): string {
  switch (role) {
    case 'landmark':
      return 'Wahrzeichen';
    case 'infra':
      return 'Infrastruktur';
    default:
      return 'Gebäude';
  }
}

function dungeonThemeLabelDe(theme: TerraConaInteriorDungeonTheme): string {
  switch (theme) {
    case 'ancient':
      return 'Antik (Stein)';
    case 'grim':
      return 'Düster (Krypta)';
    case 'molten':
      return 'Vulkanisch (Glut)';
    case 'verdant':
      return 'Überwuchert (Hain)';
    case 'frost':
      return 'Frost (Eis)';
  }
}

function styleGroupLabelDe(group: TerraConaAssetStyleGroup): string {
  switch (group) {
    case 'europa':
      return 'Europa';
    case 'mittelmeer':
      return 'Mittelmeer';
    case 'japan':
      return 'Japan';
    case 'steppe':
      return 'Steppe';
    case 'latam':
      return 'LatAm';
    case 'afrika':
      return 'Afrika';
    case 'orkland':
      return 'Orkland';
  }
}

const TERRA_CONA_STYLE_FILTERS: readonly (readonly ['all' | TerraConaAssetStyleGroup, string])[] = [
  ['all', 'Alle Stile'],
  ['europa', 'Europa'],
  ['mittelmeer', 'Mittelmeer'],
  ['japan', 'Japan'],
  ['steppe', 'Steppe'],
  ['latam', 'LatAm'],
  ['afrika', 'Afrika'],
  ['orkland', 'Orkland'],
];

export function formatTerraConaAssetLabel(id: string): string {
  return resolveTerraConaAssetLabel(id);
}

export function TerraConaBuildingCard({
  hit,
  isPersisted,
  persistedSeedOffset,
  canEdit,
  isPlayerView,
  isMoving,
  onClose,
  onEnter,
  onUpdate,
  onDelete,
  onRestore,
  onReforgePersisted,
  onToggleMoveMode,
  onBatchStart,
  onBatchEnd,
}: TerraConaBuildingCardProps) {
  const idPrefix = useId();
  type DraftEntry = { readonly base: string; readonly value: string };
  const [draftName, setDraftName] = useState<DraftEntry | null>(null);
  const [draftNote, setDraftNote] = useState<DraftEntry | null>(null);
  const [draftX, setDraftX] = useState<DraftEntry | null>(null);
  const [draftZ, setDraftZ] = useState<DraftEntry | null>(null);
  const [failedPreviewId, setFailedPreviewId] = useState<string | null>(null);
  const [confirmReforgeOpen, setConfirmReforgeOpen] = useState(false);

  const sliderBatchActiveRef = useRef(false);
  const onBatchEndRef = useRef(onBatchEnd);
  onBatchEndRef.current = onBatchEnd;
  const endSliderBatch = () => {
    if (!sliderBatchActiveRef.current) return;
    sliderBatchActiveRef.current = false;
    onBatchEndRef.current?.();
  };
  const startSliderBatch = () => {
    if (sliderBatchActiveRef.current) return;
    sliderBatchActiveRef.current = true;
    onBatchStart?.();
  };
  useEffect(() => {
    return () => {
      if (sliderBatchActiveRef.current) {
        sliderBatchActiveRef.current = false;
        onBatchEndRef.current?.();
      }
    };
  }, []);

  const baseName = hit.customName ?? '';
  const baseNote = hit.gmNote ?? '';
  const baseX = String(Math.round(hit.worldX * 10) / 10);
  const baseZ = String(Math.round(hit.worldZ * 10) / 10);
  const displayName = draftName && draftName.base === baseName ? draftName.value : baseName;
  const displayNote = draftNote && draftNote.base === baseNote ? draftNote.value : baseNote;
  const displayX = draftX && draftX.base === baseX ? draftX.value : baseX;
  const displayZ = draftZ && draftZ.base === baseZ ? draftZ.value : baseZ;

  const label = terraConaBuildingShortLabel({
    capital: hit.capital,
    buildingId: hit.buildingId,
    assetId: hit.assetId,
    landmark: hit.landmark,
    customName: hit.customName,
    kind: hit.kind,
    siteName: hit.siteName,
  });
  const showGm = canEdit && !isPlayerView;
  const showConfirmReforge = confirmReforgeOpen && isPersisted && showGm;
  const effectiveSeedOffset =
    isPersisted && persistedSeedOffset !== undefined
      ? persistedSeedOffset
      : hit.interiorSeedOffset;
  const isDungeonPoi = hit.kind === 'dungeon_poi';
  const kindBadge =
    hit.kind === 'dungeon_poi'
      ? 'Dungeon / POI'
      : hit.kind === 'secondary_town'
        ? 'Siedlung'
        : hit.kind === 'custom_building'
          ? 'Platziert'
          : hit.landmark
            ? 'Wahrzeichen'
            : null;
  const rotDeg = Math.round((hit.rotationRad * 180) / Math.PI);
  const bKey = terraConaBuildingKey({ capital: hit.capital, buildingId: hit.buildingId });

  const interiorMeta = useMemo(
    () =>
      previewTerraConaBuildingInteriorMeta({
        capital: hit.capital,
        buildingId: hit.buildingId,
        assetId: hit.assetId,
        landmark: hit.landmark,
        customName: hit.customName,
        kind: hit.kind,
        siteName: hit.siteName,
        ...(showGm
          ? {
              interiorUpperFloors: hit.interiorUpperFloors,
              interiorHasCellar: hit.interiorHasCellar,
              interiorHasSecretDungeon: hit.interiorHasSecretDungeon,
              interiorDungeonTheme: hit.interiorDungeonTheme,
              interiorSeedOffset: effectiveSeedOffset,
              interiorSecretForPlayers: hit.interiorSecretForPlayers,
            }
          : {}),
      }),
    [hit, showGm, effectiveSeedOffset],
  );

  const groupedAssets = useMemo(() => {
    const groups = new Map<TerraConaAssetStyleGroup, TerraConaAssetDef[]>();
    for (const def of TERRA_CONA_ASSET_CATALOG) {
      const list = groups.get(def.styleGroup) ?? [];
      list.push(def);
      groups.set(def.styleGroup, list);
    }
    return [...groups.entries()];
  }, []);

  const enterLabel = showGm
    ? 'Innenraum / Dungeon öffnen & bearbeiten'
    : isDungeonPoi
      ? 'Dungeon betreten'
      : 'Haus betreten';

  const blockedForPlayer =
    isPlayerView && (!isPersisted || hit.interiorSecretForPlayers === true);
  const floorSummary = showGm
    ? [
        'EG',
        ...(interiorMeta.upperFloors === 1
          ? ['1. OG']
          : interiorMeta.upperFloors > 1
            ? [`1–${interiorMeta.upperFloors}. OG`]
            : []),
        ...(interiorMeta.hasCellar
          ? [isDungeonPoi ? 'Dungeon-Ebene' : 'Keller']
          : []),
        ...(interiorMeta.hasSecretDungeon
          ? [isDungeonPoi ? 'Geheimes Heiligtum (GM)' : 'Geheimer Dungeon (GM)']
          : []),
      ].join(' · ')
    : isDungeonPoi
      ? 'Eingang · Dungeon-Ebene'
      : 'EG · OG · Keller';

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
    <section
      role="region"
      aria-label={`Gebäude-Inspector ${label}`}
      data-terra-cona-building-card
      data-terra-cona-building-id={hit.buildingId}
      data-terra-cona-building-key={bKey}
      data-terra-cona-building-kind={hit.kind}
      className="w-full min-w-0 space-y-3 rounded-xl border border-primary/65 bg-background/75 p-3"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="truncate text-sm font-bold text-foreground">{label}</span>
            <span
              className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                isPersisted
                  ? 'border-primary/60 bg-primary/15 text-primary'
                  : 'border-border bg-muted/60 text-muted-foreground'
              }`}
            >
              {isPersisted ? 'Gespeichert' : 'On-Demand'}
            </span>
            {kindBadge ? (
              <span className="rounded border border-accent/40 bg-accent/10 px-1.5 py-0.5 text-[10px] font-semibold text-foreground">
                {kindBadge}
              </span>
            ) : null}
          </div>
          <p className="mt-0.5 truncate text-xs text-muted-foreground">
            {hit.siteName ? `${hit.siteName} · ` : ''}
            {hit.capital} · {hit.realm}
          </p>
        </div>
        <button
          type="button"
          aria-label="Gebäudeauswahl schließen"
          className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg border border-border bg-card/80 text-foreground transition-colors hover:border-accent hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          onClick={onClose}
        >
          <X className="size-4" weight="regular" aria-hidden />
        </button>
      </div>

      {/* 1. Name & Typ (GM only) */}
      {showGm && onUpdate ? (
        <div className="space-y-2 border-t border-border/70 pt-2.5" data-terra-cona-building-editor>
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            Name &amp; Typ
          </h3>
          <div>
            <Label htmlFor={`${idPrefix}-name`} className="text-[11px]">
              Gebäudename
            </Label>
            <Input
              id={`${idPrefix}-name`}
              data-terra-cona-edit-name
              maxLength={80}
              placeholder={label}
              value={displayName}
              onChange={(ev) => {
                const val = ev.target.value;
                setDraftName({ base: baseName, value: val });
                onUpdate(hit, { customName: val });
              }}
              onBlur={() => setDraftName(null)}
              className="min-h-11 w-full text-xs"
            />
          </div>
          <div>
            <Label htmlFor={`${idPrefix}-asset`} className="text-[11px]">
              Meshopt-Asset / Stil ({TERRA_CONA_ASSET_CATALOG.length})
            </Label>
            <div className="mt-1 flex items-center gap-2">
              {(() => {
                const currentDef = TERRA_CONA_ASSET_BY_ID.get(hit.assetId);
                if (!currentDef || failedPreviewId === currentDef.id) {
                  return (
                    <div
                      aria-hidden
                      className="flex size-12 shrink-0 items-center justify-center rounded-md border border-border bg-secondary text-muted-foreground"
                    >
                      <Buildings className="size-5" weight="regular" />
                    </div>
                  );
                }
                return (
                  /* Matches opaque studio WebP backdrop (#1E293B) from generate-terra-cona-thumbnails.mjs */
                  <img
                    src={currentDef.thumbnailUrl}
                    alt={currentDef.labelDe}
                    width={48}
                    height={48}
                    decoding="async"
                    onError={() => setFailedPreviewId(currentDef.id)}
                    className="size-12 shrink-0 rounded-md border border-border bg-[#1E293B] object-cover"
                  />
                );
              })()}
              <Select
                value={hit.assetId}
                onValueChange={(value) => onUpdate(hit, { assetId: value })}
              >
                <SelectTrigger
                  id={`${idPrefix}-asset`}
                  data-terra-cona-edit-asset
                  data-terra-cona-asset-value={hit.assetId}
                  className="min-h-11 min-w-0 flex-1 rounded-md border border-border bg-background px-2 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="max-h-72">
                  {!TERRA_CONA_ASSET_BY_ID.has(hit.assetId) ? (
                    <SelectItem value={hit.assetId} className="min-h-11 text-xs">
                      {formatTerraConaAssetLabel(hit.assetId)} (Benutzerdefiniert)
                    </SelectItem>
                  ) : null}
                  {groupedAssets.map(([group, defs]) => (
                    <SelectGroup key={group}>
                      <SelectLabel>{styleGroupLabelDe(group)}</SelectLabel>
                      {defs.map((def) => (
                        <SelectItem key={def.id} value={def.id} className="min-h-11 text-xs">
                          {formatTerraConaAssetLabel(def.id)} ({assetRoleLabelDe(def.role)})
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div>
            <Label htmlFor={`${idPrefix}-note`} className="text-[11px]">
              GM-Notiz (nur für GM sichtbar)
            </Label>
            <Input
              id={`${idPrefix}-note`}
              data-terra-cona-edit-note
              maxLength={240}
              placeholder="Versteckte Notiz, Quest-Hook …"
              value={displayNote}
              onChange={(ev) => {
                const val = ev.target.value;
                setDraftNote({ base: baseNote, value: val });
                onUpdate(hit, { gmNote: val });
              }}
              onBlur={() => setDraftNote(null)}
              className="min-h-11 w-full text-xs"
            />
          </div>
        </div>
      ) : null}

      {/* 2. Transform (GM only) */}
      {showGm && onUpdate ? (
        <div className="space-y-2 border-t border-border/70 pt-2.5">
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            Transform
          </h3>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label htmlFor={`${idPrefix}-x`} className="text-[11px]">
                X-Position
              </Label>
              <Input
                id={`${idPrefix}-x`}
                data-terra-cona-edit-x
                type="number"
                step="0.5"
                value={displayX}
                onChange={(ev) => {
                  const raw = ev.target.value;
                  setDraftX({ base: baseX, value: raw });
                  if (raw.trim() === '') return;
                  const val = Number(raw);
                  if (Number.isFinite(val)) onUpdate(hit, { x: val });
                }}
                onBlur={() => setDraftX(null)}
                className="min-h-11 w-full text-xs"
              />
            </div>
            <div>
              <Label htmlFor={`${idPrefix}-z`} className="text-[11px]">
                Z-Position
              </Label>
              <Input
                id={`${idPrefix}-z`}
                data-terra-cona-edit-z
                type="number"
                step="0.5"
                value={displayZ}
                onChange={(ev) => {
                  const raw = ev.target.value;
                  setDraftZ({ base: baseZ, value: raw });
                  if (raw.trim() === '') return;
                  const val = Number(raw);
                  if (Number.isFinite(val)) onUpdate(hit, { z: val });
                }}
                onBlur={() => setDraftZ(null)}
                className="min-h-11 w-full text-xs"
              />
            </div>
          </div>

          {onToggleMoveMode ? (
            <Button
              type="button"
              variant={isMoving ? 'default' : 'outline'}
              data-terra-cona-move-mode
              className="min-h-11 w-full gap-1.5 text-xs font-semibold"
              onClick={() => onToggleMoveMode(isMoving ? null : hit.buildingId)}
            >
              <ArrowsOutCardinal className="size-4 shrink-0" weight="regular" aria-hidden />
              <span>{isMoving ? 'Auf Karte klicken … (Esc abbricht)' : 'Auf Karte versetzen'}</span>
            </Button>
          ) : null}
          <p className="text-[11px] text-muted-foreground">
            Tipp: 3D-Gizmo-Achsen (X Gold / Z Cyan) direkt am Gebäude ziehen.
          </p>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label htmlFor={`${idPrefix}-rot`} className="text-[11px]">
                Drehung ({rotDeg}°)
              </Label>
              <input
                id={`${idPrefix}-rot`}
                data-terra-cona-edit-rotation
                type="range"
                min={-180}
                max={180}
                step={5}
                value={rotDeg}
                onPointerDown={startSliderBatch}
                onPointerUp={endSliderBatch}
                onPointerCancel={endSliderBatch}
                onBlur={endSliderBatch}
                onChange={(ev) =>
                  onUpdate(hit, { rotationRad: (Number(ev.target.value) * Math.PI) / 180 })
                }
                className="min-h-11 w-full accent-primary"
              />
            </div>
            <div>
              <Label htmlFor={`${idPrefix}-scale`} className="text-[11px]">
                Skalierung ({hit.scale.toFixed(2)}×)
              </Label>
              <input
                id={`${idPrefix}-scale`}
                data-terra-cona-edit-scale
                type="range"
                min={40}
                max={300}
                step={5}
                value={Math.round(hit.scale * 100)}
                onPointerDown={startSliderBatch}
                onPointerUp={endSliderBatch}
                onPointerCancel={endSliderBatch}
                onBlur={endSliderBatch}
                onChange={(ev) => onUpdate(hit, { scale: Number(ev.target.value) / 100 })}
                className="min-h-11 w-full accent-primary"
              />
            </div>
          </div>
        </div>
      ) : null}

      {/* 3. Innenraum & Dungeon (directly inside the SAME Werkzeuge drawer!) */}
      <div
        className="space-y-2.5 border-t border-border/70 pt-2.5"
        data-terra-cona-interior-section
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            Innenraum &amp; Dungeon
          </h3>
          {isPersisted && showGm ? (
            <span
              className="inline-flex items-center gap-1 rounded border border-primary/50 bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary"
              title="Manuell bearbeitet — Reforge ist zum Schutz gesperrt"
            >
              <LockSimple className="size-3" weight="regular" aria-hidden />
              Geschützt
            </span>
          ) : null}
        </div>

        <p className="text-[11px] leading-snug text-muted-foreground">
          {floorSummary}
        </p>
        {showGm ? (
          <p className="font-mono text-[10px] text-muted-foreground tabular-nums">
            Stil: {dungeonThemeLabelDe(interiorMeta.dungeonTheme)} · Seed #{interiorMeta.seed.toString(16).toUpperCase()}
          </p>
        ) : null}

        {onEnter && !blockedForPlayer ? (
          <Button
            type="button"
            data-terra-cona-enter-building
            className="min-h-11 w-full gap-2 text-xs font-semibold"
            onClick={() => onEnter(hit)}
          >
            <DoorOpen className="size-4 shrink-0" weight="regular" aria-hidden />
            <span>{enterLabel}</span>
          </Button>
        ) : blockedForPlayer ? (
          <p className="rounded border border-border bg-muted/40 px-2.5 py-2 text-xs text-muted-foreground">
            Innenraum derzeit nicht freigegeben.
          </p>
        ) : null}

        {showGm && onUpdate ? (
          <div className="space-y-2">
            {isPersisted ? (
              <p className="text-[11px] leading-snug text-muted-foreground">
                Manuell gespeichert — Ebenen &amp; Sichtbarkeit direkt im Innenraum bearbeiten oder über Reforge neu erzeugen.
              </p>
            ) : null}
            <button
              type="button"
              role="switch"
              aria-checked={interiorMeta.secretForPlayers}
              disabled={isPersisted}
              data-terra-cona-interior-secret-toggle
              onClick={() =>
                onUpdate(hit, { interiorSecretForPlayers: !interiorMeta.secretForPlayers })
              }
              className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-lg border px-2.5 text-xs font-semibold transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                interiorMeta.secretForPlayers
                  ? 'border-primary bg-primary/15 text-foreground'
                  : 'border-border bg-card/70 text-foreground hover:border-accent hover:text-accent'
              }`}
            >
              <span className="inline-flex items-center gap-1.5">
                <EyeSlash className="size-4 shrink-0" weight="regular" aria-hidden />
                Geheim für Spieler
              </span>
              <span className="text-[11px] font-bold">
                {interiorMeta.secretForPlayers ? 'AN' : 'AUS'}
              </span>
            </button>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label htmlFor={`${idPrefix}-og`} className="text-[11px]">
                  Obergeschosse
                </Label>
                <Select
                  disabled={isPersisted}
                  value={String(interiorMeta.upperFloors)}
                  onValueChange={(value) =>
                    onUpdate(hit, { interiorUpperFloors: Number(value) })
                  }
                >
                  <SelectTrigger
                    id={`${idPrefix}-og`}
                    data-terra-cona-interior-floors
                    disabled={isPersisted}
                    className="min-h-11 w-full rounded-md border border-border bg-background px-2 text-xs text-foreground disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="0" className="min-h-11 text-xs">
                      0 OG (nur EG)
                    </SelectItem>
                    <SelectItem value="1" className="min-h-11 text-xs">
                      1 OG
                    </SelectItem>
                    <SelectItem value="2" className="min-h-11 text-xs">
                      2 OG
                    </SelectItem>
                    <SelectItem value="3" className="min-h-11 text-xs">
                      3 OG
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor={`${idPrefix}-theme`} className="text-[11px]">
                  Dungeon-Stil
                </Label>
                <Select
                  disabled={isPersisted}
                  value={interiorMeta.dungeonTheme}
                  onValueChange={(value) =>
                    onUpdate(hit, {
                      interiorDungeonTheme: value as TerraConaInteriorDungeonTheme,
                    })
                  }
                >
                  <SelectTrigger
                    id={`${idPrefix}-theme`}
                    data-terra-cona-interior-theme
                    disabled={isPersisted}
                    className="min-h-11 w-full rounded-md border border-border bg-background px-2 text-xs text-foreground disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TERRA_CONA_INTERIOR_DUNGEON_THEMES.map((t) => (
                      <SelectItem key={t} value={t} className="min-h-11 text-xs">
                        {dungeonThemeLabelDe(t)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                role="switch"
                aria-checked={interiorMeta.hasCellar}
                disabled={isPersisted}
                data-terra-cona-interior-cellar
                onClick={() => onUpdate(hit, { interiorHasCellar: !interiorMeta.hasCellar })}
                className={`flex min-h-11 min-w-0 items-center justify-between gap-1 rounded-md border px-2.5 text-[11px] font-semibold transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  interiorMeta.hasCellar
                    ? 'border-primary bg-primary/15 text-foreground'
                    : 'border-border bg-card/70 text-foreground hover:border-accent hover:text-accent'
                }`}
              >
                <span className="min-w-0 truncate">Keller</span>
                <span className="shrink-0">{interiorMeta.hasCellar ? 'AN' : 'AUS'}</span>
              </button>
              <button
                type="button"
                role="switch"
                aria-checked={interiorMeta.hasSecretDungeon}
                disabled={isPersisted}
                data-terra-cona-interior-secret-dungeon
                onClick={() =>
                  onUpdate(hit, { interiorHasSecretDungeon: !interiorMeta.hasSecretDungeon })
                }
                className={`flex min-h-11 min-w-0 items-center justify-between gap-1 rounded-md border px-2.5 text-[11px] font-semibold transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  interiorMeta.hasSecretDungeon
                    ? 'border-primary bg-primary/15 text-foreground'
                    : 'border-border bg-card/70 text-foreground hover:border-accent hover:text-accent'
                }`}
              >
                <span className="min-w-0 truncate">Geheim-UG</span>
                <span className="shrink-0">{interiorMeta.hasSecretDungeon ? 'AN' : 'AUS'}</span>
              </button>
            </div>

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
                    ? 'Neu generieren (Reforge — entsperren)'
                    : 'Neu generieren (Reforge)'}
                </span>
              </Button>
            ) : (
              <div
                className="space-y-2 rounded-lg border border-destructive/60 bg-destructive/10 p-2.5"
                role="alert"
                data-terra-cona-reforge-confirm
              >
                <p className="text-[11px] font-semibold text-foreground">
                  Dieser Innenraum wurde bereits manuell bearbeitet. Neu generieren überschreibt die gespeicherten Räume!
                </p>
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
                    Trotzdem ersetzen
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11 px-3 text-xs"
                    onClick={() => setConfirmReforgeOpen(false)}
                  >
                    Abbrechen
                  </Button>
                </div>
              </div>
            )}
          </div>
        ) : null}
      </div>

      {/* 4. Destructive Delete / Restore */}
      {showGm && (onDelete || (!hit.isCustom && hit.hasOverride && onRestore)) ? (
        <div className="flex flex-wrap gap-2 border-t border-border/70 pt-2.5">
          {onDelete ? (
            <Button
              type="button"
              variant="destructive"
              data-terra-cona-delete-building
              className="min-h-11 flex-1 gap-1.5 text-xs font-semibold"
              onClick={() => onDelete(hit)}
            >
              <Trash className="size-4 shrink-0" weight="regular" aria-hidden />
              <span>Entfernen</span>
            </Button>
          ) : null}
          {!hit.isCustom && hit.hasOverride && onRestore ? (
            <Button
              type="button"
              variant="outline"
              data-terra-cona-restore-building
              className="min-h-11 gap-1.5 text-xs font-semibold"
              onClick={() => onRestore(hit)}
            >
              <ArrowCounterClockwise className="size-4 shrink-0" weight="regular" aria-hidden />
              <span>Zurücksetzen</span>
            </Button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

/** Alias matching the owner UX naming inside the Werkzeuge drawer. */
export const TerraConaBuildingInspectorSection = TerraConaBuildingCard;

export type TerraConaInteriorContextBarProps = {
  readonly title: string;
  readonly isPersisted: boolean;
  readonly onBackToCity: () => void;
};

/** Compact header shown at the top of `#atlas-tools-drawer` while editing a building's interior/dungeon. */
export function TerraConaInteriorContextBar({
  title,
  isPersisted,
  onBackToCity,
}: TerraConaInteriorContextBarProps) {
  return (
    <div
      role="region"
      aria-label="Gebäude-Innenraum-Kontext"
      data-terra-cona-interior-context
      className="space-y-2 rounded-xl border border-primary/60 bg-primary/10 p-2.5"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-xs font-bold text-foreground">{title}</span>
        <span
          className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
            isPersisted
              ? 'border-primary/60 bg-primary/15 text-primary'
              : 'border-border bg-card/70 text-muted-foreground'
          }`}
        >
          {isPersisted ? 'Gespeichert' : 'On-Demand'}
        </span>
      </div>
      <Button
        type="button"
        variant="outline"
        data-terra-cona-drawer-back-to-city
        className="min-h-11 w-full gap-1.5 border-primary/60 text-xs font-semibold"
        onClick={onBackToCity}
      >
        <ArrowLeft className="size-4 shrink-0" weight="regular" aria-hidden />
        <span>Zurück zur Stadt</span>
      </Button>
    </div>
  );
}

export type TerraConaAssetLibraryPanelProps = {
  readonly placingAssetId: string | null;
  readonly onSelectAssetToPlace: (assetId: string | null) => void;
};

export function TerraConaAssetLibraryPanel({
  placingAssetId,
  onSelectAssetToPlace,
}: TerraConaAssetLibraryPanelProps) {
  const searchId = useId();
  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | TerraConaAssetDef['role']>('all');
  const [styleFilter, setStyleFilter] = useState<'all' | TerraConaAssetStyleGroup>('all');
  const [failedThumbIds, setFailedThumbIds] = useState<ReadonlySet<string>>(() => new Set());

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return TERRA_CONA_ASSET_CATALOG.filter((def) => {
      if (roleFilter !== 'all' && def.role !== roleFilter) return false;
      if (styleFilter !== 'all' && def.styleGroup !== styleFilter) return false;
      if (!q) return true;
      return (
        def.id.toLowerCase().includes(q) ||
        def.pack.toLowerCase().includes(q) ||
        def.labelDe.toLowerCase().includes(q) ||
        def.styleGroup.toLowerCase().includes(q) ||
        styleGroupLabelDe(def.styleGroup).toLowerCase().includes(q) ||
        assetRoleLabelDe(def.role).toLowerCase().includes(q)
      );
    });
  }, [query, roleFilter, styleFilter]);

  const hasActiveFilter = query.trim().length > 0 || roleFilter !== 'all' || styleFilter !== 'all';
  const resetFilters = () => {
    setQuery('');
    setRoleFilter('all');
    setStyleFilter('all');
  };
  const markThumbFailed = (id: string) => {
    setFailedThumbIds((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  };
  const countLabel =
    filtered.length === TERRA_CONA_ASSET_CATALOG.length
      ? `${TERRA_CONA_ASSET_CATALOG.length} Assets`
      : `${filtered.length}/${TERRA_CONA_ASSET_CATALOG.length} Assets`;

  return (
    <div
      className="space-y-2 rounded-lg border border-border bg-background/60 p-2.5"
      data-terra-cona-asset-library
      role="region"
      aria-label="Terra Cona Gebäude-Bibliothek"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-1.5 text-xs font-bold text-foreground">
            <Buildings className="size-4 shrink-0 text-primary" weight="regular" aria-hidden />
            <span className="truncate">Gebäude-Bibliothek ({countLabel})</span>
          </span>
          <p className="text-[10px] text-muted-foreground">
            Asset wählen und auf trockenes Land klicken
          </p>
        </div>
        {placingAssetId ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="min-h-11 shrink-0 px-3 text-xs"
            onClick={() => onSelectAssetToPlace(null)}
          >
            Abbrechen
          </Button>
        ) : hasActiveFilter ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="min-h-11 shrink-0 px-2.5 text-[11px]"
            onClick={resetFilters}
          >
            Zurücksetzen
          </Button>
        ) : null}
      </div>

      <div className="relative">
        <Label htmlFor={searchId} className="sr-only">
          Meshopt-Gebäude suchen
        </Label>
        <MagnifyingGlass
          className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
          weight="regular"
          aria-hidden
        />
        <Input
          id={searchId}
          data-terra-cona-asset-search
          value={query}
          onChange={(ev) => setQuery(ev.target.value)}
          placeholder="Gebäude, Stil oder Region suchen …"
          className={`min-h-11 pl-8 text-xs ${query ? 'pr-11' : ''}`}
        />
        {query ? (
          <button
            type="button"
            aria-label="Suche leeren"
            onClick={() => setQuery('')}
            className="absolute right-0 top-0 flex min-h-11 min-w-11 items-center justify-center rounded-md text-muted-foreground hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <X className="size-3.5" weight="regular" aria-hidden />
          </button>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-1" role="group" aria-label="Gebäude-Kategorie filtern">
        {([
          ['all', 'Alle'],
          ['fabric', 'Gebäude'],
          ['landmark', 'Wahrzeichen'],
          ['infra', 'Infra'],
        ] as const).map(([role, text]) => (
          <Button
            key={role}
            type="button"
            variant={roleFilter === role ? 'default' : 'outline'}
            size="sm"
            aria-pressed={roleFilter === role}
            data-terra-cona-role-filter={role}
            className="min-h-11 px-2.5 text-[11px]"
            onClick={() => setRoleFilter(role)}
          >
            {text}
          </Button>
        ))}
      </div>

      <div
        className="flex gap-1 overflow-x-auto pb-1"
        role="group"
        aria-label="Baustil filtern"
      >
        {TERRA_CONA_STYLE_FILTERS.map(([group, text]) => {
          const active = styleFilter === group;
          return (
            <button
              key={group}
              type="button"
              aria-pressed={active}
              data-terra-cona-style-filter={group}
              onClick={() => setStyleFilter(group)}
              className={`min-h-11 shrink-0 rounded-md border px-2.5 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                active
                  ? 'border-primary bg-primary text-primary-foreground hover:border-accent hover:bg-accent hover:text-accent-foreground'
                  : 'border-border bg-card/60 text-foreground hover:border-accent hover:text-accent'
              }`}
            >
              {text}
            </button>
          );
        })}
      </div>

      {placingAssetId ? (
        <p
          role="status"
          aria-live="polite"
          className="rounded border border-primary/50 bg-primary/10 px-2 py-1 text-[11px] font-semibold text-primary"
          data-terra-cona-placing-banner
        >
          Platzier-Modus aktiv: Klicke auf Land für „{formatTerraConaAssetLabel(placingAssetId)}“ (Esc beendet).
        </p>
      ) : null}

      {filtered.length === 0 ? (
        <div className="space-y-2 rounded-md border border-dashed border-border bg-card/40 p-3 text-center">
          <p className="text-[11px] text-muted-foreground">
            Keine passenden Gebäude-Assets gefunden.
          </p>
          {hasActiveFilter ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-11 px-3 text-xs"
              onClick={resetFilters}
            >
              Filter zurücksetzen
            </Button>
          ) : null}
        </div>
      ) : (
        <div
          className="grid max-h-80 grid-cols-2 gap-1.5 overflow-y-auto pr-1"
          data-terra-cona-asset-grid
        >
          {filtered.map((def) => {
            const active = placingAssetId === def.id;
            const thumbFailed = failedThumbIds.has(def.id);
            return (
              <button
                key={def.id}
                type="button"
                data-terra-cona-place-asset={def.id}
                aria-pressed={active}
                title={`${def.labelDe} · ${styleGroupLabelDe(def.styleGroup)} · ${assetRoleLabelDe(def.role)}`}
                onClick={() => onSelectAssetToPlace(active ? null : def.id)}
                className={`group flex min-h-11 min-w-0 flex-col overflow-hidden rounded-md border text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  active
                    ? 'border-primary bg-primary/15 text-foreground ring-1 ring-primary'
                    : 'border-border bg-card/80 text-foreground hover:border-accent'
                }`}
              >
                {/* Matches opaque studio WebP backdrop (#1E293B) from generate-terra-cona-thumbnails.mjs */}
                <div className="relative aspect-square w-full overflow-hidden bg-[#1E293B]">
                  {thumbFailed ? (
                    <div
                      aria-hidden
                      className="flex h-full w-full items-center justify-center bg-secondary text-muted-foreground"
                    >
                      <Buildings className="size-8" weight="regular" />
                    </div>
                  ) : (
                    <img
                      src={def.thumbnailUrl}
                      alt={def.labelDe}
                      width={192}
                      height={192}
                      loading="lazy"
                      decoding="async"
                      onError={() => markThumbFailed(def.id)}
                      className="h-full w-full object-cover"
                    />
                  )}
                  <span
                    className={`absolute left-1 top-1 rounded px-1.5 py-0.5 text-[10px] font-bold leading-none ${
                      active
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-background/85 text-foreground'
                    }`}
                  >
                    {assetRoleLabelDe(def.role)}
                  </span>
                  <span
                    aria-hidden
                    className={`absolute bottom-1 right-1 flex size-5 items-center justify-center rounded-full border ${
                      active
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border bg-background/85 text-foreground group-hover:border-accent group-hover:text-accent'
                    }`}
                  >
                    <Plus className="size-3" weight="regular" />
                  </span>
                </div>
                <div className="min-w-0 flex-1 space-y-0.5 p-1.5">
                  <span className="line-clamp-2 block text-[11px] font-semibold leading-tight group-hover:text-accent">
                    {def.labelDe}
                  </span>
                  <span className="block truncate text-[10px] text-muted-foreground">
                    {styleGroupLabelDe(def.styleGroup)}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

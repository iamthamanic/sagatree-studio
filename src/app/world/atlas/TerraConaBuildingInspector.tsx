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
  TERRA_CONA_INTERIOR_DUNGEON_THEMES,
  nextTerraConaInteriorSeedOffset,
  type TerraConaInteriorDungeonTheme,
  type TerraConaInteriorOptionsFields,
} from '../../../domains/world/atlas';
import {
  TERRA_CONA_ASSET_CATALOG,
  previewTerraConaBuildingInteriorMeta,
  terraConaBuildingKey,
  terraConaBuildingShortLabel,
  type TerraConaAssetDef,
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

export function formatTerraConaAssetLabel(id: string): string {
  return id
    .replace(/^p\d+-(?:jp|st|la|af|lm|ork)-/, '')
    .replace(/-v\d+$/, '')
    .split('-')
    .filter(Boolean)
    .map((part) => part[0]!.toUpperCase() + part.slice(1))
    .join(' ');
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
    const groups = new Map<string, TerraConaAssetDef[]>();
    for (const def of TERRA_CONA_ASSET_CATALOG) {
      const list = groups.get(def.pack) ?? [];
      list.push(def);
      groups.set(def.pack, list);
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
        ...(interiorMeta.upperFloors > 0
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
      className="w-full min-w-0 space-y-3 rounded-xl border border-primary/65 bg-background/75 p-3 shadow-sm"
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
            <select
              id={`${idPrefix}-asset`}
              data-terra-cona-edit-asset
              value={hit.assetId}
              onChange={(ev) => onUpdate(hit, { assetId: ev.target.value })}
              className="min-h-11 w-full rounded-md border border-border bg-background px-2 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              {groupedAssets.map(([pack, defs]) => (
                <optgroup key={pack} label={pack}>
                  {defs.map((def) => (
                    <option key={def.id} value={def.id}>
                      {formatTerraConaAssetLabel(def.id)} ({assetRoleLabelDe(def.role)})
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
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
                <select
                  id={`${idPrefix}-og`}
                  data-terra-cona-interior-floors
                  disabled={isPersisted}
                  value={interiorMeta.upperFloors}
                  onChange={(ev) =>
                    onUpdate(hit, { interiorUpperFloors: Number(ev.target.value) })
                  }
                  className="min-h-11 w-full rounded-md border border-border bg-background px-2 text-xs text-foreground disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <option value={0}>0 OG (nur EG)</option>
                  <option value={1}>1 OG</option>
                  <option value={2}>2 OG</option>
                  <option value={3}>3 OG</option>
                </select>
              </div>
              <div>
                <Label htmlFor={`${idPrefix}-theme`} className="text-[11px]">
                  Dungeon-Stil
                </Label>
                <select
                  id={`${idPrefix}-theme`}
                  data-terra-cona-interior-theme
                  disabled={isPersisted}
                  value={interiorMeta.dungeonTheme}
                  onChange={(ev) =>
                    onUpdate(hit, {
                      interiorDungeonTheme: ev.target.value as TerraConaInteriorDungeonTheme,
                    })
                  }
                  className="min-h-11 w-full rounded-md border border-border bg-background px-2 text-xs text-foreground disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  {TERRA_CONA_INTERIOR_DUNGEON_THEMES.map((t) => (
                    <option key={t} value={t}>
                      {dungeonThemeLabelDe(t)}
                    </option>
                  ))}
                </select>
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

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return TERRA_CONA_ASSET_CATALOG.filter((def) => {
      if (roleFilter !== 'all' && def.role !== roleFilter) return false;
      if (!q) return true;
      return (
        def.id.toLowerCase().includes(q) ||
        def.pack.toLowerCase().includes(q) ||
        formatTerraConaAssetLabel(def.id).toLowerCase().includes(q)
      );
    });
  }, [query, roleFilter]);

  return (
    <div
      className="space-y-2 rounded-lg border border-border bg-background/60 p-2.5"
      data-terra-cona-asset-library
      role="region"
      aria-label="Terra Cona Gebäude-Bibliothek"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-foreground">
          <Buildings className="size-4 shrink-0 text-primary" weight="regular" aria-hidden />
          3D-Gebäude ({TERRA_CONA_ASSET_CATALOG.length} Assets)
        </span>
        {placingAssetId ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="min-h-11 px-3 text-xs"
            onClick={() => onSelectAssetToPlace(null)}
          >
            Abbrechen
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
          placeholder="Gebäude oder Stilpaket suchen …"
          className="min-h-11 pl-8 text-xs"
        />
      </div>

      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Gebäude-Kategorie filtern">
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
            className="min-h-11 px-3 text-xs"
            onClick={() => setRoleFilter(role)}
          >
            {text}
          </Button>
        ))}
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

      <div className="grid max-h-56 grid-cols-1 gap-1 overflow-y-auto pr-1">
        {filtered.map((def) => {
          const active = placingAssetId === def.id;
          return (
            <button
              key={def.id}
              type="button"
              data-terra-cona-place-asset={def.id}
              aria-pressed={active}
              onClick={() => onSelectAssetToPlace(active ? null : def.id)}
              className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                active
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-card/80 text-foreground hover:border-accent hover:text-accent'
              }`}
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{formatTerraConaAssetLabel(def.id)}</span>
                <span
                  className={`block truncate text-[10px] ${
                    active ? 'text-primary-foreground/80' : 'text-muted-foreground'
                  }`}
                >
                  {def.pack} · {assetRoleLabelDe(def.role)}
                </span>
              </span>
              <Plus className="size-4 shrink-0" weight="regular" aria-hidden />
            </button>
          );
        })}
      </div>
    </div>
  );
}

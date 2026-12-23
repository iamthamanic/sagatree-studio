/**
 * TerraConaBuildingInspector — Selected building edit card & 54-asset Meshopt prefab library.
 * Location: src/app/world/atlas/TerraConaBuildingInspector.tsx
 *
 * Design contract:
 * - Cyan (`primary`) = selected / primary CTA ("Haus betreten" / "Dungeon betreten").
 * - Gold (`accent`) = hover / active placement accent.
 * - Danger (`destructive`) = delete / tombstone action.
 * - Phosphor icons only, >= 44px touch targets, useId() + accessible labels, phone/narrow-pane safe.
 */
import { useId, useMemo, useState } from 'react';
import {
  ArrowCounterClockwise,
  ArrowsOutCardinal,
  Buildings,
  DoorOpen,
  MagnifyingGlass,
  PencilSimple,
  Plus,
  Trash,
  X,
} from '@phosphor-icons/react';
import { Button } from '../../../shared/ui/button';
import { Input } from '../../../shared/ui/input';
import { Label } from '../../../shared/ui/label';
import {
  TERRA_CONA_ASSET_CATALOG,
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
};

export type TerraConaBuildingCardProps = {
  readonly hit: TerraConaBuildingPickHit;
  readonly isPersisted: boolean;
  readonly canEdit: boolean;
  readonly isPlayerView: boolean;
  readonly isMoving: boolean;
  readonly onClose: () => void;
  readonly onEnter?: (hit: TerraConaBuildingPickHit) => void;
  readonly onUpdate?: (hit: TerraConaBuildingPickHit, patch: TerraConaBuildingEditPatch) => void;
  readonly onDelete?: (hit: TerraConaBuildingPickHit) => void;
  readonly onRestore?: (hit: TerraConaBuildingPickHit) => void;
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
  canEdit,
  isPlayerView,
  isMoving,
  onClose,
  onEnter,
  onUpdate,
  onDelete,
  onRestore,
  onToggleMoveMode,
  onBatchStart,
  onBatchEnd,
}: TerraConaBuildingCardProps) {
  const idPrefix = useId();
  const [editOpen, setEditOpen] = useState(false);
  const [draftName, setDraftName] = useState<string | null>(null);
  const [draftNote, setDraftNote] = useState<string | null>(null);
  const [draftX, setDraftX] = useState<string | null>(null);
  const [draftZ, setDraftZ] = useState<string | null>(null);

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
  const isDungeonPoi = hit.kind === 'dungeon_poi';
  const enterLabel = isDungeonPoi ? 'Dungeon betreten' : 'Haus betreten';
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

  const groupedAssets = useMemo(() => {
    const groups = new Map<string, TerraConaAssetDef[]>();
    for (const def of TERRA_CONA_ASSET_CATALOG) {
      const list = groups.get(def.pack) ?? [];
      list.push(def);
      groups.set(def.pack, list);
    }
    return [...groups.entries()];
  }, []);

  return (
    <div
      role="region"
      aria-label={`Gebäude ${label}`}
      data-terra-cona-building-card
      data-terra-cona-building-id={hit.buildingId}
      data-terra-cona-building-key={bKey}
      data-terra-cona-building-kind={hit.kind}
      className="pointer-events-auto absolute bottom-[calc(7.75rem+env(safe-area-inset-bottom))] left-1/2 z-[7] max-h-[min(68dvh,32rem)] w-[min(23.5rem,calc(100%-1.5rem))] -translate-x-1/2 overflow-y-auto rounded-xl border border-primary/70 bg-card/95 p-3 shadow-xl backdrop-blur-md sm:bottom-[calc(4.75rem+env(safe-area-inset-bottom))]"
    >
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
          <p className="mt-1 text-[11px] text-muted-foreground">
            {isDungeonPoi
              ? `Eingang · Dungeon-Ebene${showGm ? ' · + Geheimes Heiligtum (GM)' : ''}`
              : `EG · OG · Keller${showGm ? ' · + Geheimer Dungeon (GM)' : ''}`}
          </p>
        </div>
        <button
          type="button"
          aria-label="Auswahl schließen"
          className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg border border-border bg-background/70 text-foreground transition-colors hover:border-accent hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          onClick={onClose}
        >
          <X className="size-4" weight="regular" aria-hidden />
        </button>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        {onEnter ? (
          <Button
            type="button"
            data-terra-cona-enter-building
            className="min-h-11 flex-1 gap-2 text-sm font-semibold"
            onClick={() => onEnter(hit)}
          >
            <DoorOpen className="size-4 shrink-0" weight="regular" aria-hidden />
            <span>{enterLabel}</span>
          </Button>
        ) : null}
        {showGm && onUpdate ? (
          <Button
            type="button"
            variant={editOpen ? 'default' : 'outline'}
            data-terra-cona-toggle-edit
            aria-expanded={editOpen}
            aria-label="Gebäude bearbeiten"
            className="min-h-11 gap-1.5 px-3 text-xs font-semibold"
            onClick={() => {
              setEditOpen((prev) => !prev);
              setDraftName(null);
              setDraftNote(null);
              setDraftX(null);
              setDraftZ(null);
            }}
          >
            <PencilSimple className="size-4 shrink-0" weight="regular" aria-hidden />
            <span>Anpassen</span>
          </Button>
        ) : null}
      </div>

      {showGm && editOpen && onUpdate ? (
        <div
          className="mt-3 space-y-2.5 border-t border-border/70 pt-2.5"
          data-terra-cona-building-editor
        >
          <div className="grid grid-cols-1 gap-2">
            <div>
              <Label htmlFor={`${idPrefix}-name`} className="text-[11px]">
                Eigener Name (z. B. Schmiede, Gildenhaus)
              </Label>
              <Input
                id={`${idPrefix}-name`}
                data-terra-cona-edit-name
                maxLength={80}
                placeholder={label}
                value={draftName ?? hit.customName ?? ''}
                onChange={(ev) => {
                  const val = ev.target.value;
                  setDraftName(val);
                  onUpdate(hit, { customName: val });
                }}
                onBlur={() => setDraftName(null)}
                className="min-h-11 text-xs"
              />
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
                value={draftNote ?? hit.gmNote ?? ''}
                onChange={(ev) => {
                  const val = ev.target.value;
                  setDraftNote(val);
                  onUpdate(hit, { gmNote: val });
                }}
                onBlur={() => setDraftNote(null)}
                className="min-h-11 text-xs"
              />
            </div>
          </div>

          <div>
            <Label htmlFor={`${idPrefix}-asset`} className="text-[11px]">
              Gebäudetyp ({TERRA_CONA_ASSET_CATALOG.length} Meshopt-Assets)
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

          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label htmlFor={`${idPrefix}-x`} className="text-[11px]">
                X-Koordinate
              </Label>
              <Input
                id={`${idPrefix}-x`}
                data-terra-cona-edit-x
                type="number"
                step="0.5"
                value={draftX ?? String(Math.round(hit.worldX * 10) / 10)}
                onChange={(ev) => {
                  const raw = ev.target.value;
                  setDraftX(raw);
                  if (raw.trim() === '') return;
                  const val = Number(raw);
                  if (Number.isFinite(val)) onUpdate(hit, { x: val });
                }}
                onBlur={() => setDraftX(null)}
                className="min-h-11 text-xs"
              />
            </div>
            <div>
              <Label htmlFor={`${idPrefix}-z`} className="text-[11px]">
                Z-Koordinate
              </Label>
              <Input
                id={`${idPrefix}-z`}
                data-terra-cona-edit-z
                type="number"
                step="0.5"
                value={draftZ ?? String(Math.round(hit.worldZ * 10) / 10)}
                onChange={(ev) => {
                  const raw = ev.target.value;
                  setDraftZ(raw);
                  if (raw.trim() === '') return;
                  const val = Number(raw);
                  if (Number.isFinite(val)) onUpdate(hit, { z: val });
                }}
                onBlur={() => setDraftZ(null)}
                className="min-h-11 text-xs"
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
                onPointerDown={() => onBatchStart?.()}
                onPointerUp={() => onBatchEnd?.()}
                onPointerCancel={() => onBatchEnd?.()}
                onChange={(ev) =>
                  onUpdate(hit, { rotationRad: (Number(ev.target.value) * Math.PI) / 180 })
                }
                className="min-h-11 w-full accent-primary"
              />
            </div>
            <div>
              <Label htmlFor={`${idPrefix}-scale`} className="text-[11px]">
                Größe ({hit.scale.toFixed(2)}×)
              </Label>
              <input
                id={`${idPrefix}-scale`}
                data-terra-cona-edit-scale
                type="range"
                min={40}
                max={300}
                step={5}
                value={Math.round(hit.scale * 100)}
                onPointerDown={() => onBatchStart?.()}
                onPointerUp={() => onBatchEnd?.()}
                onPointerCancel={() => onBatchEnd?.()}
                onChange={(ev) => onUpdate(hit, { scale: Number(ev.target.value) / 100 })}
                className="min-h-11 w-full accent-primary"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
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
        </div>
      ) : null}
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

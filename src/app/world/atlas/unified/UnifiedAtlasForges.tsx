/**
 * UnifiedAtlasForges — Dungeon Forge, Floor Switcher, and Settlement Forge panels
 * extracted from UnifiedAtlasEditor.tsx.
 */
import { Plus, Stack, Stairs } from '@phosphor-icons/react';
import { Button } from '../../../../shared/ui/button';
import { Input } from '../../../../shared/ui/input';
import { Label } from '../../../../shared/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../../../shared/ui/select';
import {
  MAX_BUILDING_FLOOR_LEVEL,
  SETTLEMENT_PROFILE_IDS,
  dungeonNeedsReforgeConfirm,
  settlementNeedsReforgeConfirm,
  type DungeonGeneratorMeta,
  type DungeonThemeKey,
  type SettlementBiomeKind,
  type SettlementGenerateResult,
  type SettlementGeneratorMeta,
  type SettlementProfileId,
  type UnifiedCanvasFloorDef,
} from '../../../../domains/world/atlas';

const DUNGEON_THEME_LABELS: Record<DungeonThemeKey, string> = {
  ancient: 'Antik',
  molten: 'Magma',
  frost: 'Frost',
  grim: 'Düster',
  verdant: 'Grün',
};

const SETTLEMENT_PROFILE_LABELS: Readonly<Record<SettlementProfileId, string>> = {
  vlonvhel: 'Dornell (Hauptstadt)',
  hamlet: 'Weiler (Hamlet)',
  village: 'Dorf (Village)',
  town: 'Kleinstadt (Town)',
  city: 'Stadt (City)',
  port: 'Hafenstadt (Port)',
  fortress: 'Festung (Fortress)',
};

const SETTLEMENT_BIOME_LABELS: Readonly<Record<SettlementBiomeKind, string>> = {
  temperate: 'Gemäßigt',
  coastal: 'Küste',
  mountain: 'Gebirge',
  forest: 'Wald',
  arid: 'Trocken / Steppe',
  swamp: 'Moor / Sumpf',
};

export function UnifiedAtlasDungeonForgePanel(props: {
  readonly dungeonSeed: string;
  readonly onDungeonSeedChange: (value: string) => void;
  readonly dungeonTheme: DungeonThemeKey;
  readonly onDungeonThemeChange: (value: DungeonThemeKey) => void;
  readonly dungeonRooms: number;
  readonly onDungeonRoomsChange: (value: number) => void;
  readonly dungeonMeta: DungeonGeneratorMeta | null;
  readonly dungeonError: string | null;
  readonly previewStats: { readonly roomCount: number; readonly doorwayCount: number; readonly genMs: number } | null;
  readonly onGenerate: () => void;
  readonly onCommit: () => void;
  readonly onCancel: () => void;
}) {
  return (
    <div className="space-y-2 rounded-md border border-border p-2" data-atlas-dungeon-forge>
      <p className="text-xs font-semibold">Dungeon-Generator</p>
      <p className="text-[11px] text-muted-foreground">
        Seed-basiert (Dungeon Forge MIT). Vorschau ist nicht kanonisch, bis du bestätigst.
      </p>
      <Label htmlFor="atlas-dungeon-seed">Seed</Label>
      <Input
        id="atlas-dungeon-seed"
        className="min-h-11"
        value={props.dungeonSeed}
        onChange={(e) => props.onDungeonSeedChange(e.target.value)}
      />
      <Label htmlFor="atlas-dungeon-theme">Theme</Label>
      <Select
        value={props.dungeonTheme}
        onValueChange={(value) => props.onDungeonThemeChange(value as DungeonThemeKey)}
      >
        <SelectTrigger
          id="atlas-dungeon-theme"
          className="min-h-11 w-full rounded-md border border-border bg-background px-3 text-sm"
          aria-label="Dungeon-Theme"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {(Object.keys(DUNGEON_THEME_LABELS) as DungeonThemeKey[]).map((key) => (
            <SelectItem key={key} value={key} className="min-h-11 text-sm">
              {DUNGEON_THEME_LABELS[key]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Label htmlFor="atlas-dungeon-rooms">Räume ({props.dungeonRooms})</Label>
      <input
        id="atlas-dungeon-rooms"
        type="range"
        className="w-full accent-primary"
        min={8}
        max={40}
        value={props.dungeonRooms}
        onChange={(e) => props.onDungeonRoomsChange(Number(e.target.value))}
      />
      {dungeonNeedsReforgeConfirm(props.dungeonMeta) ? (
        <p className="text-[11px] text-amber-600 dark:text-amber-400" data-atlas-dungeon-dirty>
          Bestätigter/manuell bearbeiteter Dungeon — Reforge ersetzt nur Generator-IDs nach
          Bestätigung.
        </p>
      ) : null}
      <Button
        type="button"
        variant="outline"
        className="min-h-11 w-full"
        data-atlas-dungeon-generate
        onClick={props.onGenerate}
      >
        Generieren
      </Button>
      {props.dungeonError ? (
        <p className="text-xs text-destructive" role="alert" data-atlas-dungeon-error>
          {props.dungeonError}
        </p>
      ) : null}
      {props.previewStats ? (
        <>
          <p className="text-xs text-muted-foreground" data-atlas-dungeon-preview-stats>
            Vorschau · {props.previewStats.roomCount} Räume ·{' '}
            {props.previewStats.doorwayCount} Türen ·{' '}
            {props.previewStats.genMs.toFixed(1)} ms
          </p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              type="button"
              className="min-h-11 w-full"
              data-atlas-dungeon-commit
              onClick={props.onCommit}
            >
              Bestätigen & übernehmen
            </Button>
            <Button
              type="button"
              variant="outline"
              className="min-h-11 w-full"
              data-atlas-dungeon-cancel
              onClick={props.onCancel}
            >
              Abbrechen
            </Button>
          </div>
        </>
      ) : null}
    </div>
  );
}

export function UnifiedAtlasFloorSwitcherPanel(props: {
  readonly docFloors: readonly UnifiedCanvasFloorDef[];
  readonly activeFloorLevel: number | null;
  readonly canEdit: boolean;
  readonly canAddNextFloor: boolean;
  readonly onSelectFloorLevel: (nextLevel: number | null) => void;
  readonly onAddNextFloor: () => void;
}) {
  return (
    <div className="space-y-2 rounded-md border border-border p-2" data-atlas-floor-switcher>
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-xs font-semibold">
          <Stack className="size-3.5 text-primary" aria-hidden />
          Stockwerke ({props.docFloors.length})
        </span>
        {props.canEdit ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-11 gap-1 px-2.5 text-xs hover:border-accent hover:text-accent"
            data-atlas-floor-add
            disabled={!props.canAddNextFloor}
            title={
              props.canAddNextFloor
                ? 'Nächstes Stockwerk hinzufügen'
                : `Maximal ${MAX_BUILDING_FLOOR_LEVEL}. OG erreicht`
            }
            onClick={props.onAddNextFloor}
          >
            <Plus className="size-3.5" aria-hidden />
            Stockwerk
          </Button>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-1" role="group" aria-label="Stockwerk wählen">
        <button
          type="button"
          data-atlas-floor-btn="all"
          aria-pressed={props.activeFloorLevel === null}
          className={`min-h-11 rounded-md border px-2.5 text-xs font-semibold transition-colors ${
            props.activeFloorLevel === null
              ? 'border-primary bg-primary text-primary-foreground'
              : 'border-border bg-background/60 text-foreground hover:border-accent hover:text-accent'
          }`}
          onClick={() => props.onSelectFloorLevel(null)}
        >
          Alle
        </button>
        {props.docFloors.map((fl) => (
          <button
            key={fl.level}
            type="button"
            data-atlas-floor-btn={String(fl.level)}
            aria-pressed={props.activeFloorLevel === fl.level}
            className={`min-h-11 rounded-md border px-2.5 text-xs font-semibold transition-colors ${
              props.activeFloorLevel === fl.level
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-border bg-background/60 text-foreground hover:border-accent hover:text-accent'
            }`}
            onClick={() => props.onSelectFloorLevel(fl.level)}
          >
            {fl.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function UnifiedAtlasSettlementForgePanel(props: {
  readonly settlementProfile: SettlementProfileId;
  readonly onProfileChange: (next: SettlementProfileId) => void;
  readonly effectiveSettlementBiome: SettlementBiomeKind;
  readonly onBiomeChange: (next: SettlementBiomeKind) => void;
  readonly settlementSeed: string;
  readonly onSeedChange: (value: string) => void;
  readonly settlementMeta: SettlementGeneratorMeta | null;
  readonly settlementError: string | null;
  readonly settlementSummaryDe: string | null;
  readonly settlementPreview: SettlementGenerateResult | null;
  readonly onGenerate: () => void;
  readonly onCommit: () => void;
  readonly onCancel: () => void;
}) {
  return (
    <div className="space-y-2 rounded-md border border-border p-2" data-atlas-settlement-forge>
      <p className="flex items-center gap-1.5 text-xs font-semibold">
        <Stairs className="size-3.5 text-primary" aria-hidden />
        Siedlungs-Generator
      </p>
      <p className="text-[11px] text-muted-foreground">
        Straßen → Parzellen → Gebäude (deterministisch; manuelle Edits bleiben beim Reforge erhalten).
      </p>
      <Label htmlFor="atlas-settlement-profile">Siedlungstyp</Label>
      <select
        id="atlas-settlement-profile"
        data-atlas-settlement-profile
        className="min-h-11 w-full rounded-md border border-border bg-background px-3 text-sm"
        value={props.settlementProfile}
        onChange={(e) => props.onProfileChange(e.target.value as SettlementProfileId)}
      >
        {SETTLEMENT_PROFILE_IDS.map((id) => (
          <option key={id} value={id}>
            {SETTLEMENT_PROFILE_LABELS[id]}
          </option>
        ))}
      </select>
      <Label htmlFor="atlas-settlement-biome">Biom</Label>
      <select
        id="atlas-settlement-biome"
        data-atlas-settlement-biome
        disabled={props.settlementProfile === 'vlonvhel'}
        className="min-h-11 w-full rounded-md border border-border bg-background px-3 text-sm disabled:cursor-not-allowed disabled:opacity-60"
        value={props.effectiveSettlementBiome}
        onChange={(e) => props.onBiomeChange(e.target.value as SettlementBiomeKind)}
      >
        {(Object.keys(SETTLEMENT_BIOME_LABELS) as SettlementBiomeKind[]).map((key) => (
          <option key={key} value={key}>
            {SETTLEMENT_BIOME_LABELS[key]}
          </option>
        ))}
      </select>
      {props.settlementProfile === 'vlonvhel' ? (
        <p className="text-[11px] text-muted-foreground">
          Dornell nutzt das kanonische Biom „Gemäßigt“.
        </p>
      ) : null}
      <Label htmlFor="atlas-settlement-seed">Seed</Label>
      <Input
        id="atlas-settlement-seed"
        data-atlas-settlement-seed
        className="min-h-11"
        value={props.settlementSeed}
        onChange={(e) => props.onSeedChange(e.target.value)}
      />
      {settlementNeedsReforgeConfirm(props.settlementMeta) ? (
        <p className="text-[11px] text-amber-600 dark:text-amber-400" data-atlas-settlement-dirty>
          Generierte Siedlung aktiv — Reforge schützt manuell verschobene/eigene Objekte.
        </p>
      ) : null}
      <Button
        type="button"
        variant="outline"
        className="min-h-11 w-full hover:border-accent hover:text-accent"
        data-atlas-settlement-generate
        onClick={props.onGenerate}
      >
        Vorschau erzeugen
      </Button>
      {props.settlementError ? (
        <p className="text-xs text-destructive" role="alert" data-atlas-settlement-error>
          {props.settlementError}
        </p>
      ) : null}
      {props.settlementSummaryDe ? (
        <p className="text-xs text-primary" role="status" data-atlas-settlement-summary>
          {props.settlementSummaryDe}
        </p>
      ) : null}
      {props.settlementPreview ? (
        <>
          <p className="text-xs text-muted-foreground" data-atlas-settlement-preview-stats>
            Vorschau · {props.settlementPreview.meta.buildingCount} Gebäude ·{' '}
            {props.settlementPreview.meta.streetCount} Straßen · FP {props.settlementPreview.fingerprint}
          </p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              type="button"
              className="min-h-11 w-full"
              data-atlas-settlement-commit
              onClick={props.onCommit}
            >
              Übernehmen / Reforge
            </Button>
            <Button
              type="button"
              variant="outline"
              className="min-h-11 w-full"
              data-atlas-settlement-cancel
              onClick={props.onCancel}
            >
              Abbrechen
            </Button>
          </div>
        </>
      ) : null}
    </div>
  );
}

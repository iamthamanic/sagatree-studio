/**
 * building-inspector-meta — Shared types, archetype icons/labels, localized role/style/theme
 * labels, and per-floor room summaries for the modular Terra Cona building inspector.
 * Location: src/app/world/atlas/building-inspector/building-inspector-meta.ts
 */
import type { ComponentType } from 'react';
import {
  Anchor,
  Bank,
  BookOpen,
  Buildings,
  CastleTurret,
  Church,
  ForkKnife,
  Hammer,
  House,
  HouseLine,
  Shield,
  Storefront,
  Warehouse,
  Waves,
  type IconProps,
} from '@phosphor-icons/react';
import type {
  TerraConaInteriorDungeonTheme,
  TerraConaInteriorOptionsFields,
  UnifiedCanvasDoc,
} from '../../../../domains/world/atlas';
import {
  resolveTerraConaAssetLabel,
  type TerraConaAssetDef,
  type TerraConaAssetStyleGroup,
  type TerraConaBuildingArchetype,
} from '../../../../domains/world/terra-cona';
import type { TerraConaBuildingPickHit } from '../../../../infrastructure/world/atlas-three';
import type { Locale } from '../../../../lib/i18n';

export type TerraConaBuildingEditPatch = {
  readonly x?: number;
  readonly z?: number;
  readonly rotationRad?: number;
  readonly scale?: number;
  readonly scaleX?: number;
  readonly scaleZ?: number;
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
  readonly stretchBlockedReason?: 'road' | 'water' | null;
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

export function formatTerraConaAssetLabel(id: string): string {
  return resolveTerraConaAssetLabel(id);
}

export const ARCHETYPE_ICON_MAP: Readonly<Record<TerraConaBuildingArchetype, ComponentType<IconProps>>> = {
  tavern: ForkKnife,
  smithy: Hammer,
  temple_cathedral: Church,
  townhouse: House,
  canal_house: Waves,
  warehouse: Warehouse,
  market_hall: Storefront,
  palace_civic: Bank,
  fortress_gate: Shield,
  cottage: HouseLine,
  tower: CastleTurret,
  manor: Buildings,
  academy_guild: BookOpen,
  harbor_infra: Anchor,
};

export function getArchetypeLabel(archetype: TerraConaBuildingArchetype, locale: Locale): string {
  const en = locale === 'en';
  switch (archetype) {
    case 'tavern': return en ? 'Tavern / Inn' : 'Taverne / Gasthaus';
    case 'smithy': return en ? 'Smithy / Workshop' : 'Schmiede / Werkstatt';
    case 'temple_cathedral': return en ? 'Temple / Cathedral' : 'Tempel / Kathedrale';
    case 'townhouse': return en ? 'Townhouse' : 'Bürgerhaus';
    case 'canal_house': return en ? 'Canal house' : 'Grachtenhaus';
    case 'warehouse': return en ? 'Warehouse' : 'Lagerhaus';
    case 'market_hall': return en ? 'Market hall' : 'Markthalle';
    case 'palace_civic': return en ? 'Palace / Hall' : 'Palais / Rathaus';
    case 'fortress_gate': return en ? 'Fortress / Gate' : 'Festung / Tor';
    case 'cottage': return en ? 'Cottage' : 'Bauernhaus / Hütte';
    case 'tower': return en ? 'Tower' : 'Turm';
    case 'manor': return en ? 'Manor' : 'Herrenhaus';
    case 'academy_guild': return en ? 'Academy / Guild' : 'Akademie / Gilde';
    case 'harbor_infra': return en ? 'Harbor / Infra' : 'Hafen / Infra';
  }
}

export function getAssetRoleLabel(role: TerraConaAssetDef['role'], locale: Locale): string {
  const en = locale === 'en';
  switch (role) {
    case 'landmark': return en ? 'Landmark' : 'Wahrzeichen';
    case 'infra': return en ? 'Infra' : 'Infrastruktur';
    default: return en ? 'Building' : 'Gebäude';
  }
}

export function getDungeonThemeLabel(theme: TerraConaInteriorDungeonTheme, locale: Locale): string {
  const en = locale === 'en';
  switch (theme) {
    case 'ancient': return en ? 'Ancient (Stone)' : 'Antik (Stein)';
    case 'grim': return en ? 'Grim (Crypt)' : 'Düster (Krypta)';
    case 'molten': return en ? 'Molten (Ember)' : 'Vulkanisch (Glut)';
    case 'verdant': return en ? 'Verdant (Grove)' : 'Überwuchert (Hain)';
    case 'frost': return en ? 'Frost (Ice)' : 'Frost (Eis)';
  }
}

export function getStyleGroupLabel(group: TerraConaAssetStyleGroup, locale: Locale): string {
  const en = locale === 'en';
  switch (group) {
    case 'europa': return en ? 'Europe' : 'Europa';
    case 'mittelmeer': return en ? 'Mediterranean' : 'Mittelmeer';
    case 'japan': return 'Japan';
    case 'steppe': return 'Steppe';
    case 'latam': return 'LatAm';
    case 'afrika': return en ? 'Africa' : 'Afrika';
    case 'orkland': return en ? 'Orcland' : 'Orkland';
  }
}

export const TERRA_CONA_STYLE_GROUPS: readonly ('all' | TerraConaAssetStyleGroup)[] = [
  'all', 'europa', 'mittelmeer', 'japan', 'steppe', 'latam', 'afrika', 'orkland',
];

const ROOM_TAG_LABELS: Readonly<Record<string, readonly [string, string]>> = {
  taproom: ['Schankraum', 'Taproom'],
  bar: ['Theke', 'Bar'],
  kitchen: ['Küche', 'Kitchen'],
  pantry: ['Vorrat', 'Pantry'],
  hall: ['Flur', 'Hallway'],
  guest: ['Gästezimmer', 'Guest room'],
  innkeeper: ['Wirtszimmer', 'Host room'],
  forge: ['Esse', 'Forge'],
  armory: ['Waffenlager', 'Armory'],
  shop: ['Laden', 'Shop'],
  living: ['Wohnraum', 'Living room'],
  nave: ['Mittelschiff', 'Nave'],
  aisle: ['Seitenschiff', 'Aisle'],
  vestibule: ['Vorhalle', 'Vestibule'],
  altar: ['Altarraum', 'Altar'],
  sacristy: ['Sakristei', 'Sacristy'],
  gallery: ['Empore', 'Gallery'],
  belfry: ['Glockenturm', 'Belfry'],
  gate: ['Torhalle', 'Gatehouse'],
  guard: ['Wachstube', 'Guard room'],
  cell: ['Zellen', 'Cells'],
  barracks: ['Kaserne', 'Barracks'],
  cmd: ['Kommandant', 'Commander'],
  hearth: ['Stube', 'Hearth'],
  dock: ['Kai', 'Dock'],
  storage: ['Lager', 'Storage'],
  office: ['Kontor', 'Office'],
  study: ['Studierzimmer', 'Study'],
  library: ['Bibliothek', 'Library'],
  throne: ['Thronsaal', 'Throne hall'],
  salon: ['Salon', 'Salon'],
  chamber: ['Kammer', 'Chamber'],
  vault: ['Gewölbe', 'Vault'],
  landing: ['Treppenpodest', 'Stair landing'],
};

const ROOM_TAG_ENTRIES_SORTED = Object.entries(ROOM_TAG_LABELS).sort((a, b) => b[0].length - a[0].length);

function readableRoomLabel(roomId: string, locale: Locale): string {
  const idx = locale === 'en' ? 1 : 0;
  for (const [token, pair] of ROOM_TAG_ENTRIES_SORTED) {
    if (roomId.includes(`-${token}`)) return pair[idx];
  }
  return locale === 'en' ? 'Room' : 'Raum';
}

export function summarizeBuildingFloorRooms(
  doc: UnifiedCanvasDoc,
  level: number,
  locale: Locale,
  roomCountFallback?: number,
): string {
  const rooms = doc.rooms.filter((r) => (r.floorLevel ?? 0) === level && !r.id.includes('corr-'));
  if (rooms.length === 0) {
    const n = roomCountFallback ?? 0;
    return n > 0 ? (locale === 'en' ? `${n} chambers` : `${n} Kammern`) : '';
  }
  if (level < 0) {
    return locale === 'en'
      ? `${rooms.length} connected chambers`
      : `${rooms.length} verbundene Kammern`;
  }
  const counts = new Map<string, number>();
  for (const r of rooms) {
    const label = readableRoomLabel(r.id, locale);
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return [...counts.entries()]
    .slice(0, 4)
    .map(([label, n]) => (n > 1 ? `${n}× ${label}` : label))
    .join(', ');
}

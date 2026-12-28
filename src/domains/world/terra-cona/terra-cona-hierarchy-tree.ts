/**
 * terra-cona-hierarchy-tree — Pure zoom-tier label visibility + expandable `Ebenen`
 * hierarchy tree builder for Terra Cona (`Terra Cona -> 23 Länder -> Hauptstadt -> Gebäude/Innenräume
 * + Nebenorte & Dungeon-POIs` + `Geografie (15)`).
 * Location: src/domains/world/terra-cona/terra-cona-hierarchy-tree.ts
 *
 * Pure domain — NO React, NO Three.js, NO Host SDKs.
 * Player-view redaction strictly hides `interiorSecretForPlayers` buildings and `gmNote` fields.
 */

import type {
  TerraConaBuildingEditsState,
  TerraConaCustomBuilding,
} from '../atlas/terra-cona-building-edits';
import {
  TERRA_CONA_GEOGRAPHY,
  TERRA_CONA_REALMS,
  resolveTerraConaAssetLabel,
  type TerraConaGeographyKind,
  type TerraConaRealm,
} from './terra-cona-canonical-world';
import {
  listTerraConaWorldSites,
  type TerraConaWorldSiteKind,
} from './terra-cona-world-pois';
import {
  listTerraConaBlueprintPlaces,
  listTerraConaBlueprintPlacesByRealm,
  terraConaCapitalBlueprintByCapitalName,
} from './terra-cona-city-blueprint-places';

export type TerraConaZoomTier = 'world' | 'region' | 'city';

export const TERRA_CONA_ZOOM_TIERS = {
  /** World overview: ALL 23 realms visible simultaneously. */
  worldMinSpan: 650,
  /** Region zoom: ALL 23 capitals + 15 geography features visible. */
  cityMaxSpan: 140,
} as const;

export function computeTerraConaZoomTier(span: number): TerraConaZoomTier {
  const s = Number.isFinite(span) ? span : 1200;
  if (s >= TERRA_CONA_ZOOM_TIERS.worldMinSpan) return 'world';
  if (s >= TERRA_CONA_ZOOM_TIERS.cityMaxSpan) return 'region';
  return 'city';
}

export type TerraConaLabelVisibility = {
  readonly visible: boolean;
  readonly opacity: number;
  readonly showDot: boolean;
};

/**
 * Deterministic, flicker-free zoom-tier label presentation for Terra Cona.
 * NEVER drops canonical realms at world zoom or canonical capitals/geography at region zoom!
 */
export function resolveTerraConaLabelVisibility(
  kind: 'state' | 'capital' | 'geography' | 'site' | 'building',
  span: number,
): TerraConaLabelVisibility {
  const tier = computeTerraConaZoomTier(span);
  if (kind === 'state') {
    if (tier === 'world') return { visible: true, opacity: 1, showDot: false };
    if (tier === 'region') return { visible: true, opacity: 0.42, showDot: false };
    return { visible: false, opacity: 0, showDot: false };
  }
  if (kind === 'capital') {
    if (tier === 'world') return { visible: false, opacity: 0, showDot: false };
    return { visible: true, opacity: tier === 'region' ? 1 : 0.88, showDot: true };
  }
  if (kind === 'geography') {
    if (tier === 'region') return { visible: true, opacity: 0.92, showDot: false };
    if (tier === 'city') return { visible: true, opacity: 0.45, showDot: false };
    return { visible: false, opacity: 0, showDot: false };
  }
  if (kind === 'site') {
    return tier === 'city'
      ? { visible: true, opacity: 0.95, showDot: true }
      : { visible: false, opacity: 0, showDot: false };
  }
  // Custom-named / landmark buildings in close city zoom
  return tier === 'city'
    ? { visible: true, opacity: 0.9, showDot: false }
    : { visible: false, opacity: 0, showDot: false };
}

export type TerraConaCanonicalMapLabel = {
  readonly id: string;
  readonly kind: 'state' | 'capital' | 'geography' | 'site';
  readonly text: string;
  readonly x: number;
  readonly z: number;
  readonly realmName?: string;
  readonly capital?: string;
  readonly geoKind?: TerraConaGeographyKind;
  readonly siteKind?: TerraConaWorldSiteKind;
};

let cachedBaseMapLabels: readonly TerraConaCanonicalMapLabel[] | null = null;

/**
 * Stable list of all canonical Terra Cona overlay labels:
 *  - 23 realms (`state`)
 *  - 23 capitals (`capital`)
 *  - 15 final geography features (`geography`)
 *  - All dry-land secondary towns & dungeon POIs (`site`)
 */
export function listTerraConaCanonicalMapLabels(): readonly TerraConaCanonicalMapLabel[] {
  if (cachedBaseMapLabels) return cachedBaseMapLabels;
  const out: TerraConaCanonicalMapLabel[] = [];
  for (const realm of TERRA_CONA_REALMS) {
    out.push({
      id: `tc-state-${realm.id}`,
      kind: 'state',
      text: realm.name,
      x: realm.realmX,
      z: realm.realmY,
      realmName: realm.name,
      capital: realm.capital,
    });
    out.push({
      id: `tc-cap-${realm.id}`,
      kind: 'capital',
      text: realm.capital,
      x: realm.capitalX,
      z: realm.capitalY,
      realmName: realm.name,
      capital: realm.capital,
    });
  }
  for (const feature of TERRA_CONA_GEOGRAPHY) {
    out.push({
      id: `tc-geo-${feature.id}`,
      kind: 'geography',
      text: feature.name,
      x: feature.x,
      z: feature.y,
      geoKind: feature.kind,
    });
  }
  for (const s of listTerraConaWorldSites()) {
    out.push({
      id: `tc-site-${s.id}`,
      kind: 'site',
      text: s.name,
      x: s.x,
      z: s.z,
      realmName: s.realm,
      capital: s.capital,
      siteKind: s.kind,
    });
  }
  cachedBaseMapLabels = out;
  return out;
}

function siteIsHiddenForView(
  siteId: string,
  kind: TerraConaWorldSiteKind,
  overrides: Readonly<Record<string, import('../atlas/terra-cona-building-edits').TerraConaBuildingOverride>> | undefined,
  isPlayerView: boolean,
): boolean {
  if (!overrides) return false;
  const ovDirect = Object.hasOwn(overrides, siteId) ? overrides[siteId] : undefined;
  if (ovDirect?.deleted === true) return true;
  if (isPlayerView && ovDirect?.interiorSecretForPlayers === true) return true;
  if (kind === 'secondary_town') {
    const firstKey = `${siteId}:0`;
    const ovFirst = Object.hasOwn(overrides, firstKey) ? overrides[firstKey] : undefined;
    if (isPlayerView && ovFirst?.interiorSecretForPlayers === true) return true;
  }
  return false;
}

/** Filters canonical map labels for `isPlayerView` and GM `deleted` / `customName` overrides. */
export function filterVisibleTerraConaMapLabels(
  labels: readonly TerraConaCanonicalMapLabel[],
  buildingEdits: TerraConaBuildingEditsState | null | undefined,
  isPlayerView = true,
): readonly TerraConaCanonicalMapLabel[] {
  const overrides = buildingEdits?.overrides;
  if (!overrides) return labels;
  return labels.flatMap((label) => {
    if (label.kind !== 'site') return [label];
    const siteId = label.id.startsWith('tc-site-') ? label.id.slice('tc-site-'.length) : label.id;
    const siteKind: TerraConaWorldSiteKind = label.siteKind ?? 'dungeon_poi';
    if (siteIsHiddenForView(siteId, siteKind, overrides, isPlayerView)) return [];
    const ov = Object.hasOwn(overrides, siteId) ? overrides[siteId] : undefined;
    const customName = ov?.customName?.trim();
    return [customName ? { ...label, text: customName } : label];
  });
}

export type TerraConaHierarchyBuildingNode = {
  readonly id: string;
  readonly label: string;
  readonly assetId: string;
  readonly landmark: boolean;
  readonly capital: string;
  readonly realmName: string;
  readonly x: number;
  readonly z: number;
  readonly isCustom: boolean;
  readonly isEdited: boolean;
  readonly hasSecretInterior: boolean;
  readonly hasCellar: boolean;
  readonly upperFloors: number;
};

export type TerraConaHierarchySiteNode = {
  readonly id: string;
  readonly label: string;
  readonly roleHint: string;
  readonly kind: TerraConaWorldSiteKind;
  readonly capital: string;
  readonly realmName: string;
  readonly x: number;
  readonly z: number;
  readonly primaryAssetId: string;
};

/**
 * Returns selectable overlay labels for all 184 CityBlueprintV1 medium & small settlements
 * (kept separate from `listTerraConaCanonicalMapLabels()` so S2 canonical label counts stay stable).
 */
export function listTerraConaBlueprintMapLabels(): readonly TerraConaCanonicalMapLabel[] {
  return listTerraConaBlueprintPlaces()
    .filter((p) => p.tier !== 'capital')
    .map((p) => ({
      id: `tc-bp-${p.slug}`,
      kind: 'site' as const,
      text: p.name,
      x: p.x,
      z: p.z,
      realmName: p.realmName,
      capital: p.capitalName,
      siteKind: 'secondary_town' as const,
    }));
}

export type TerraConaHierarchyBlueprintSettlementNode = {
  readonly id: string;
  readonly slug: string;
  readonly label: string;
  readonly tier: 'medium' | 'small';
  readonly roleNote: string;
  readonly blueprintFile: string;
  readonly realmName: string;
  readonly capital: string;
  readonly x: number;
  readonly z: number;
  readonly lotCount: number;
};

export type TerraConaHierarchyRealmNode = {
  readonly id: string;
  readonly realmId: number;
  readonly name: string;
  readonly geoType: string;
  readonly size: string;
  readonly realmX: number;
  readonly realmY: number;
  readonly capital: {
    readonly id: string;
    readonly name: string;
    readonly x: number;
    readonly z: number;
    readonly radiusWu: number;
    readonly blueprintSlug: string;
    readonly blueprintFile: string;
    readonly buildings: readonly TerraConaHierarchyBuildingNode[];
  };
  readonly secondaryTowns: readonly TerraConaHierarchySiteNode[];
  readonly dungeonPois: readonly TerraConaHierarchySiteNode[];
  readonly blueprintSettlements: readonly TerraConaHierarchyBlueprintSettlementNode[];
};

export type TerraConaHierarchyGeoNode = {
  readonly id: string;
  readonly name: string;
  readonly kind: TerraConaGeographyKind;
  readonly region: string;
  readonly x: number;
  readonly z: number;
};

export type TerraConaHierarchyTree = {
  readonly realms: readonly TerraConaHierarchyRealmNode[];
  readonly geography: readonly TerraConaHierarchyGeoNode[];
};

function isHiddenFromPlayer(
  secretFlag: boolean | undefined,
  isPlayerView: boolean,
): boolean {
  return isPlayerView && secretFlag === true;
}

function prettifyAssetId(assetId: string): string {
  return resolveTerraConaAssetLabel(assetId);
}

const WATERFRONT_INFRA_ASSET_IDS = new Set([
  'infra-city-bridge-arch',
  'infra-quay-wall-stone',
  'p2-jp-harbor-pier',
  'p4-la-lagoon-causeway',
  'p5-af-tropical-pier',
]);

function buildBuildingsForCapital(
  realm: TerraConaRealm,
  edits: TerraConaBuildingEditsState | null | undefined,
  isPlayerView: boolean,
): readonly TerraConaHierarchyBuildingNode[] {
  const out: TerraConaHierarchyBuildingNode[] = [];
  const seen = new Set<string>();
  const overrides = edits?.overrides;
  const knownCapitals = new Set(TERRA_CONA_REALMS.map((r) => r.capital));

  // 1) Custom GM-placed buildings belonging strictly to this capital (fallback realm only if capital unknown)
  if (edits?.customBuildings) {
    for (const cb of edits.customBuildings as readonly TerraConaCustomBuilding[]) {
      const matchesCapital = cb.capital === realm.capital;
      const matchesFallbackRealm = !knownCapitals.has(cb.capital) && cb.realm === realm.name;
      if (!matchesCapital && !matchesFallbackRealm) continue;
      const pairedOv = overrides && Object.hasOwn(overrides, cb.id) ? overrides[cb.id] : undefined;
      if (
        isHiddenFromPlayer(cb.interiorSecretForPlayers, isPlayerView) ||
        isHiddenFromPlayer(pairedOv?.interiorSecretForPlayers, isPlayerView)
      ) {
        seen.add(cb.id);
        continue;
      }
      seen.add(cb.id);
      out.push({
        id: cb.id,
        label: cb.customName?.trim() || prettifyAssetId(cb.assetId),
        assetId: cb.assetId,
        landmark: cb.landmark,
        capital: realm.capital,
        realmName: realm.name,
        x: cb.x,
        z: cb.z,
        isCustom: true,
        isEdited: true,
        hasSecretInterior: isPlayerView
          ? false
          : Boolean(cb.interiorSecretForPlayers || pairedOv?.interiorSecretForPlayers),
        hasCellar: cb.interiorHasCellar !== false,
        upperFloors: cb.interiorUpperFloors ?? 1,
      });
    }
  }

  // 2) Notable dry-plaza canonical landmarks FIRST — mirrors `terra-cona-metropolis.ts` index assignment!
  const civicLandmarks = realm.landmarkIds.filter((id) => !WATERFRONT_INFRA_ASSET_IDS.has(id));
  const plazaLandmarks = civicLandmarks.length > 0 ? civicLandmarks : realm.landmarkIds;
  plazaLandmarks.forEach((assetId, idx) => {
    const id = `${realm.capital}:${idx}`;
    if (seen.has(id)) return;
    seen.add(id);
    const ov = overrides && Object.hasOwn(overrides, id) ? overrides[id] : undefined;
    if (ov?.deleted) return;
    if (isHiddenFromPlayer(ov?.interiorSecretForPlayers, isPlayerView)) return;
    out.push({
      id,
      label: ov?.customName?.trim() || prettifyAssetId(ov?.assetId || assetId),
      assetId: ov?.assetId || assetId,
      landmark: true,
      capital: realm.capital,
      realmName: realm.name,
      x: ov?.x ?? realm.capitalX,
      z: ov?.z ?? realm.capitalY,
      isCustom: false,
      isEdited: Boolean(ov),
      hasSecretInterior: isPlayerView ? false : Boolean(ov?.interiorSecretForPlayers),
      hasCellar: ov?.interiorHasCellar !== false,
      upperFloors: ov?.interiorUpperFloors ?? 1,
    });
  });

  // 3) Remaining overridden procedural buildings (sorted deterministically, strict numeric building suffix)
  if (overrides) {
    const prefix = `${realm.capital}:`;
    const sortedKeys = Object.keys(overrides).sort();
    for (const id of sortedKeys) {
      if (!id.startsWith(prefix) || seen.has(id)) continue;
      const suffix = id.slice(prefix.length);
      if (!/^\d+$/.test(suffix)) continue;
      const ov = overrides[id]!;
      if (ov.deleted) continue;
      if (isHiddenFromPlayer(ov.interiorSecretForPlayers, isPlayerView)) continue;
      seen.add(id);
      const resolvedAsset =
        ov.assetId || realm.fabricIds[0] || realm.landmarkIds[0] || 'euro-karree-straight-v1';
      out.push({
        id,
        label: ov.customName?.trim() || prettifyAssetId(resolvedAsset),
        assetId: resolvedAsset,
        landmark: false,
        capital: realm.capital,
        realmName: realm.name,
        x: ov.x ?? realm.capitalX,
        z: ov.z ?? realm.capitalY,
        isCustom: false,
        isEdited: true,
        hasSecretInterior: isPlayerView ? false : Boolean(ov.interiorSecretForPlayers),
        hasCellar: ov.interiorHasCellar !== false,
        upperFloors: ov.interiorUpperFloors ?? 1,
      });
    }
  }

  return out;
}

/**
 * Builds the full expandable `Ebenen` hierarchy tree for Terra Cona.
 * Strictly deterministic and fail-closed (`isPlayerView` defaults to `true`)!
 */
export function buildTerraConaHierarchyTree(input?: {
  readonly buildingEdits?: TerraConaBuildingEditsState | null;
  readonly isPlayerView?: boolean;
}): TerraConaHierarchyTree {
  const isPlayerView = input?.isPlayerView ?? true;
  const edits = input?.buildingEdits ?? null;
  const overrides = edits?.overrides;
  const sites = listTerraConaWorldSites();

  const sitesByRealm = new Map<string, { towns: TerraConaHierarchySiteNode[]; pois: TerraConaHierarchySiteNode[] }>();
  for (const s of sites) {
    if (siteIsHiddenForView(s.id, s.kind, overrides, isPlayerView)) continue;
    const ov = overrides && Object.hasOwn(overrides, s.id) ? overrides[s.id] : undefined;
    const bucket = sitesByRealm.get(s.realm) ?? { towns: [], pois: [] };
    const node: TerraConaHierarchySiteNode = {
      id: s.id,
      label: ov?.customName?.trim() || s.name,
      roleHint: s.roleHint,
      kind: s.kind,
      capital: s.capital,
      realmName: s.realm,
      x: ov?.x ?? s.x,
      z: ov?.z ?? s.z,
      primaryAssetId: ov?.assetId || s.primaryAssetId,
    };
    if (s.kind === 'secondary_town') bucket.towns.push(node);
    else bucket.pois.push(node);
    sitesByRealm.set(s.realm, bucket);
  }

  const realms: TerraConaHierarchyRealmNode[] = TERRA_CONA_REALMS.map((realm) => {
    const bucket = sitesByRealm.get(realm.name) ?? { towns: [], pois: [] };
    const capBp = terraConaCapitalBlueprintByCapitalName(realm.capital);
    const bpSettlements: TerraConaHierarchyBlueprintSettlementNode[] = listTerraConaBlueprintPlacesByRealm(realm.id)
      .filter((p) => p.tier !== 'capital')
      .map((p) => ({
        id: `tc-bp-node-${p.slug}`,
        slug: p.slug,
        label: p.name,
        tier: p.tier === 'medium' ? 'medium' : 'small',
        roleNote: p.roleNote,
        blueprintFile: p.blueprintFile,
        realmName: p.realmName,
        capital: p.capitalName,
        x: p.x,
        z: p.z,
        lotCount: p.lotCount,
      }));
    return {
      id: `tc-realm-${realm.id}`,
      realmId: realm.id,
      name: realm.name,
      geoType: realm.geoType,
      size: realm.size,
      realmX: realm.realmX,
      realmY: realm.realmY,
      capital: {
        id: `tc-capital-${realm.id}`,
        name: realm.capital,
        x: realm.capitalX,
        z: realm.capitalY,
        radiusWu: realm.cityRadiusWu,
        blueprintSlug: capBp?.slug ?? '',
        blueprintFile: capBp?.blueprintFile ?? '',
        buildings: buildBuildingsForCapital(realm, edits, isPlayerView),
      },
      secondaryTowns: bucket.towns,
      dungeonPois: bucket.pois,
      blueprintSettlements: bpSettlements,
    };
  });

  const geography: TerraConaHierarchyGeoNode[] = TERRA_CONA_GEOGRAPHY.map((g) => ({
    id: g.id,
    name: g.name,
    kind: g.kind,
    region: g.region,
    x: g.x,
    z: g.y,
  }));

  return { realms, geography };
}

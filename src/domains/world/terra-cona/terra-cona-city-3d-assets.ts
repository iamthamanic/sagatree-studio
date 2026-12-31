/**
 * terra-cona-city-3d-assets — World-agnostic cultural realm resolver for compiled
 * CityBlueprintV1 3D city scenes. Maps ANY blueprint (all 207 Terra Cona places +
 * custom worlds) exclusively to real textured Meshy GLBs in `TERRA_CONA_ASSET_BY_ID`
 * (zero grey fallback boxes, zero Dornell hardcodes).
 * Location: src/domains/world/terra-cona/terra-cona-city-3d-assets.ts
 */

import {
  TERRA_CONA_ASSET_BY_ID,
  TERRA_CONA_REALMS,
  terraConaRealmByCapital,
  terraConaRealmByName,
  type TerraConaRealm,
  type TerraConaStylePackId,
} from './terra-cona-canonical-world';
import {
  resolveBlueprintInfraAssets,
  resolveBlueprintLandmarkAssetId,
  resolveBlueprintLotAssetId,
} from './terra-cona-blueprint-asset-mapper';
import { terraConaBlueprintPlaceBySlug } from './terra-cona-city-blueprint-places';

export type City3dAssetResolverInput = {
  readonly slug: string;
  readonly name: string;
  readonly realm?: string;
  readonly landmarks: ReadonlyArray<{ readonly glb?: string; readonly rawGlb?: string }>;
  readonly lots: ReadonlyArray<{ readonly glb?: string; readonly rawGlb?: string }>;
};

function inferStylePackFromBlueprint(
  bp: Pick<City3dAssetResolverInput, 'landmarks' | 'lots'>,
): TerraConaStylePackId {
  const glbs = [
    ...bp.landmarks.map((l) => l.glb ?? l.rawGlb ?? ''),
    ...bp.lots.slice(0, 40).map((l) => l.glb ?? l.rawGlb ?? ''),
  ].join(' ');
  if (/\bjp-/.test(glbs)) return 'japan-harbor';
  if (/\bdesert-|\bp5-af-/.test(glbs)) return 'desert-gulf';
  if (/\borc-|\bork-|\bp7-ork-/.test(glbs)) return 'orkland';
  if (/\bmed-/.test(glbs)) return 'mediterranean';
  if (/\bnordic-/.test(glbs)) return 'nordic-lakes';
  if (/\bslavic-|\bsteppe-|\bp3-st-/.test(glbs)) return 'steppe-slavic';
  if (/\bp4-la-|\blatam-/.test(glbs)) return 'latam-colonial';
  if (/\belven-/.test(glbs)) return 'elven-paris';
  return 'euro-civic';
}

export function resolveTerraConaRealmForBlueprint(bp: City3dAssetResolverInput): TerraConaRealm {
  const place = terraConaBlueprintPlaceBySlug(bp.slug);
  if (place) {
    const byId = TERRA_CONA_REALMS.find((r) => r.id === place.realmId);
    if (byId) return byId;
  }
  const byCap = terraConaRealmByCapital(bp.name);
  if (byCap) return byCap;
  if (bp.realm) {
    const byRealm = terraConaRealmByName(bp.realm);
    if (byRealm) return byRealm;
  }
  const inferredStyle = inferStylePackFromBlueprint(bp);
  const sample = TERRA_CONA_REALMS.find((r) => r.stylePack === inferredStyle);
  return sample ?? TERRA_CONA_REALMS[0]!;
}

export function resolveCompiledCityAssetSet(bp: City3dAssetResolverInput): {
  readonly realm: TerraConaRealm;
  readonly bridgeAssetId: string;
  readonly quayAssetId: string;
  readonly wallStyle: 'stone' | 'basalt' | 'kremlin' | 'sandstone';
  readonly resolveLandmarkAssetId: (
    landmark: { readonly id: string; readonly name: string; readonly role: string; readonly rawGlb?: string },
    index: number,
  ) => string;
  readonly resolveLotAssetId: (
    lot: { readonly id: string; readonly role: string; readonly styleZone?: string; readonly rawGlb?: string },
    index: number,
  ) => string;
} {
  const realm = resolveTerraConaRealmForBlueprint(bp);
  const infra = resolveBlueprintInfraAssets(realm);
  const ensureReal = (id: string, fallback: string): string =>
    TERRA_CONA_ASSET_BY_ID.has(id) ? id : fallback;
  return {
    realm,
    bridgeAssetId: ensureReal(infra.bridgeAssetId, 'infra-city-bridge-arch'),
    quayAssetId: ensureReal(infra.quayAssetId, 'infra-quay-wall-stone'),
    wallStyle: infra.wallStyle,
    resolveLandmarkAssetId: (lm, index) => {
      const candidate = resolveBlueprintLandmarkAssetId(
        realm,
        { id: lm.id, name: lm.name, role: lm.role, ...(lm.rawGlb ? { glb: lm.rawGlb } : {}) },
        index,
      );
      return ensureReal(candidate, realm.landmarkIds[0] ?? 'euro-cathedral-dome-v1');
    },
    resolveLotAssetId: (lot, index) => {
      const candidate = resolveBlueprintLotAssetId(
        realm,
        {
          id: lot.id,
          role: lot.role,
          ...(lot.styleZone ? { styleZone: lot.styleZone } : {}),
          ...(lot.rawGlb ? { glb: lot.rawGlb } : {}),
        },
        index,
      );
      return ensureReal(candidate, realm.fabricIds[0] ?? 'euro-karree-straight-v1');
    },
  };
}

/**
 * atlas-three-multimap-terrain-source — Synchronize the shared chunked world terrain source & overlays.
 * Location: src/infrastructure/world/atlas-three/atlas-three-multimap-terrain-source.ts
 */
import {
  DEFAULT_ATLAS_BOUNDS,
  computeHeightfieldDirtyWorldBounds,
  createAtlasTerrainRegionCatalog,
  type AtlasHeightfield,
  type AtlasTerrainRegion,
  type AtlasWorldHeightfieldOverlay,
  type AtlasWorldHeightfieldSource,
  type AtlasWorldScenePlan,
  type AtlasWorldTerrainBounds,
} from '../../../domains/world/atlas';
import type { AtlasThreeWorldTerrain } from './atlas-three-world-terrain';
import {
  applyActiveCityCarverToElevation,
  getActiveCityWorldCarver,
  getActiveCityWorldCarverRevision,
  sampleActiveCityMicroDetailMask,
} from './atlas-three-city-world-carver-state';
import {
  hfBiomeKey,
  hfElevationKey,
  hfVersionKey,
  type AtlasThreeWorldMapSource,
} from './atlas-three-multimap-helpers';

const lastCarverBoundsByTerrain = new WeakMap<
  AtlasThreeWorldTerrain,
  AtlasWorldTerrainBounds | null
>();

function unionBounds(
  a: AtlasWorldTerrainBounds | null,
  b: AtlasWorldTerrainBounds | null,
): AtlasWorldTerrainBounds | null {
  if (!a) return b;
  if (!b) return a;
  return {
    minX: Math.min(a.minX, b.minX),
    minZ: Math.min(a.minZ, b.minZ),
    maxX: Math.max(a.maxX, b.maxX),
    maxZ: Math.max(a.maxZ, b.maxZ),
  };
}

export function wrapTerraConaSourceWithActiveCityCarver(
  base: AtlasWorldHeightfieldSource,
  carverRev: number,
): AtlasWorldHeightfieldSource {
  if (!base.baseRelief) return base;
  return {
    ...base,
    revisionKey: `${base.revisionKey}:cv${carverRev}`,
    baseRelief: {
      ...base.baseRelief,
      sampleElevation: (x: number, z: number) =>
        applyActiveCityCarverToElevation(base.baseRelief!.sampleElevation(x, z), x, z),
      sampleMicroDetailMask: (x: number, z: number) => sampleActiveCityMicroDetailMask(x, z),
    },
  };
}

export type MultiMapTerrainSourceContext = {
  lastTerrainSourceKey: string;
  lastSiblingSignature: string;
  lastRootId: string | null;
  readonly terraConaHeightfieldOverride: AtlasWorldHeightfieldSource | null;
  readonly worldTerrain: AtlasThreeWorldTerrain;
  readonly lastHeightfieldsByMapId: Map<string, AtlasHeightfield>;
  readonly lastOverlayMetaByMapId: Map<
    string,
    { readonly placementKey: string; readonly worldBounds: AtlasWorldTerrainBounds }
  >;
};

  export function syncSharedWorldTerrainSource(
  ctx: MultiMapTerrainSourceContext,
    scenePlan: AtlasWorldScenePlan,
    sources: ReadonlyMap<string, AtlasThreeWorldMapSource>,
  ): void {
    if (ctx.terraConaHeightfieldOverride) {
      const carverRev = getActiveCityWorldCarverRevision();
      const base = ctx.terraConaHeightfieldOverride;
      const key = `tc:${base.revisionKey}:cv${carverRev}`;
      if (ctx.lastTerrainSourceKey !== key) {
        const overrideChanged = !ctx.lastTerrainSourceKey.startsWith(`tc:${base.revisionKey}:`);
        const activeCarver = getActiveCityWorldCarver();
        const nextBounds: AtlasWorldTerrainBounds | null = activeCarver
          ? {
              minX: activeCarver.boundsMinX - 12,
              minZ: activeCarver.boundsMinZ - 12,
              maxX: activeCarver.boundsMaxX + 12,
              maxZ: activeCarver.boundsMaxZ + 12,
            }
          : null;
        const prevCarverBounds = lastCarverBoundsByTerrain.get(ctx.worldTerrain) ?? null;
        const dirtyBounds = overrideChanged ? null : unionBounds(prevCarverBounds, nextBounds);
        lastCarverBoundsByTerrain.set(ctx.worldTerrain, nextBounds);
        ctx.lastTerrainSourceKey = key;
        ctx.lastRootId = scenePlan.rootMapId ?? 'terra-cona-root';
        ctx.lastSiblingSignature = '';
        ctx.lastHeightfieldsByMapId.clear();
        ctx.lastOverlayMetaByMapId.clear();
        const wrappedSource = wrapTerraConaSourceWithActiveCityCarver(base, carverRev);
        const wasAlreadyTerraCona = ctx.lastTerrainSourceKey.startsWith('tc:');
        if (!wasAlreadyTerraCona) {
          ctx.worldTerrain.invalidateMaterial();
          ctx.worldTerrain.setSource(wrappedSource);
        } else if (overrideChanged) {
          ctx.worldTerrain.setSource(wrappedSource);
        } else {
          ctx.worldTerrain.setSource(wrappedSource, dirtyBounds, { preserveCache: true });
        }
      }
      return;
    }
    const rootId = scenePlan.rootMapId;
    const rootSource = rootId ? sources.get(rootId) : undefined;
    const rawRootHf = rootSource?.doc.heightfield ?? null;
    const rootHf = rawRootHf && !rawRootHf.biomeOnly ? rawRootHf : null;
    if (!rootHf || !rootSource) {
      if (ctx.lastTerrainSourceKey !== '') {
        ctx.lastTerrainSourceKey = '';
        ctx.lastSiblingSignature = '';
        ctx.lastRootId = null;
        ctx.lastHeightfieldsByMapId.clear();
        ctx.lastOverlayMetaByMapId.clear();
        ctx.worldTerrain.invalidateMaterial();
        ctx.worldTerrain.setCatalog(null);
      }
      return;
    }

    const overlays: AtlasWorldHeightfieldOverlay[] = [];
    const overlayParts: string[] = [];
    const overlayPlacementById = new Map<string, string>();
    const rootHfKey = hfVersionKey(rootHf);
    const rootElevKey = hfElevationKey(rootHf);
    const rootBiomeKey = hfBiomeKey(rootHf);
    /** Sibling regions: outdoor HFs whose origin sits outside the root AABB (synthetic / extra continents). */
    const siblingRegions: AtlasTerrainRegion[] = [];
    const siblingParts: string[] = [];
    const rootBounds = {
      minX: rootHf.originX,
      minZ: rootHf.originZ,
      maxX: rootHf.originX + (rootHf.cols - 1) * rootHf.cellSize,
      maxZ: rootHf.originZ + (rootHf.rows - 1) * rootHf.cellSize,
    };

    for (const entry of scenePlan.entries) {
      if (entry.depth === 1) continue;
      const src = sources.get(entry.mapId);
      if (!src || src.look !== 'outdoor' || !src.doc.heightfield) continue;
      const hf = src.doc.heightfield;
      const hfKey = hfVersionKey(hf);
      const sameIdentityElevationAsRoot =
        hfElevationKey(hf) === rootElevKey &&
        Math.abs(entry.worldTransform.scaleX - 1) < 1e-3 &&
        Math.abs(entry.worldTransform.scaleY - 1) < 1e-3;
      // Skip identity-scaled copies whose elevation matches the root world map unless they carry unique biome paint (#1310).
      if (sameIdentityElevationAsRoot && (!hf.biomeMask || hfBiomeKey(hf) === rootBiomeKey)) {
        continue;
      }
      const effectiveHf = sameIdentityElevationAsRoot ? { ...hf, biomeOnly: true } : hf;
      const effectiveHfKey = sameIdentityElevationAsRoot ? hfVersionKey(effectiveHf) : hfKey;
      const isIdentityWorldScale =
        Math.abs(entry.worldTransform.scaleX - 1) < 1e-2 &&
        Math.abs(entry.worldTransform.scaleY - 1) < 1e-2;
      const hfMinX = effectiveHf.originX;
      const hfMinZ = effectiveHf.originZ;
      const hfMaxX = effectiveHf.originX + (effectiveHf.cols - 1) * effectiveHf.cellSize;
      const hfMaxZ = effectiveHf.originZ + (effectiveHf.rows - 1) * effectiveHf.cellSize;
      const hfDisjointFromRoot =
        hfMinX > rootBounds.maxX + 1 ||
        hfMinZ > rootBounds.maxZ + 1 ||
        hfMaxX < rootBounds.minX - 1 ||
        hfMaxZ < rootBounds.minZ - 1;
      const hfExtendsBeyondRoot =
        hfMinX < rootBounds.minX - 1 ||
        hfMinZ < rootBounds.minZ - 1 ||
        hfMaxX > rootBounds.maxX + 1 ||
        hfMaxZ > rootBounds.maxZ + 1;
      const isSiblingRegion =
        !effectiveHf.biomeOnly &&
        (hfDisjointFromRoot || (isIdentityWorldScale && hfExtendsBeyondRoot));
      if (isSiblingRegion) {
        const regionId = `region.${entry.mapId}`;
        siblingRegions.push({
          regionId,
          revisionKey: effectiveHfKey,
          heightfield: effectiveHf,
        });
        siblingParts.push(`${regionId}:${effectiveHfKey}`);
        continue;
      }
      const verticalScale = Math.sqrt(
        Math.max(1e-8, entry.worldTransform.scaleX * entry.worldTransform.scaleY),
      );
      const elevationScale = Math.max(0.012, Math.min(0.06, verticalScale * 4));
      const srcBounds = src.bounds ?? DEFAULT_ATLAS_BOUNDS;
      const wt = entry.worldTransform;
      overlays.push({
        id: entry.mapId,
        worldBounds: {
          minX: entry.worldAabb.minX,
          minZ: entry.worldAabb.minY,
          maxX: entry.worldAabb.maxX,
          maxZ: entry.worldAabb.maxY,
        },
        heightfield: effectiveHf,
        elevationScale,
        featherRatio: 0.24,
        worldTransform: {
          centerX: wt.centerX,
          centerZ: wt.centerY,
          scaleX: wt.scaleX,
          scaleZ: wt.scaleY,
          rotationRad: wt.rotationRad,
          localBounds: {
            minX: srcBounds.minX,
            minZ: srcBounds.minY,
            maxX: srcBounds.maxX,
            maxZ: srcBounds.maxY,
          },
        },
      });
      const placementKey = `${Math.round(wt.centerX * 100)},${Math.round(wt.centerY * 100)},${Math.round(wt.scaleX * 10000)},${Math.round(wt.scaleY * 10000)},${Math.round(wt.rotationRad * 10000)},${Math.round(srcBounds.minX * 100)},${Math.round(srcBounds.minY * 100)},${Math.round(srcBounds.maxX * 100)},${Math.round(srcBounds.maxY * 100)},${Math.round(elevationScale * 10000)}`;
      overlayPlacementById.set(entry.mapId, placementKey);
      overlayParts.push(`${entry.mapId}:${effectiveHfKey}@${placementKey}`);
    }

    const regions: AtlasTerrainRegion[] = [
      {
        regionId: rootId ?? 'world',
        revisionKey: hfVersionKey(rootHf),
        heightfield: rootHf,
        overlays,
      },
      ...siblingRegions,
    ];
    const siblingSignature = siblingParts.sort().join(',');
    const key = `cat:${regions.map((r) => `${r.regionId}:${r.revisionKey}`).join('|')}|ov:${overlayParts.sort().join(',')}|sib:${siblingSignature}`;
    if (key === ctx.lastTerrainSourceKey) return;
    ctx.lastTerrainSourceKey = key;

    // Compute minimal dirty world bounds across changed heightfields so only affected chunks remesh (#1311).
    const rootChanged = ctx.lastRootId !== (rootId ?? null);
    let dirtyWorldBounds: AtlasWorldTerrainBounds | null = null;
    let hasUnknownDirtyScope =
      ctx.lastHeightfieldsByMapId.size === 0 ||
      rootChanged ||
      ctx.lastSiblingSignature !== siblingSignature;
    let dataMutated = false;
    ctx.lastRootId = rootId ?? null;
    if (rootChanged) {
      ctx.worldTerrain.invalidateMaterial();
    }
    ctx.lastSiblingSignature = siblingSignature;
    const activeIds = new Set<string>(overlays.map((o) => o.id));
    if (rootId) activeIds.add(rootId);
    const accumulateDirty = (b: AtlasWorldTerrainBounds | null): void => {
      if (!b) return;
      dirtyWorldBounds = dirtyWorldBounds
        ? {
            minX: Math.min(dirtyWorldBounds.minX, b.minX),
            minZ: Math.min(dirtyWorldBounds.minZ, b.minZ),
            maxX: Math.max(dirtyWorldBounds.maxX, b.maxX),
            maxZ: Math.max(dirtyWorldBounds.maxZ, b.maxZ),
          }
        : b;
    };
    for (const prevId of [...ctx.lastHeightfieldsByMapId.keys()]) {
      if (!activeIds.has(prevId)) {
        ctx.lastHeightfieldsByMapId.delete(prevId);
        const prevMeta = ctx.lastOverlayMetaByMapId.get(prevId);
        if (prevMeta) {
          accumulateDirty(prevMeta.worldBounds);
          ctx.lastOverlayMetaByMapId.delete(prevId);
        } else {
          hasUnknownDirtyScope = true;
        }
      }
    }
    if (rootId) {
      const prevRoot = ctx.lastHeightfieldsByMapId.get(rootId);
      if (!prevRoot) {
        hasUnknownDirtyScope = true;
      } else if (hfVersionKey(prevRoot) !== rootHfKey) {
        dataMutated = true;
        accumulateDirty(computeHeightfieldDirtyWorldBounds(prevRoot, rootHf));
      }
      ctx.lastHeightfieldsByMapId.set(rootId, rootHf);
    }
    for (const ov of overlays) {
      const prevOv = ctx.lastHeightfieldsByMapId.get(ov.id);
      const prevMeta = ctx.lastOverlayMetaByMapId.get(ov.id);
      const nextPlacementKey = overlayPlacementById.get(ov.id) ?? '';
      if (!prevOv) {
        accumulateDirty(ov.worldBounds);
      } else {
        if (hfVersionKey(prevOv) !== hfVersionKey(ov.heightfield)) {
          dataMutated = true;
          accumulateDirty(
            computeHeightfieldDirtyWorldBounds(prevOv, ov.heightfield, ov.worldTransform),
          );
        }
        if (prevMeta && prevMeta.placementKey !== nextPlacementKey) {
          dataMutated = true;
          accumulateDirty(prevMeta.worldBounds);
          accumulateDirty(ov.worldBounds);
        }
      }
      ctx.lastHeightfieldsByMapId.set(ov.id, ov.heightfield);
      ctx.lastOverlayMetaByMapId.set(ov.id, {
        placementKey: nextPlacementKey,
        worldBounds: ov.worldBounds,
      });
    }

    ctx.worldTerrain.setCatalog(
      createAtlasTerrainRegionCatalog({
        regions,
        revisionKey: key,
        waterLevel: rootHf.waterLevel,
      }),
      hasUnknownDirtyScope ? null : dirtyWorldBounds,
      { preserveCache: !dataMutated && !hasUnknownDirtyScope },
    );
  }

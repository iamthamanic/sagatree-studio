/**
 * unifiedAtlasForgeOps — Pure preview builders and commit outcome helpers for the
 * Dungeon Forge and Settlement Forge extracted from UnifiedAtlasEditor.tsx.
 */
import {
  buildSettlementBaselineSignatures,
  buildSettlementGeneratorMeta,
  commitSettlementToDoc,
  dungeonCommitPayloadFromResults,
  generateDungeon,
  generateSettlementExterior,
  isSettlementGeneratedFeatureId,
  rasterizeDungeonGenerateResult,
  type DungeonCommitPayload,
  type DungeonGenerateResult,
  type DungeonRasterizeResult,
  type DungeonThemeKey,
  type SettlementBiomeKind,
  type SettlementGenerateResult,
  type SettlementGeneratorMeta,
  type SettlementProfileId,
  type UnifiedCanvasDoc,
} from '../../../../domains/world/atlas';
import { CITY_RECT } from './eldoria-scene';

export function buildDungeonPreviewResult(params: {
  readonly seedRaw: string;
  readonly roomCount: number;
  readonly themeKey: DungeonThemeKey;
}):
  | {
      readonly ok: true;
      readonly generate: DungeonGenerateResult;
      readonly raster: DungeonRasterizeResult;
      readonly payload: DungeonCommitPayload;
    }
  | { readonly ok: false; readonly errorDe: string } {
  const seedRaw = params.seedRaw.trim();
  if (!/^\d+$/.test(seedRaw)) {
    return {
      ok: false,
      errorDe: 'Ungültiger Seed — bitte nur Ziffern eingeben. Karte unverändert.',
    };
  }
  const seedNum = Number.parseInt(seedRaw, 10);
  if (!Number.isFinite(seedNum)) {
    return { ok: false, errorDe: 'Ungültiger Seed — Karte unverändert.' };
  }
  const result = generateDungeon({
    seed: seedNum,
    roomCount: params.roomCount,
    loopChance: 0.18,
    themeKey: params.themeKey,
    originX: CITY_RECT.x + 8,
    originY: CITY_RECT.y + CITY_RECT.height + 4,
    unitScale: 1.1,
  });
  if (!result.valid) {
    return { ok: false, errorDe: result.error ?? 'Generierung fehlgeschlagen — Karte unverändert' };
  }
  const raster = rasterizeDungeonGenerateResult(result);
  if (!raster.valid || !raster.passable) {
    return { ok: false, errorDe: raster.error ?? 'Rasterisierung fehlgeschlagen — Karte unverändert' };
  }
  const payload = dungeonCommitPayloadFromResults(result, raster);
  if (!payload) {
    return { ok: false, errorDe: 'Vorschau konnte nicht gebaut werden — Karte unverändert' };
  }
  return { ok: true, generate: result, raster, payload };
}

export function buildSettlementPreviewResult(params: {
  readonly seedRaw: string;
  readonly profile: SettlementProfileId;
  readonly biome: SettlementBiomeKind;
  readonly population?: number;
  readonly heightfield: UnifiedCanvasDoc['heightfield'] | null | undefined;
}):
  | { readonly ok: true; readonly result: SettlementGenerateResult }
  | { readonly ok: false; readonly errorDe: string } {
  const seedRaw = params.seedRaw.trim();
  if (!/^\d+$/.test(seedRaw)) {
    return { ok: false, errorDe: 'Ungültiger Seed — bitte nur Ziffern eingeben.' };
  }
  const seedNum = Number.parseInt(seedRaw, 10);
  if (!Number.isFinite(seedNum)) {
    return { ok: false, errorDe: 'Ungültiger Seed.' };
  }
  const result = generateSettlementExterior({
    seed: seedNum,
    profile: params.profile,
    biome: params.biome,
    ...(params.population !== undefined ? { population: params.population } : {}),
    heightfield: params.heightfield ?? null,
  });
  return { ok: true, result };
}

export function commitSettlementPreviewOutcome(params: {
  readonly workingDoc: UnifiedCanvasDoc;
  readonly settlementPreview: SettlementGenerateResult;
  readonly settlementPreviewBiome: SettlementBiomeKind;
  readonly settlementMeta: SettlementGeneratorMeta | null;
  readonly settlementBaseline: SettlementGenerateResult | null;
  readonly settlementKnownGeneratedIds: ReadonlySet<string>;
  readonly settlementBaselineSignatures: Readonly<Record<string, string>>;
}): {
  readonly nextDoc: UnifiedCanvasDoc;
  readonly nextMeta: SettlementGeneratorMeta;
  readonly summaryDe: string;
} {
  const {
    workingDoc,
    settlementPreview,
    settlementPreviewBiome,
    settlementMeta,
    settlementBaseline,
    settlementKnownGeneratedIds,
    settlementBaselineSignatures,
  } = params;
  const outcome = commitSettlementToDoc(workingDoc, settlementPreview, {
    replaceGenerated: true,
    baseline: settlementBaseline,
    protectedIds: new Set(settlementMeta?.lockedIds ?? []),
    knownGeneratedIds: settlementKnownGeneratedIds,
    baselineSignatures: settlementBaselineSignatures,
  });
  const committedGeneratedIds = Array.from(
    new Set(
      [
        ...outcome.doc.rooms.map((r) => r.id),
        ...outcome.doc.strokes.map((s) => s.id),
        ...outcome.doc.objects.map((o) => o.id),
      ].filter((id) => isSettlementGeneratedFeatureId(id)),
    ),
  ).sort();
  const committedSignatures = buildSettlementBaselineSignatures(outcome.doc);
  const nextMeta = buildSettlementGeneratorMeta(settlementPreview, true, {
    biome: settlementPreviewBiome,
    ...(settlementMeta?.population !== undefined ? { population: settlementMeta.population } : {}),
    manualDirty: outcome.preservedIds.length > 0,
    lockedIds: outcome.preservedIds,
    generatedIds: committedGeneratedIds,
    baselineSignatures: committedSignatures,
  });
  const summaryDe =
    outcome.preservedIds.length > 0
      ? `Übernommen (${outcome.addedCount} neu, ${outcome.preservedIds.length} manuelle Edits geschützt).`
      : `Siedlung übernommen (${settlementPreview.meta.buildingCount} Gebäude).`;
  return { nextDoc: outcome.doc, nextMeta, summaryDe };
}

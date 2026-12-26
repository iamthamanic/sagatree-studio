/**
 * Shared types, ID scoping, fixture loaders, and ownership checks for Terra Cona provisioning.
 * Location: server/src/application/terra-cona-provision/provision_auenwelt_test_saga/provision-helpers.ts
 */
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Actor } from '../../../modules/identity/index.ts';
import {
  AUENWELT_CANVAS_REVISION,
  AUENWELT_DATA_VERSION,
  AUENWELT_PACKAGE_ID,
  AUENWELT_SAGA_SLUG,
} from './constants.ts';
import {
  terraConaNpcDefinitionPayload,
  type TerraConaNpcCreatureSeed,
} from './content-pack.ts';
import {
  AUENWELT_PREVIOUS_CHARACTER_DESCRIPTIONS,
  AUENWELT_PREVIOUS_LORE_BODY_SHA256,
  AUENWELT_PREVIOUS_NPC_PAYLOADS,
} from './legacy-fixture-ownership.ts';
import type { AuenweltEntityKind, CrosswalkRow } from './crosswalk.ts';

export type ProvisionAuenweltInput = {
  readonly dryRun?: boolean;
  /** Override fixture root (tests). Default: repo `.qa/fixtures/auenwelt-v1`. */
  readonly fixtureDir?: string;
};

export type ProvisionAuenweltResult =
  | {
      readonly ok: true;
      readonly value: {
        readonly created: boolean;
        readonly dryRun: boolean;
        readonly worldId: string;
        readonly worldPublicId: string;
        readonly sagaId: string;
        readonly sagaVersionId: string;
        readonly projectId: string;
        readonly projectPublicId: string;
        readonly crosswalk: readonly CrosswalkRow[];
        readonly counts: {
          readonly created: number;
          readonly reused: number;
          readonly byKind: Readonly<Record<string, number>>;
        };
        readonly journey: readonly string[];
        readonly rolePlacementNotes: readonly string[];
        readonly capabilities: readonly {
          readonly dataKind: string;
          readonly status: string;
          readonly detail: string;
        }[];
      };
    }
  | { readonly ok: false; readonly error: string };

export type PlaceSeed = {
  readonly sourceId: string;
  readonly seedKey: string;
  readonly name: string;
  readonly kind: string;
  readonly subtype: string | null;
  readonly description: string;
  readonly parentSourceId: string | null;
  readonly sortOrder: number;
  readonly anchor: { readonly x: number; readonly y: number } | null;
  /** When set, link place to this map sourceId (may be shared across burgs). */
  readonly primaryMapSourceId?: string | null;
};

export type MapSeed = {
  readonly sourceId: string;
  readonly seedKey: string;
  /** Place seed_key for primary link; null = root map without place primary. */
  readonly placeSeedKey: string | null;
  readonly title: string;
  readonly kind: string;
  readonly parentMapSourceId: string | null;
  readonly parentAnchor: {
    readonly centerX: number;
    readonly centerY: number;
    readonly extentX: number;
    readonly extentY: number;
  };
  readonly canvasRelPath: string | null;
  readonly sortOrder: number;
};

export type TerraConaHierarchy = {
  readonly mapName?: string;
  readonly worldTitle?: string;
  readonly hierarchyRevision?: number;
  readonly journey?: readonly string[];
  readonly obsoleteSourceIds?: readonly string[];
  readonly obsoleteMapSourceIds?: readonly string[];
  readonly places?: readonly PlaceSeed[];
  readonly maps?: readonly MapSeed[];
  readonly demoHost?: { readonly sourceId?: string; readonly name?: string } | null;
  readonly counts?: Readonly<Record<string, number>>;
};

export type TerraConaMeta = {
  readonly basemapPublicUrl?: string;
  readonly basemapTileLayer?: Readonly<Record<string, unknown>>;
  readonly atlasLabels?: readonly Record<string, unknown>[];
  readonly canvasRevision?: number;
  readonly hierarchyRevision?: number;
  readonly mapName?: string;
  readonly azgaarVersion?: string;
  readonly seed?: string;
};

export type ResolveOrCreateFn = (
  kind: AuenweltEntityKind,
  sourceId: string,
  factory: () => string,
) => { id: string; created: boolean };

export type RememberFn = (
  kind: AuenweltEntityKind,
  sourceId: string,
  runtimeId: string,
  isNew: boolean,
) => void;

export function loadTerraConaHierarchy(fixtureDir: string): TerraConaHierarchy | null {
  const path = join(fixtureDir, 'terra-cona-hierarchy.json');
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as TerraConaHierarchy;
  } catch {
    return null;
  }
}

export function defaultFixtureDir(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  // provision_auenwelt_test_saga → terra-cona-provision → application → src → server → repo
  return join(here, '../../../../../.qa/fixtures/auenwelt-v1');
}

export function ownedSlug(ownerUserId: string): string {
  if (ownerUserId.startsWith('solo-')) return AUENWELT_SAGA_SLUG;
  const digest = createHash('sha256').update(ownerUserId).digest('hex').slice(0, 12);
  return `${AUENWELT_SAGA_SLUG}__${digest}`;
}

export function scopedId(ownerUserId: string, stableId: string): string {
  const digest = createHash('sha256')
    .update(`${ownerUserId}:auenwelt:${stableId}`)
    .digest('hex')
    .slice(0, 16);
  return `aw-${digest}`;
}

/** Stable owner-scoped catalog ID for starter player characters. */
export function dornhainScopedCatalogId(ownerUserId: string, stableId: string): string {
  if (ownerUserId.startsWith('solo-')) return stableId;
  const digest = createHash('sha256')
    .update(`${ownerUserId}:${stableId}`)
    .digest('hex')
    .slice(0, 12);
  return `${stableId}__${digest}`;
}

export function dornhainScopedPublicId(ownerUserId: string, publicId: string): string {
  if (ownerUserId.startsWith('solo-')) return publicId;
  const dash = publicId.indexOf('-');
  const prefix = dash > 0 ? publicId.slice(0, dash).toUpperCase() : 'CH';
  const seed = `${ownerUserId}:${publicId}`;
  let hash = createHash('sha256').update(seed).digest();
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 64; attempt += 1) {
    if (attempt > 0) {
      hash = createHash('sha256').update(hash).update(String(attempt)).digest();
    }
    let body = '';
    for (let i = 0; i < 5; i += 1) {
      body += alphabet[hash[i]! % alphabet.length] ?? 'A';
    }
    let hasLetter = false;
    let hasDigit = false;
    for (const ch of body) {
      if (ch >= 'A' && ch <= 'Z') hasLetter = true;
      if (ch >= '2' && ch <= '9') hasDigit = true;
    }
    if (hasLetter && hasDigit) return `${prefix}-${body}`;
  }
  return `${prefix}-A2BC3`;
}

export function provisionOwnerUserId(actor: Actor): string {
  if (
    actor.kind === 'remote-account' &&
    Array.isArray(actor.linkedSoloActorIds) &&
    typeof actor.linkedSoloActorIds[0] === 'string' &&
    actor.linkedSoloActorIds[0].length > 0
  ) {
    return actor.linkedSoloActorIds[0];
  }
  return actor.actorId;
}

export function publicIdBody(seed: string): string {
  const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let hash = createHash('sha256').update(seed).digest();
  for (let attempt = 0; attempt < 32; attempt += 1) {
    if (attempt > 0) hash = createHash('sha256').update(hash).update(String(attempt)).digest();
    let body = '';
    for (let i = 0; i < 5; i += 1) body += ALPHABET[hash[i]! % ALPHABET.length] ?? 'A';
    let hasLetter = false;
    let hasDigit = false;
    for (const ch of body) {
      if (ch >= 'A' && ch <= 'Z') hasLetter = true;
      if (ch >= '2' && ch <= '9') hasDigit = true;
    }
    if (hasLetter && hasDigit) return body;
  }
  return 'A2BC3';
}

/** Local public-id helpers — avoid importing module `internal/` from application. */
export function allocateWorldPublicId(seed: string): string {
  return `WO-${publicIdBody(`world:${seed}`)}`;
}

export function allocateProjectPublicId(seed: string): string {
  return `SA-${publicIdBody(`project:${seed}`)}`;
}

export function allocateJoinCode(): string {
  return randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase();
}

function emptyLayers(): Record<string, boolean> {
  return {
    terrain: true,
    roads: true,
    region: true,
    city: true,
    interior: true,
    drawings: true,
    objects: true,
    grid: false,
  };
}

function stubCanvas(titleHint: string): Record<string, unknown> {
  // Fallback only — parent maps must ship Terra Cona fixture; avoid mega-grass stubs.
  return {
    format: 'sagatree-unified-atlas-v1',
    layers: emptyLayers(),
    rooms: [{ id: 'w.ocean', material: 'wasser', x: 0, y: 0, w: 1000, h: 1000 }],
    strokes: [],
    objects: [],
    walls: [],
    doors: [],
    demoSeed: false,
    _auenweltHint: titleHint,
  };
}

function loadTerraConaMeta(fixtureDir: string): TerraConaMeta | null {
  const path = join(fixtureDir, 'terra-cona-meta.json');
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as TerraConaMeta;
  } catch {
    return null;
  }
}

export function loadCanvas(
  fixtureDir: string,
  rel: string | null,
  titleHint: string,
): Record<string, unknown> {
  if (!rel) return stubCanvas(titleHint);
  const path = join(fixtureDir, rel);
  if (!existsSync(path)) {
    throw new Error(`auenwelt-canvas-missing:${rel}`);
  }
  const raw = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
  return { ...raw, demoSeed: false };
}

export function buildMapGeneratorMeta(input: {
  readonly fixtureDir: string;
  readonly map: MapSeed;
  readonly parentMapId: string | null;
  readonly canvas: Record<string, unknown>;
}): Record<string, unknown> {
  const terra = input.map.canvasRelPath?.includes('terra-cona')
    ? loadTerraConaMeta(input.fixtureDir)
    : null;
  return {
    engine: 'unified_canvas',
    seed: input.map.seedKey,
    packageId: AUENWELT_PACKAGE_ID,
    dataVersion: AUENWELT_DATA_VERSION,
    canvasRevision: terra?.canvasRevision ?? AUENWELT_CANVAS_REVISION,
    hierarchyRevision: terra?.hierarchyRevision ?? terra?.canvasRevision ?? AUENWELT_CANVAS_REVISION,
    mapStatus: 'ready',
    nativeTag: 'SagaTree Native',
    auenwelt: true,
    demoSeed: false,
    unifiedCanvas: input.canvas,
    ...(terra
      ? {
          basemapPublicUrl: terra.basemapPublicUrl ?? '/terra-cona/terra-cona-world-map-v8-unlabeled.jpg',
          ...(terra.basemapTileLayer ? { basemapTileLayer: terra.basemapTileLayer } : {}),
          atlasLabels: terra.atlasLabels ?? [],
          terraCona: {
            mapName: terra.mapName ?? 'Terra Cona',
            azgaarVersion: terra.azgaarVersion ?? null,
            seed: terra.seed ?? null,
          },
        }
      : {}),
    mapFrame: {
      parentAnchor: input.parentMapId
        ? {
            parentMapId: input.parentMapId,
            centerX: input.map.parentAnchor.centerX,
            centerY: input.map.parentAnchor.centerY,
            extentX: input.map.parentAnchor.extentX,
            extentY: input.map.parentAnchor.extentY,
            rotationRad: 0,
            metersPerUnit: null,
          }
        : null,
    },
  };
}

export function bumpCount(byKind: Record<string, number>, kind: string, created: boolean): void {
  byKind[kind] = (byKind[kind] ?? 0) + 1;
  byKind[created ? '_created' : '_reused'] = (byKind[created ? '_created' : '_reused'] ?? 0) + 1;
}

export function sha256Utf8(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

export function parseJsonUnknown(raw: string | null | undefined): unknown {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map((entry) => stableJson(entry)).join(',')}]`;
  if (isRecord(value)) {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableJson(value[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

export function loreArticleFixtureOwned(input: {
  readonly articleId: string;
  readonly currentBody: string;
  readonly propertiesJson: string | null;
  readonly nextBody: string;
}): boolean {
  const currentHash = sha256Utf8(input.currentBody);
  const props = parseJsonUnknown(input.propertiesJson);
  const storedHash =
    isRecord(props) && typeof props.fixtureBodySha256 === 'string' ? props.fixtureBodySha256 : null;
  if (storedHash !== null) return storedHash === currentHash;
  if (currentHash === sha256Utf8(input.nextBody)) return true;
  return currentHash === AUENWELT_PREVIOUS_LORE_BODY_SHA256[input.articleId];
}

export function loreFieldFixtureOwned(
  stored: string,
  previous: string | undefined,
  next: string,
): boolean {
  if (stored === next) return true;
  return previous !== undefined && stored === previous;
}

export function loreTagsFixtureOwned(
  storedTags: readonly string[],
  previous: readonly string[] | undefined,
  next: readonly string[],
): boolean {
  const storedCanon = stableJson(storedTags);
  if (storedCanon === stableJson(next)) return true;
  return previous !== undefined && storedCanon === stableJson(previous);
}

export function parseStoredTags(raw: string | null): readonly string[] {
  const parsed = parseJsonUnknown(raw);
  if (!Array.isArray(parsed)) return [];
  const tags: string[] = [];
  for (const entry of parsed) {
    if (typeof entry !== 'string') return [];
    tags.push(entry);
  }
  return tags;
}

export function mergeLoreFixtureProperties(
  storedJson: string | null,
  articleId: string,
  placeSourceId: string | null,
  bodyMarkdown: string,
): string {
  const parsed = parseJsonUnknown(storedJson);
  const stored = isRecord(parsed) ? parsed : {};
  return JSON.stringify({
    ...stored,
    nativeSourceId: articleId,
    placeSourceId,
    packageId: AUENWELT_PACKAGE_ID,
    fixtureBodySha256: sha256Utf8(bodyMarkdown),
  });
}

export function characterDescriptionFixtureOwned(
  characterId: string,
  storedDescription: string | null,
  nextDescription: string,
): boolean {
  if (storedDescription === nextDescription) return true;
  return storedDescription === AUENWELT_PREVIOUS_CHARACTER_DESCRIPTIONS[characterId];
}

export function npcPayloadFixtureOwned(
  entry: TerraConaNpcCreatureSeed,
  storedPayload: string | null,
): boolean {
  const parsed = parseJsonUnknown(storedPayload);
  if (!isRecord(parsed)) return false;
  const storedCanon = stableJson(parsed);
  if (storedCanon === stableJson(terraConaNpcDefinitionPayload(entry))) return true;
  const previous = AUENWELT_PREVIOUS_NPC_PAYLOADS[entry.id];
  return previous !== undefined && storedCanon === stableJson(previous);
}
